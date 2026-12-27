import express, { Router } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { randomUUID } from 'node:crypto';
import { config } from './config.js';
import { logger } from './infra/logger.js';
import { query } from './infra/db.js';
import { createSessionMiddleware, absoluteTimeout } from './middleware/session.js';
import { sameOrigin } from './middleware/sameOrigin.js';
import { originSecret } from './middleware/originSecret.js';
import { createLimiters } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { loadCurrentUser } from './modules/auth/service.js';
import { authRoutes } from './modules/auth/routes.js';
import { campusRoutes } from './modules/campus/routes.js';
import { buildingRoutes } from './modules/buildings/routes.js';
import { poiRoutes } from './modules/pois/routes.js';
import { feedbackRoutes } from './modules/feedback/routes.js';
import { statsRoutes } from './modules/stats/routes.js';
import { userRoutes } from './modules/users/routes.js';
import { reportRoutes } from './modules/reports/routes.js';
import { luckRoutes, luckMeRoutes } from './modules/luck/routes.js';
import { lostfoundRoutes, lostfoundMeRoutes } from './modules/lostfound/routes.js';
import { studyRoutes, studyMeRoutes } from './modules/study/routes.js';
import { createPublisher } from './infra/events.js';
import { publicName } from './shared/users.js';
import { issueTicket, TICKET_TTL_S, WS_PATH } from './infra/realtime.js';

// Đọc nội dung công khai: không cần biết ai đang xem → không chạy session (không đọc/ghi Redis,
// không đọc users, KHÔNG Set-Cookie). Nhờ vậy response cache được an toàn (Cache-Control: public):
// response có Set-Cookie mà bị CDN cache thì phiên đăng nhập của người này có thể bị trả cho người khác.
const PUBLIC_READ = /^\/api\/(health|campus|buildings|areas|lost-items|study\/(spots|live)|luck\/(presets|courses))(\/|$)/;
export const isPublicRead = (req) => (req.method === 'GET' || req.method === 'HEAD') && PUBLIC_READ.test(req.path);

// x-request-id từ client chỉ được nhận nếu ngắn và an toàn để ghi log.
const SAFE_REQUEST_ID = /^[\w-]{1,64}$/;

/**
 * Tạo app nhưng KHÔNG listen – để test gọi thẳng. redis phải đã connect (rate limit nạp script khi tạo).
 * isClosing(): true khi tiến trình đang tắt êm → /readyz trả 503 để bộ cân bằng tải ngừng gửi request.
 */
export function createApp({ redis, isClosing = () => false }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);     // đứng sau Vercel / host: cần để cookie Secure và req.ip đúng

  // Kiểm tra sức khỏe – đặt trước mọi thứ khác, không cần session.
  app.get('/healthz', (_req, res) => res.json({ ok: true }));              // còn sống (không gọi CSDL)
  app.get('/readyz', async (_req, res) => {                                // sẵn sàng nhận request
    if (isClosing()) return res.status(503).json({ ok: false, closing: true });
    try {
      await query('SELECT 1');
      await redis.ping();
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  app.use(pinoHttp({
    logger,
    genReqId: (req, res) => {
      const given = req.headers['x-request-id'];
      const id = typeof given === 'string' && SAFE_REQUEST_ID.test(given) ? given : randomUUID();
      res.setHeader('x-request-id', id);
      return id;
    },
  }));
  app.use(originSecret(config.ORIGIN_SECRETS));
  app.use(helmet());
  // Mặc định KHÔNG cho cache response API: Vercel CDN giữ lại response của backend theo Cache-Control
  // (mặc định với project tạo từ 6/4/2026). Dữ liệu riêng (/auth/me, /users/me…) tuyệt đối không được cache.
  // Route nội dung công khai tự đặt lại Cache-Control: public (shared/http.js).
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(express.json({ limit: '20kb' }));
  app.use('/api', sameOrigin);
  const sessionStack = Router();
  sessionStack.use(createSessionMiddleware(redis), absoluteTimeout, loadCurrentUser);
  app.use((req, res, next) => (isPublicRead(req) ? next() : sessionStack(req, res, next)));

  const limiters = createLimiters(redis);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));            // giữ cho tương thích cũ
  const publish = createPublisher(redis);
  app.use('/api/auth', authRoutes({ redis, limiters }));
  // Dữ liệu riêng của từng tính năng nằm dưới /users/me (cần session) – đặt TRƯỚC userRoutes.
  app.use('/api/users/me/luck', luckMeRoutes());
  app.use('/api/users/me/lost-items', lostfoundMeRoutes());
  app.use('/api/users/me/study', studyMeRoutes());
  app.use('/api/users', userRoutes({ redis, limiters }));
  app.use('/api/campus', campusRoutes());
  app.use('/api/buildings', buildingRoutes());
  app.use('/api/pois', poiRoutes());
  app.use('/api/feedback', feedbackRoutes({ limiters }));
  app.use('/api/stats', statsRoutes({ redis, limiters }));
  app.use('/api/reports', reportRoutes({ limiters, publish }));
  app.use('/api/luck', luckRoutes({ limiters, publish }));
  app.use('/api/lost-items', lostfoundRoutes({ limiters, publish }));
  app.use('/api/study', studyRoutes({ redis, limiters, publish }));
  // Vé nối websocket (infra/realtime.js). Khách cũng lấy được: kênh hiện có chỉ chứa dữ liệu công khai.
  // Tên hiện trên đầu nhân vật là chữ người dùng tự gõ → chỉ tài khoản đã xác thực email (docs/decisions/007, 009).
  app.post('/api/realtime/ticket', limiters.realtimeTicket, async (req, res) => {
    const name = req.user?.email_verified_at ? publicName(req.user.display_name) : null;
    const ticket = await issueTicket(redis, { userId: req.user?.id ?? null, name });
    res.json({ ticket, path: WS_PATH, expiresIn: TICKET_TTL_S });
  });

  // TẠM THỜI – chỉ bật khi đo TRUST_PROXY trên môi trường thật (DEBUG_PROXY=true), đo xong tắt.
  // So `ip` với IP thật của máy bạn: khớp và `secure: true` là TRUST_PROXY đúng.
  if (config.DEBUG_PROXY) {
    app.get('/api/_debug/proxy', (req, res) => res.json({
      ip: req.ip,
      ips: req.ips,
      secure: req.secure,
      protocol: req.protocol,
      trustProxy: config.TRUST_PROXY,
      xForwardedFor: req.get('x-forwarded-for') ?? null,
      xForwardedProto: req.get('x-forwarded-proto') ?? null,
      forwardedHeaderNames: Object.keys(req.headers).filter((h) => h.startsWith('x-')),
    }));
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Không có đường dẫn này', code: 'NOT_FOUND' }));
  app.use(errorHandler);
  return app;
}
