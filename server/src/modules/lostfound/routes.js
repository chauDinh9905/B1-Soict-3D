// TẦNG HTTP: /api/lost-items – Đồ thất lạc B1. Xem docs/API.md.
// GET là đọc công khai (PUBLIC_READ trong app.js). Tin của tôi ở /api/users/me/lost-items (có session).
import { Router } from 'express';
import { requireVerified } from '../../middleware/requireVerified.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { announce } from '../../infra/events.js';
import { publicCache } from '../../shared/http.js';
import { createBody, updateBody, contactBody, listQuery, itemId } from './schemas.js';
import * as svc from './service.js';

export function lostfoundRoutes({ limiters, publish }) {
  const r = Router();
  const changed = (id, buildingId) => announce(publish, () => svc.itemEvent(id, buildingId));
  r.get('/', async (req, res) => {
    const items = await svc.list(listQuery.parse(req.query));
    res.set('Cache-Control', publicCache(30));
    res.json({ items });
  });
  r.get('/categories', (_req, res) => {
    res.set('Cache-Control', publicCache(3600));
    res.json({ items: svc.categories() });
  });
  r.post('/', requireVerified, limiters.lostCreate, async (req, res) => {
    const item = await svc.create(req.user, createBody.parse(req.body ?? {}));
    await changed(item.id, item.buildingId);
    res.status(201).json({ item });
  });
  r.patch('/:id', requireAuth, async (req, res) => {
    const item = await svc.update(req.user, itemId.parse(req.params.id), updateBody.parse(req.body ?? {}));
    await changed(item.id, item.buildingId);
    res.json({ item });
  });
  r.delete('/:id', requireAuth, async (req, res) => {
    const id = itemId.parse(req.params.id);
    await changed(id, await svc.remove(req.user, id));
    res.status(204).end();
  });
  r.post('/:id/contact', requireVerified, limiters.lostContact, async (req, res) => {
    await svc.contact(req.user, itemId.parse(req.params.id), contactBody.parse(req.body ?? {}));
    res.status(202).json({ ok: true });
  });
  return r;
}

export function lostfoundMeRoutes() {
  const r = Router();
  r.get('/', requireAuth, async (req, res) => res.json({ items: await svc.mine(req.user) }));
  return r;
}
