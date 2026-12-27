// TẦNG DỮ LIỆU: tin đồ thất lạc và lượt liên hệ.
import { query } from '../../infra/db.js';

const pool = { query };
const PUBLIC = "i.status = 'open' AND i.expires_at > now()";

export async function buildingInfo(id, c = pool) {
  const { rows } = await c.query('SELECT id, placeholder, interiors FROM buildings WHERE id = $1 AND enabled', [id]);
  return rows[0] ?? null;
}

export async function listPublic({ building, kind, category }, limit = 200) {
  const params = [building, limit];
  let where = `i.building_id = $1 AND ${PUBLIC}`;
  if (kind) { params.push(kind); where += ` AND i.kind = $${params.length}`; }
  if (category) { params.push(category); where += ` AND i.category = $${params.length}`; }
  const { rows } = await query(
    `SELECT i.*, CASE WHEN i.show_name THEN u.display_name END AS author
     FROM lost_items i JOIN users u ON u.id = i.user_id
     WHERE ${where} ORDER BY i.created_at DESC LIMIT $2`,
    params,
  );
  return rows;
}

/** Tin đang hiện công khai theo id (kèm tên người đăng), hoặc null nếu đã đóng / ẩn / hết hạn / bị xóa. */
export async function findPublic(id) {
  const { rows } = await query(
    `SELECT i.*, CASE WHEN i.show_name THEN u.display_name END AS author
     FROM lost_items i JOIN users u ON u.id = i.user_id
     WHERE i.id = $1 AND ${PUBLIC}`, [id]);
  return rows[0] ?? null;
}

export async function countOpenOf(c, userId) {
  const { rows: [{ n }] } = await c.query(
    "SELECT count(*)::int AS n FROM lost_items WHERE user_id = $1 AND status = 'open' AND expires_at > now()", [userId]);
  return n;
}

export async function insert(c, it) {
  const { rows: [row] } = await c.query(
    `INSERT INTO lost_items (user_id, building_id, interior_id, kind, category, title, description, x, y, z, happened_on, show_name)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [it.userId, it.buildingId, it.interiorId, it.kind, it.category, it.title, it.description, ...it.position, it.happenedOn, it.showName],
  );
  return row;
}

export async function find(id, c = pool, { lock = false } = {}) {
  const { rows } = await c.query(`SELECT * FROM lost_items WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  return rows[0] ?? null;
}

/** Sửa các cột cho trước (tên cột đã kiểm soát trong service, không lấy từ người dùng). */
export async function update(c, id, cols) {
  const keys = Object.keys(cols);
  const set = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  const { rows: [row] } = await c.query(
    `UPDATE lost_items SET ${set}, updated_at = now() WHERE id = $1 RETURNING *`, [id, ...keys.map((k) => cols[k])]);
  return row;
}

export async function extend(c, id, days) {
  const { rows: [row] } = await c.query(
    `UPDATE lost_items SET expires_at = greatest(expires_at, now()) + make_interval(days => $2), extended = true, updated_at = now()
     WHERE id = $1 RETURNING *`, [id, days]);
  return row;
}

export const setStatus = (c, id, status) =>
  c.query(`UPDATE lost_items SET status = $2, updated_at = now(),
             resolved_at = CASE WHEN $2 = 'resolved' THEN now() ELSE resolved_at END WHERE id = $1`, [id, status]);

export async function remove(c, id) {
  const { rowCount } = await c.query('DELETE FROM lost_items WHERE id = $1', [id]);
  return rowCount > 0;
}

/** Trả true nếu ghi được, false nếu người này đã liên hệ tin này rồi. */
export async function addContact(c, itemId, userId) {
  const { rowCount } = await c.query(
    'INSERT INTO lost_item_contacts (item_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [itemId, userId]);
  return rowCount > 0;
}

export async function itemsOf(userId) {
  const { rows } = await query('SELECT * FROM lost_items WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100', [userId]);
  return rows;
}

/** Dọn: tin hết hạn, hoặc đã đóng (resolved) quá `days` ngày. Tin bị ẩn để admin xem nên chỉ xóa khi hết hạn. */
export async function purgeOld(c, days) {
  const { rowCount } = await c.query(
    `DELETE FROM lost_items WHERE expires_at <= now()
       OR (status = 'resolved' AND resolved_at < now() - make_interval(days => $1))`, [days]);
  return rowCount;
}
