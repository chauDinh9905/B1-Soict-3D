import { Router } from 'express';
import { z } from 'zod';
import { getBuilding, updateInfo } from './service.js';
import { httpError } from '../../shared/errors.js';
import { CONTENT_CACHE } from '../../shared/http.js';
import { requireRole } from '../../middleware/requireRole.js';

const buildingUpdate = z.object({
  name: z.string().trim().min(1, 'Thiếu tên').max(120, 'Tên tối đa 120 ký tự'),
  description: z.string().trim().max(5000).nullish().transform((v) => v || null),
});

export function buildingRoutes() {
  const r = Router();
  r.get('/:id', async (req, res) => {
    const b = await getBuilding(req.params.id);
    if (!b) throw httpError(404, 'Không có tòa nhà này');
    res.set('Cache-Control', CONTENT_CACHE);
    res.json(b);
  });
  // Sửa tên, mô tả (chỉ admin). Vị trí, model, góc nhìn đi theo file .glb → sửa qua JSON + seed, không qua API.
  r.put('/:id', requireRole('admin'), async (req, res) => {
    res.json(await updateInfo(req.params.id, buildingUpdate.parse(req.body ?? {})));
  });
  return r;
}
