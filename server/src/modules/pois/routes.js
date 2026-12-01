// TẦNG HTTP: thêm / sửa / xóa điểm thông tin – chỉ quản trị viên. Xem docs/API.md.
import { Router } from 'express';
import { requireRole } from '../../middleware/requireRole.js';
import { poiCreate, poiUpdate } from './schemas.js';
import * as svc from './service.js';

export function poiRoutes() {
  const r = Router();
  r.use(requireRole('admin'));
  r.post('/', async (req, res) => {
    res.status(201).json({ poi: await svc.create(poiCreate.parse(req.body ?? {})) });
  });
  r.put('/:id', async (req, res) => {
    res.json({ poi: await svc.update(req.params.id, poiUpdate.parse(req.body ?? {})) });
  });
  r.delete('/:id', async (req, res) => {
    await svc.remove(req.params.id);
    res.status(204).end();
  });
  return r;
}
