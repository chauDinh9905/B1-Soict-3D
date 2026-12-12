import { isVerified } from './requireVerified.js';

/** Chỉ nhận tài khoản trong session; 401 nếu chưa đăng nhập, 403 nếu sai vai trò. */
export function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Cần đăng nhập', code: 'UNAUTHENTICATED' });
    if (req.user.role !== role) return res.status(403).json({ error: 'Không có quyền', code: 'FORBIDDEN' });
    // Quyền quản trị là thao tác nhạy cảm → bắt buộc email đã xác thực (BACKEND_PLAN mục 8.2).
    if (role === 'admin' && !isVerified(req.user)) {
      return res.status(403).json({ error: 'Cần xác thực email trước khi dùng quyền quản trị', code: 'EMAIL_NOT_VERIFIED' });
    }
    next();
  };
}
