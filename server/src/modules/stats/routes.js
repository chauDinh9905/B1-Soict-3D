import { Router } from 'express';
import { createHash } from 'node:crypto';
import { query } from '../../infra/db.js';
import { requireRole } from '../../middleware/requireRole.js';

// Ngày theo giờ Việt Nam (YYYY-MM-DD) – người xem ở Việt Nam, "hôm nay" phải là hôm nay ở VN.
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
export const vnDay = (date = new Date()) => dayFormat.format(date);

export function statsRoutes({ redis, limiters }) {
  const r = Router();
  // Mỗi khách (IP + trình duyệt) chỉ được đếm MỘT lần mỗi ngày. Chỉ lưu bản băm cắt ngắn, không lưu IP.
  // Cộng 1 nguyên tử trên Postgres: nhiều request cùng lúc vẫn đếm đúng.
  r.post('/visit', limiters.visit, async (req, res) => {
    const day = vnDay();
    const visitor = createHash('sha256')
      .update(`${req.ip}|${req.get('user-agent') ?? ''}`)
      .digest('base64url')
      .slice(0, 16);
    const isNew = await redis.set(`visit:${day}:${visitor}`, '1', { NX: true, EX: 2 * 24 * 3600 });
    if (isNew) {
      await query(`INSERT INTO visits (day, count) VALUES ($1, 1)
                   ON CONFLICT (day) DO UPDATE SET count = visits.count + 1`, [day]);
    }
    res.status(204).end();
  });
  r.get('/', requireRole('admin'), async (_req, res) => {
    const { rows } = await query('SELECT day::text AS day, count FROM visits ORDER BY day DESC LIMIT 60');
    res.json(rows);
  });
  return r;
}
