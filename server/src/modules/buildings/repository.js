// TẦNG DỮ LIỆU: chỉ câu lệnh SQL.
import { query } from '../../infra/db.js';

export async function findById(id) {
  const { rows } = await query('SELECT * FROM buildings WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listPois(buildingId) {
  const { rows } = await query('SELECT * FROM pois WHERE building_id = $1 ORDER BY id', [buildingId]);
  return rows;
}

/** Sửa tên, mô tả. Trả true nếu có tòa nhà này. */
export async function updateInfo(id, { name, description }) {
  const { rowCount } = await query('UPDATE buildings SET name = $2, description = $3 WHERE id = $1', [id, name, description]);
  return rowCount > 0;
}
