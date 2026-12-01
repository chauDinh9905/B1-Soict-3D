// TẦNG HTTP: /api/study – Study with me. Xem docs/API.md.
// GET /spots, /live là đọc công khai (PUBLIC_READ). POST /sessions, /sessions/stop: ai cũng gọi được (khách gửi visitorId).
import { Router } from 'express';
import { requireAuth } from '../../middleware/requireAuth.js';
import { publicCache } from '../../shared/http.js';
import { buildingQuery, startBody, stopBody } from './schemas.js';
import * as svc from './service.js';

export function studyRoutes({ redis, limiters, publish }) {
  const r = Router();
  r.get('/spots', async (req, res) => {
    const items = await svc.spots(buildingQuery.parse(req.query).building);
    res.set('Cache-Control', publicCache(300));
    res.json({ items });
  });
  // Đường dự phòng khi websocket không nối được (bình thường số người được đẩy qua kênh study:<tòa nhà>).
  r.get('/live', async (req, res) => {
    const out = await svc.counts(redis, buildingQuery.parse(req.query).building);
    res.set('Cache-Control', publicCache(20));
    res.json(out);
  });
  r.post('/sessions', limiters.studyStart, async (req, res) => {
    const out = await svc.start(redis, req.user, startBody.parse(req.body ?? {}));
    await publish(`study:${out.buildingId}`, { type: 'changed' });
    res.status(201).json(out);
  });
  // Trình duyệt gọi bằng navigator.sendBeacon(url, new Blob([json], { type: 'application/json' })) khi đóng tab.
  r.post('/sessions/stop', limiters.studyStart, async (req, res) => {
    const body = stopBody.parse(req.body ?? {});
    const out = await svc.stop(redis, req.user, body);
    await publish(`study:${body.buildingId}`, { type: 'changed' });
    res.json(out);
  });
  return r;
}

export function studyMeRoutes() {
  const r = Router();
  r.get('/', requireAuth, async (req, res) => res.json(await svc.mine(req.user)));
  return r;
}
