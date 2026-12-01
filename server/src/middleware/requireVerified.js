// Đăng nội dung do người dùng tạo (đồ thất lạc, xin vía, báo cáo vi phạm…) cần tài khoản đã xác thực email:
// một email = một người thật, khóa tài khoản xấu là chặn được người đó (docs/decisions/007).
import { AppError } from '../shared/errors.js';

/** true nếu user đã xác thực email. Dùng chung với requireRole('admin') để hai nơi không lệch nhau. */
export const isVerified = (user) => Boolean(user?.email_verified_at);

export const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Cần đăng nhập');
export const notVerified = (what = 'dùng tính năng này') =>
  new AppError(403, 'EMAIL_NOT_VERIFIED', `Cần xác thực email trước khi ${what}`);

/** 401 nếu chưa đăng nhập, 403 EMAIL_NOT_VERIFIED nếu chưa xác thực email. */
export function requireVerified(req, _res, next) {
  if (!req.user) return next(unauthenticated());
  if (!isVerified(req.user)) return next(notVerified());
  next();
}
