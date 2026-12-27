// TẦNG HTTP: /api/reports – báo cáo vi phạm (người dùng đã xác thực email) và hàng chờ kiểm duyệt (admin).
import { Router } from 'express';
import { requireVerified } from '../../middleware/requireVerified.js';
import { requireRole } from '../../middleware/requireRole.js';
import { reportBody, resolveBody, listQuery } from './schemas.js';
import * as svc from './service.js';

export function reportRoutes({ limiters, publish }) {
  const r = Router();
  r.post('/', requireVerified, limiters.report, async (req, res) => {
    const out = await svc.report(req.user, reportBody.parse(req.body ?? {}), req.log, publish);
    res.status(201).json(out);
  });
  r.get('/', requireRole('admin'), async (req, res) => {
    res.json({ items: await svc.list(listQuery.parse(req.query).status) });
  });
  r.post('/resolve', requireRole('admin'), async (req, res) => {
    res.json(await svc.resolve(req.user, resolveBody.parse(req.body ?? {}), req.log, publish));
  });
  return r;
}
