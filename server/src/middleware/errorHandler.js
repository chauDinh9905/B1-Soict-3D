import { ZodError } from 'zod';
import { AppError } from '../shared/errors.js';

/** Lỗi nào chưa bắt ở route thì về đây. Luôn trả { error, code } – định dạng frontend đang đọc. */
export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    if (err.status === 503 && err.code === 'BUSY') res.set('Retry-After', '5');
    return res.status(err.status).json({ error: err.message, code: err.code });
  }
  if (err instanceof ZodError) {
    // Nội dung có từ cấm (shared/text.js) → 422 CONTENT_REJECTED; mọi lỗi dữ liệu khác → 400 VALIDATION.
    const rejected = err.issues.find((i) => i.params?.code === 'CONTENT_REJECTED');
    const first = rejected ?? err.issues[0];
    return res.status(rejected ? 422 : 400).json({
      error: first?.message ?? 'Dữ liệu không hợp lệ',
      code: rejected ? 'CONTENT_REJECTED' : 'VALIDATION',
      fields: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON không hợp lệ', code: 'BAD_JSON' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Dữ liệu quá lớn', code: 'TOO_LARGE' });
  // Lỗi Postgres có thể đoán trước → trả 4xx rõ ràng thay vì 500
  if (err?.code === '23505') return res.status(409).json({ error: 'Dữ liệu bị trùng', code: 'CONFLICT' });
  if (err?.code === '23503') return res.status(400).json({ error: 'Dữ liệu tham chiếu không tồn tại', code: 'REFERENCE_NOT_FOUND' });
  if (err?.code === '57014') return res.status(503).json({ error: 'Máy chủ đang bận, vui lòng thử lại', code: 'TIMEOUT' });
  if (err?.code === '22P02') return res.status(400).json({ error: 'Định dạng dữ liệu không hợp lệ', code: 'BAD_FORMAT' });
  (req.log ?? console).error({ err }, 'Lỗi chưa xử lý');
  res.status(500).json({ error: 'Lỗi máy chủ', code: 'INTERNAL' });
}
