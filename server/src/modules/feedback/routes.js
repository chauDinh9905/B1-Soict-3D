import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../infra/db.js';
import { requireRole } from '../../middleware/requireRole.js';
import { optionalText } from '../../shared/schemas.js';
import { httpError } from '../../shared/errors.js';

const feedbackBody = z.object({
  message: z.string().trim().min(1, 'Thiếu nội dung').max(1000, 'Nội dung dài quá 1000 ký tự'),
  name: optionalText(100),
  poiId: optionalText(100),
});
const feedbackId = z.coerce.number().int().positive();

// Nội dung góp ý là VĂN BẢN THUẦN, lưu và trả về nguyên văn (không lọc HTML ở backend).
// Trang quản trị PHẢI hiển thị bằng textContent, không dùng innerHTML (chống XSS vào admin).
export function feedbackRoutes({ limiters }) {
  const r = Router();
  // Ai cũng gửi được (có giới hạn tần suất theo IP); đã đăng nhập thì gắn với tài khoản.
  r.post('/', limiters.feedback, async (req, res) => {
    const { message, name, poiId } = feedbackBody.parse(req.body ?? {});
    const { rows: [row] } = await query(
      'INSERT INTO feedback (name, message, poi_id, user_id) VALUES ($1, $2, $3, $4) RETURNING id',
      [name, message, poiId, req.user?.id ?? null],
    );
    res.status(201).json({ id: Number(row.id) });
  });
  r.get('/', requireRole('admin'), async (_req, res) => {
    const { rows } = await query(
      `SELECT id::int AS id, name, message, poi_id AS "poiId", user_id AS "userId", created_at AS "createdAt"
       FROM feedback ORDER BY id DESC LIMIT 200`,
    );
    res.json(rows);
  });
  // Admin xóa góp ý rác.
  r.delete('/:id', requireRole('admin'), async (req, res) => {
    const id = feedbackId.parse(req.params.id);
    const { rowCount } = await query('DELETE FROM feedback WHERE id = $1', [id]);
    if (!rowCount) throw httpError(404, 'Không có góp ý này');
    res.status(204).end();
  });
  return r;
}
