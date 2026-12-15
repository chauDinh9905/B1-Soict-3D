// TẦNG NGHIỆP VỤ: quy tắc đăng ký / đăng nhập / xác thực email / đặt lại mật khẩu. Không biết gì về đường dẫn HTTP.
import { AppError } from '../../shared/errors.js';
import { hashPassword, verifyPassword, DUMMY_HASH } from '../../shared/password.js';
import { hashToken } from '../../shared/tokens.js';
import { toPublicUser } from '../../shared/users.js';
import { tx } from '../../infra/db.js';
import { enqueue } from '../../infra/outbox.js';
import { endAllSessions } from '../../middleware/session.js';
import { token as tokenShape } from './schemas.js';
import * as repo from './repository.js';

// Giữ các tên cũ để code/test đang import từ đây không phải sửa.
export { toPublicUser };
export { establishSession, endSession, endAllSessions } from '../../middleware/session.js';

const INVALID = () => new AppError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng');
const TOKEN_INVALID = () => new AppError(400, 'TOKEN_INVALID', 'Link không hợp lệ hoặc đã hết hạn. Hãy yêu cầu gửi lại email.');

/** Tạo tài khoản + xếp lịch gửi email xác thực trong CÙNG một transaction → không bao giờ "tạo xong mà quên gửi". */
export async function register({ email, password, displayName }) {
  const passwordHash = await hashPassword(password);
  return tx(async (c) => {
    const user = await repo.insertUser({ email, passwordHash, displayName }, c);
    if (!user) throw new AppError(409, 'EMAIL_TAKEN', 'Email này đã được dùng để đăng ký');
    await enqueue(c, 'email.verify', { userId: user.id });
    return user;
  });
}

export async function login({ email, password, ip, userAgent }) {
  const user = await repo.findByEmail(email);
  if (!user || !user.password_hash) {
    await verifyPassword(password, DUMMY_HASH);          // tốn thời gian như thật → không lộ email có tồn tại không
    await repo.logLoginEvent({ email, success: false, reason: 'unknown_email', ip, userAgent });
    throw INVALID();
  }
  const { ok, needsRehash } = await verifyPassword(password, user.password_hash);
  if (!ok) {
    await repo.logLoginEvent({ userId: user.id, email, success: false, reason: 'bad_password', ip, userAgent });
    throw INVALID();
  }
  await repo.markLogin(user.id, needsRehash ? await hashPassword(password) : null);
  await repo.logLoginEvent({ userId: user.id, email, success: true, reason: 'ok', ip, userAgent });
  return user;
}

/** Bấm link trong email xác thực. Token dùng một lần. */
export async function verifyEmail(token) {
  if (!tokenShape.safeParse(token).success) throw TOKEN_INVALID();
  await tx(async (c) => {
    const userId = await repo.consumeToken(hashToken(token), 'verify_email', c);
    if (!userId) throw TOKEN_INVALID();
    await repo.markEmailVerified(userId, c);
  });
}

/** Gửi lại email xác thực. Trả false nếu đã xác thực rồi (không cần gửi). */
export async function resendVerification(user) {
  if (user.email_verified_at) return false;
  await tx((c) => enqueue(c, 'email.verify', { userId: user.id }));
  return true;
}

/**
 * Quên mật khẩu: LUÔN chỉ xếp lịch một việc rồi trả 202, dù email có tài khoản hay không.
 * Worker mới tra cứu email → thời gian phản hồi như nhau, không lộ email nào đã đăng ký.
 */
export async function requestPasswordReset(email) {
  await tx((c) => enqueue(c, 'email.reset_request', { email }));
}

/** Đặt mật khẩu mới, đăng xuất MỌI thiết bị; trả email để tầng HTTP xóa hạn mức sai theo tài khoản. */
export async function resetPassword({ token, password }, redis) {
  if (!tokenShape.safeParse(token).success) throw TOKEN_INVALID();
  const tokenHash = hashToken(token);
  const found = await repo.peekToken(tokenHash, 'reset_password');      // kiểm tra trước để không phí token khi mật khẩu sai quy tắc
  if (!found) throw TOKEN_INVALID();
  if (password.trim().toLowerCase() === found.email.toLowerCase()) {
    throw new AppError(400, 'VALIDATION', 'Mật khẩu không được trùng email');
  }
  const passwordHash = await hashPassword(password);
  const userId = await tx(async (c) => {
    const id = await repo.consumeToken(tokenHash, 'reset_password', c);  // tiêu thụ nguyên tử: hai request cùng lúc → chỉ một cái được
    if (!id) throw TOKEN_INVALID();
    await repo.setPassword(id, passwordHash, c);
    await repo.markEmailVerified(id, c);                                 // bấm được link trong email = sở hữu email đó
    await enqueue(c, 'email.password_changed', {userId: id, at: new Date().toISOString(), how: 'reset'});
    return id;
  });
  await endAllSessions(redis, userId);
  return found.email;
}

/** Middleware: đọc user từ CSDL theo session (không lưu cả user trong session → đổi vai trò có hiệu lực ngay). */
export function loadCurrentUser(req, _res, next) {
  const userId = req.session?.userId;
  if (!userId) return next();
  repo
    .findById(userId)
    .then((u) => {
      if (u) req.user = u;
      else req.session.destroy(() => {});              // user đã bị xóa → bỏ session
      next();
    })
    .catch(next);
}
