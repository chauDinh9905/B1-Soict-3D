// TẦNG HTTP: /api/luck – Xin vía qua môn. Xem docs/API.md.
// GET là đọc công khai (PUBLIC_READ trong app.js: không session, cache được ở Vercel CDN).
import { Router } from 'express';
import { requireVerified } from '../../middleware/requireVerified.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { announce } from '../../infra/events.js';
import { publicCache } from '../../shared/http.js';
import { wishBody, giftBody, coursesQuery, courseCode, wishId } from './schemas.js';
import * as svc from './service.js';

export function luckRoutes({ limiters, publish }) {
  const r = Router();

  r.get('/presets', (_req, res) => {
    res.set('Cache-Control', publicCache(3600));
    res.json(svc.presets());
  });
  r.get('/courses', async (req, res) => {
    const items = await svc.listCourses(coursesQuery.parse(req.query));
    res.set('Cache-Control', publicCache(60));
    res.json({ items });
  });
  r.get('/courses/:code', async (req, res) => {
    const out = await svc.getCourse(courseCode.parse(req.params.code));
    res.set('Cache-Control', publicCache(30));
    res.json(out);
  });

  r.post('/wishes', requireVerified, limiters.luckWish, async (req, res) => {
    const out = await svc.createWish(req.user, wishBody.parse(req.body ?? {}));
    await publish(`luck:${out.wish.courseCode}`, { type: 'wish', ...out });
    res.status(201).json(out);
  });
  r.delete('/wishes/:id', requireAuth, async (req, res) => {
    const id = wishId.parse(req.params.id);
    const courseCode = await svc.removeWish(req.user, id);
    await announce(publish, () => svc.wishEvent(id, courseCode));
    res.status(204).end();
  });

  r.post('/gifts', requireVerified, limiters.luckGift, async (req, res) => {
    const out = await svc.giveLuck(req.user, giftBody.parse(req.body ?? {}));
    // Sau COMMIT mới phát: trình duyệt nhận sự kiện thì đọc lại sẽ thấy đúng dữ liệu.
    await publish(`luck:${out.gift.courseCode}`, { type: 'gift', ...out });
    res.status(201).json(out);
  });
  return r;
}

/** /api/users/me/luck – lượt xin vía của tôi (dữ liệu riêng: có session, no-store). */
export function luckMeRoutes() {
  const r = Router();
  r.get('/', requireAuth, async (req, res) => res.json({ wishes: await svc.mine(req.user) }));
  return r;
}
