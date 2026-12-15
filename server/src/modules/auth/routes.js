// TẦNG HTTP: đường dẫn, kiểm tra đầu vào, gọi service, trả JSON.
import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import {
  establishSession, endSession, endAllSessions, listSessions, endSessionByPublicId,
} from '../../middleware/session.js';
import { httpError } from '../../shared/errors.js';
import { registerBody, loginBody, verifyEmailBody, forgotBody, resetBody } from './schemas.js';
import * as auth from './service.js';

export function authRoutes({ redis, limiters }) {
  const r = Router();

  r.post('/register', limiters.register, async (req, res) => {
    const body = registerBody.parse(req.body ?? {});
    const user = await auth.register(body);              // kèm xếp lịch email xác thực
    await establishSession(req, redis, user);             // đăng ký xong là đăng nhập luôn (BACKEND_PLAN mục 8.2)
    res.status(201).json({ user: auth.toPublicUser(user) });
  });

  r.post('/login', limiters.loginPerIp, limiters.loginPerEmail, limiters.loginPerAccount, async (req, res) => {
    const body = loginBody.parse(req.body ?? {});
    const user = await auth.login({ ...body, ip: req.ip, userAgent: req.get('user-agent') });
    await establishSession(req, redis, user);
    res.json({ user: auth.toPublicUser(user) });
  });

  r.post('/logout', async (req, res) => {
    await endSession(req, res, redis);
    res.status(204).end();
  });

  r.get('/me', requireAuth, (req, res) => {
    res.json({ user: auth.toPublicUser(req.user) });
  });

  // ---- Xác thực email ----
  r.post('/verify-email', limiters.verifyPerIp, async (req, res) => {
    const { token } = verifyEmailBody.parse(req.body ?? {});
    await auth.verifyEmail(token);
    res.status(204).end();
  });

  r.post('/verify-email/resend', requireAuth, limiters.verifyResend, async (req, res) => {
    const sent = await auth.resendVerification(req.user);
    res.status(sent ? 202 : 204).end();
  });

  // ---- Quên / đặt lại mật khẩu ----
  r.post('/password/forgot', limiters.forgotPerIp, limiters.forgotPerEmail, async (req, res) => {
    const { email } = forgotBody.parse(req.body ?? {});
    await auth.requestPasswordReset(email);
    res.status(202).json({ message: 'Nếu email này có tài khoản, bạn sẽ nhận được thư hướng dẫn trong vài phút.' });
  });

  r.post('/password/reset', limiters.resetPerIp, async (req, res) => {
    const body = resetBody.parse(req.body ?? {});
    const email = await auth.resetPassword(body, redis);
    // Chỉ tin email gắn với token đã được xác minh, không lấy email từ body.
    await limiters.loginPerAccount.resetKey(email.trim().toLowerCase());
    // Mọi phiên của user đã bị xóa; nếu trình duyệt này đang đăng nhập thì hủy luôn phiên trong request.
    if (req.session?.userId) await endSession(req, res, redis);
    res.status(204).end();
  });

  // ---- Thiết bị đang đăng nhập ----
  r.get('/sessions', requireAuth, async (req, res) => {
    res.json({ sessions: await listSessions(redis, req.user.id, req.sessionID) });
  });

  r.delete('/sessions', requireAuth, async (req, res) => {     // đăng xuất mọi thiết bị KHÁC
    await endAllSessions(redis, req.user.id, req.sessionID);
    res.status(204).end();
  });

  r.delete('/sessions/:id', requireAuth, async (req, res) => {
    const sid = await endSessionByPublicId(redis, req.user.id, req.params.id);
    if (!sid) throw httpError(404, 'Không có phiên đăng nhập này');
    if (sid === req.sessionID) await endSession(req, res, redis);            // tự đăng xuất chính thiết bị này
    res.status(204).end();
  });

  return r;
}
