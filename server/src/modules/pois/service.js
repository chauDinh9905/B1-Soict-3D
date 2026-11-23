// TẦNG NGHIỆP VỤ: quy tắc thêm / sửa / xóa điểm thông tin. Không biết gì về HTTP.
import { AppError, httpError } from '../../shared/errors.js';
import * as repo from './repository.js';

/** Hình dạng POI trả cho trình duyệt (cùng kiểu với phần pois trong GET /buildings/:id, thêm buildingId, updatedAt). */
export const toPublic = (p) => ({
  id: p.id,
  buildingId: p.building_id,
  title: p.title,
  position: [p.x, p.y, p.z],
  text: p.text,
  image: p.image,
  updatedAt: p.updated_at,
});

const NOT_FOUND = () => httpError(404, 'Không có điểm thông tin này');

export async function create(body) {
  const row = await repo.insert(body);
  if (!row) throw new AppError(409, 'POI_EXISTS', 'Đã có điểm thông tin với id này');
  return toPublic(row);
}

export async function update(id, body) {
  const row = await repo.update(id, body);
  if (!row) throw NOT_FOUND();
  return toPublic(row);
}

export async function remove(id) {
  if (!(await repo.remove(id))) throw NOT_FOUND();
}
