import { timingSafeEqual } from 'node:crypto';

// Chỉ nhận request ĐI QUA VERCEL. Vercel gắn header bí mật x-origin-secret vào mọi request chuyển tiếp
// sang backend (web/vercel.json, "transforms"); ai gọi thẳng URL backend (bỏ qua Vercel) sẽ không có header này.
// Nhờ vậy:
//   - không ai tự đặt X-Forwarded-For để đổi IP, vượt rate limit;
//   - không ai vượt qua tường lửa / cache của Vercel.
// /healthz và /readyz được miễn: health check của host gọi thẳng, không qua Vercel.
// secrets là danh sách (đổi khóa: thêm khóa mới, deploy Vercel, rồi bỏ khóa cũ). Rỗng = tắt kiểm tra (dev).
export const ORIGIN_HEADER = 'x-origin-secret';
const EXEMPT = new Set(['/healthz', '/readyz']);

const same = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export function originSecret(secrets) {
  if (!secrets?.length) return (_req, _res, next) => next();
  return (req, res, next) => {
    if (EXEMPT.has(req.path)) return next();
    const given = req.get(ORIGIN_HEADER);
    if (typeof given === 'string' && secrets.some((s) => same(given, s))) return next();
    res.status(403).json({ error: 'Không được truy cập trực tiếp', code: 'DIRECT_ACCESS_FORBIDDEN' });
  };
}
