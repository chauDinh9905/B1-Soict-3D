// TẦNG DỮ LIỆU: chỉ câu lệnh SQL.
import { query } from '../../infra/db.js';

const COLS = 'id, building_id, title, text, image, x, y, z, updated_at';
const params = (p) => [p.buildingId, p.title, p.text, p.image, ...p.position];

/** Trả POI mới, hoặc null nếu id đã tồn tại. buildingId không tồn tại → lỗi 23503 (errorHandler đổi thành 400). */
export async function insert(p) {
  const { rows } = await query(
    `INSERT INTO pois (id, building_id, title, text, image, x, y, z)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (id) DO NOTHING
     RETURNING ${COLS}`,
    [p.id, ...params(p)],
  );
  return rows[0] ?? null;
}

export async function update(id, p) {
  const { rows } = await query(
    `UPDATE pois SET building_id = $2, title = $3, text = $4, image = $5, x = $6, y = $7, z = $8, updated_at = now()
     WHERE id = $1
     RETURNING ${COLS}`,
    [id, ...params(p)],
  );
  return rows[0] ?? null;
}

export async function remove(id) {
  const { rowCount } = await query('DELETE FROM pois WHERE id = $1', [id]);
  return rowCount > 0;
}
