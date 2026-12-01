// TẦNG NGHIỆP VỤ của tòa nhà.
import { httpError } from '../../shared/errors.js';
import * as repo from './repository.js';

/** Đổi dòng CSDL thành đúng hình dạng JSON frontend đang đọc (web/public/data/buildings/b1.json). */
export async function getBuilding(id) {
  const b = await repo.findById(id);
  if (!b) return null;
  const pois = await repo.listPois(id);
  return {
    id: b.id,
    name: b.name,
    model: b.model,
    origin: { lat: b.lat, lon: b.lon },
    rotationDeg: b.rotation_deg,
    placeholder: { size: b.placeholder },
    description: b.description,
    pois: pois.map((p) => ({ id: p.id, title: p.title, position: [p.x, p.y, p.z], text: p.text, image: p.image })),
    views: b.views ?? [],
    interiors: b.interiors ?? [],
  };
}

export async function updateInfo(id, body) {
  if (!(await repo.updateInfo(id, body))) throw httpError(404, 'Không có tòa nhà này');
  return getBuilding(id);
}
