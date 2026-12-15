import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { config } from '../config.js';

// Bộ đếm nằm trên Redis → đúng cả khi có nhiều bản sao server.
// Mỗi bộ giới hạn cần MỘT store riêng (prefix riêng).
//
// Ngưỡng chọn cho thực tế ở Việt Nam: Wi-Fi trường, ký túc xá, 4G đều dùng NAT → hàng chục,
// hàng trăm người chung một IP công khai. Vì vậy giới hạn THEO IP để rộng; bảo vệ chính chống dò
// mật khẩu là giới hạn theo cặp (IP, email) và theo email trên tất cả IP, chỉ đếm lần SAI.
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

function limiter(redis, name, { windowMs, limit, key, skipSuccessfulRequests = false, skipFailedRequests = false }) {
  return rateLimit({
    windowMs,
    limit: Math.ceil(limit * config.RATE_LIMIT_SCALE),
    skipSuccessfulRequests,              // true: đăng nhập chỉ giữ lượt khi sai thông tin (401)
    skipFailedRequests,                  // true: request lỗi (≥ 400) được trả lại lượt – hạn mức đếm số nội dung ĐĂNG ĐƯỢC
    // Validation/BUSY/429 không phải sai mật khẩu; ngưỡng tổng theo IP vẫn tính mọi request.
    requestWasSuccessful: (_req, res) => skipSuccessfulRequests ? res.statusCode !== 401 : res.statusCode < 400,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: key ?? ((req) => ipKeyGenerator(req.ip)),
    store: new RedisStore({ prefix: `rl:${name}:`, sendCommand: (...args) => redis.sendCommand(args) }),
    handler: (_req, res) => res.status(429).json({ error: 'Thử quá nhiều lần, vui lòng đợi rồi thử lại', code: 'RATE_LIMITED' }),
  });
}

const ip = (req) => ipKeyGenerator(req.ip);
const bodyEmail = (req) => String(req.body?.email ?? '').trim().toLowerCase();

/** Ngưỡng gốc (trước khi nhân RATE_LIMIT_SCALE). Đổi ở đây thì sửa cả docs/API.md. */
export const LIMITS = Object.freeze({
  loginPerEmail: { windowMs: 15 * MIN, limit: 5 },     // chỉ đếm lần sai, theo (IP, email)
  loginPerAccount: { windowMs: 60 * MIN, limit: 30 },  // chỉ đếm lần sai, theo email trên mọi IP
  loginPerIp: { windowMs: 15 * MIN, limit: 200 },
  register: { windowMs: 60 * MIN, limit: 100 },         // Wi-Fi trường / KTX dùng chung IP (NAT)
  feedback: { windowMs: 10 * MIN, limit: 20 },
  visit: { windowMs: 10 * MIN, limit: 60 },
  forgotPerEmail: { windowMs: 60 * MIN, limit: 3 },    // theo email (không theo IP) → không ai spam được hộp thư người khác
  forgotPerIp: { windowMs: 60 * MIN, limit: 20 },
  resetPerIp: { windowMs: 60 * MIN, limit: 20 },
  verifyPerIp: { windowMs: 60 * MIN, limit: 30 },
  verifyResend: { windowMs: 60 * MIN, limit: 3 },      // theo tài khoản
  passwordChange: { windowMs: 60 * MIN, limit: 5 },    // theo tài khoản
  deleteAccount: { windowMs: 60 * MIN, limit: 5 },     // theo tài khoản
  // Nội dung do người dùng tạo (docs/decisions/007) – theo tài khoản, trừ studyStart / realtimeTicket.
  report: { windowMs: DAY, limit: 20 },
  luckWish: { windowMs: 60 * MIN, limit: 30 },         // số lượt xin đang mở còn bị chặn ở 10 (luck/service.js)
  luckGift: { windowMs: DAY, limit: 50 },
  lostCreate: { windowMs: DAY, limit: 5 },
  lostContact: { windowMs: DAY, limit: 10 },
  studyStart: { windowMs: 10 * MIN, limit: 60 },       // theo tài khoản; khách: theo IP (rộng vì NAT)
  realtimeTicket: { windowMs: 10 * MIN, limit: 300 },  // theo IP (NAT); mỗi lần nối websocket một vé
});

const perUser = (req) => `u:${req.user?.id ?? ip(req)}`;

export function createLimiters(redis) {
  return {
    loginPerEmail: limiter(redis, 'login-email', {
      ...LIMITS.loginPerEmail, key: (req) => `${ip(req)}:${bodyEmail(req)}`, skipSuccessfulRequests: true,
    }),
    loginPerAccount: limiter(redis, 'login-account', {
      ...LIMITS.loginPerAccount, key: bodyEmail, skipSuccessfulRequests: true,
    }),
    loginPerIp: limiter(redis, 'login-ip', LIMITS.loginPerIp),
    register: limiter(redis, 'register', LIMITS.register),
    feedback: limiter(redis, 'feedback', LIMITS.feedback),
    visit: limiter(redis, 'visit', LIMITS.visit),
    forgotPerEmail: limiter(redis, 'forgot-email', { ...LIMITS.forgotPerEmail, key: bodyEmail }),
    forgotPerIp: limiter(redis, 'forgot-ip', LIMITS.forgotPerIp),
    resetPerIp: limiter(redis, 'reset-ip', LIMITS.resetPerIp),
    verifyPerIp: limiter(redis, 'verify-ip', LIMITS.verifyPerIp),
    verifyResend: limiter(redis, 'verify-resend', { ...LIMITS.verifyResend, key: perUser }),
    passwordChange: limiter(redis, 'pw-change', { ...LIMITS.passwordChange, key: perUser }),
    deleteAccount: limiter(redis, 'delete-account', { ...LIMITS.deleteAccount, key: perUser }),
    report: limiter(redis, 'report', { ...LIMITS.report, key: perUser, skipFailedRequests: true }),
    luckWish: limiter(redis, 'luck-wish', { ...LIMITS.luckWish, key: perUser, skipFailedRequests: true }),
    luckGift: limiter(redis, 'luck-gift', { ...LIMITS.luckGift, key: perUser, skipFailedRequests: true }),
    lostCreate: limiter(redis, 'lost-create', { ...LIMITS.lostCreate, key: perUser, skipFailedRequests: true }),
    lostContact: limiter(redis, 'lost-contact', { ...LIMITS.lostContact, key: perUser, skipFailedRequests: true }),
    studyStart: limiter(redis, 'study-start', { ...LIMITS.studyStart, key: perUser }),
    realtimeTicket: limiter(redis, 'rt-ticket', LIMITS.realtimeTicket),
  };
}
