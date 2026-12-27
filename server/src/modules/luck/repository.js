// TẦNG DỮ LIỆU: môn học, lượt xin vía, lượt cho vía. Hàm nhận `c` là client của tx() khi cần chạy trong transaction.
import { query } from '../../infra/db.js';

const pool = { query };
const OPEN_WISH = "w.status = 'open' AND w.expires_at > now()";
// Tên hiển thị chỉ khi người dùng cho phép; KHÔNG BAO GIỜ trả user_id hay email ra ngoài.
const AUTHOR = (alias, show) => `CASE WHEN ${show} THEN ${alias}.display_name END`;

// ---------- môn học ----------
export async function findCourse(code, c = pool) {
  const { rows } = await c.query('SELECT * FROM courses WHERE code = $1 AND enabled', [code]);
  return rows[0] ?? null;
}

const likeEscape = (s) => s.replace(/[\\%_]/g, (ch) => `\\${ch}`);

export async function listCourses({ q, limit }) {
  const params = [limit];
  let where = 'enabled';
  if (q) {
    params.push(`${likeEscape(q.toUpperCase())}%`, `%${likeEscape(q)}%`);
    where += ' AND (code LIKE $2 OR name ILIKE $3 OR name_en ILIKE $3)';
  }
  const { rows } = await query(
    `SELECT code, name, name_en, credits, unit, wish_count, luck_count FROM courses
     WHERE ${where} ORDER BY wish_count DESC, sort_order, code LIMIT $1`,
    params,
  );
  return rows;
}

export const addCourseCounts = (c, code, { wishes = 0, luck = 0 }) =>
  c.query('UPDATE courses SET wish_count = greatest(wish_count + $2, 0), luck_count = greatest(luck_count + $3, 0) WHERE code = $1', [code, wishes, luck]);

// ---------- lượt xin vía ----------
export async function recentWishes(code, limit = 30) {
  const { rows } = await query(
    `SELECT w.id, w.course_code, w.exam_date, w.preset_id, w.message, w.luck_received, w.created_at, w.expires_at,
            ${AUTHOR('u', 'w.show_name')} AS author
     FROM luck_wishes w JOIN users u ON u.id = w.user_id
     WHERE w.course_code = $1 AND ${OPEN_WISH}
     ORDER BY w.created_at DESC LIMIT $2`,
    [code, limit],
  );
  return rows;
}

/** Lượt xin đang hiện công khai theo id (kèm tên), hoặc null. */
export async function findOpenWish(id) {
  const { rows } = await query(
    `SELECT w.*, ${AUTHOR('u', 'w.show_name')} AS author
     FROM luck_wishes w JOIN users u ON u.id = w.user_id WHERE w.id = $1 AND ${OPEN_WISH}`, [id]);
  return rows[0] ?? null;
}

export async function countOpenWishesOf(c, userId) {
  const { rows: [{ n }] } = await c.query(
    `SELECT count(*)::int AS n FROM luck_wishes w WHERE w.user_id = $1 AND w.expires_at > now()`, [userId]);
  return n;
}

/** Xóa lượt xin đã HẾT HẠN của chính người này ở môn này (để xin lại được), trừ số đếm. */
export async function purgeOwnExpired(c, userId, code) {
  const { rowCount } = await c.query(
    'DELETE FROM luck_wishes WHERE user_id = $1 AND course_code = $2 AND expires_at <= now()', [userId, code]);
  if (rowCount) await addCourseCounts(c, code, { wishes: -rowCount });
}

/** Trả lượt xin mới, hoặc null nếu người này đã xin môn này. */
export async function insertWish(c, w) {
  const { rows } = await c.query(
    `INSERT INTO luck_wishes (user_id, course_code, exam_date, preset_id, message, show_name, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id, course_code) DO NOTHING
     RETURNING *`,
    [w.userId, w.courseCode, w.examDate, w.presetId, w.message, w.showName, w.expiresAt],
  );
  return rows[0] ?? null;
}

export async function findWish(id, c = pool, { lock = false } = {}) {
  const { rows } = await c.query(`SELECT * FROM luck_wishes WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
  return rows[0] ?? null;
}

export async function deleteWish(c, wish) {
  const { rowCount } = await c.query('DELETE FROM luck_wishes WHERE id = $1', [wish.id]);
  if (rowCount) await addCourseCounts(c, wish.course_code, { wishes: -1 });
  return rowCount > 0;
}

export const setWishStatus = (c, id, status) => c.query('UPDATE luck_wishes SET status = $2 WHERE id = $1', [id, status]);
export const addWishLuck = (c, id, n) => c.query('UPDATE luck_wishes SET luck_received = greatest(luck_received + $2, 0) WHERE id = $1', [id, n]);

export async function wishesOf(userId) {
  const { rows } = await query(
    `SELECT w.*, c.name AS course_name FROM luck_wishes w JOIN courses c ON c.code = w.course_code
     WHERE w.user_id = $1 ORDER BY w.created_at DESC`,
    [userId],
  );
  return rows;
}

// ---------- lượt cho vía ----------
/** Trả lượt cho mới, hoặc null nếu người này đã cho lượt xin này rồi. */
export async function insertGift(c, g) {
  const { rows } = await c.query(
    `INSERT INTO luck_gifts (giver_id, course_code, wish_id, preset_id, message, show_name)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (giver_id, wish_id) WHERE wish_id IS NOT NULL DO NOTHING
     RETURNING *`,
    [g.giverId, g.courseCode, g.wishId, g.presetId, g.message, g.showName],
  );
  return rows[0] ?? null;
}

export async function recentGifts(code, limit = 30) {
  const { rows } = await query(
    `SELECT g.id, g.course_code, g.wish_id, g.preset_id, g.message, g.created_at,
            ${AUTHOR('u', 'g.show_name')} AS author
     FROM luck_gifts g LEFT JOIN users u ON u.id = g.giver_id
     WHERE g.course_code = $1 AND g.status = 'open'
     ORDER BY g.created_at DESC LIMIT $2`,
    [code, limit],
  );
  return rows;
}

/** Lời chúc đang hiện công khai theo id (kèm tên), hoặc null. */
export async function findOpenGift(id) {
  const { rows } = await query(
    `SELECT g.*, ${AUTHOR('u', 'g.show_name')} AS author
     FROM luck_gifts g LEFT JOIN users u ON u.id = g.giver_id WHERE g.id = $1 AND g.status = 'open'`, [id]);
  return rows[0] ?? null;
}

export async function findGift(id, c = pool) {
  const { rows } = await c.query('SELECT * FROM luck_gifts WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export const setGiftStatus = (c, id, status) => c.query('UPDATE luck_gifts SET status = $2 WHERE id = $1', [id, status]);
export const deleteGift = (c, id) => c.query('DELETE FROM luck_gifts WHERE id = $1', [id]);

// ---------- dọn dữ liệu ----------
/** Xóa lượt xin quá hạn và trừ wish_count của từng môn – trong CÙNG transaction (c). Trả số lượt đã xóa. */
export async function purgeExpired(c) {
  const { rows } = await c.query(
    `WITH gone AS (DELETE FROM luck_wishes WHERE expires_at <= now() RETURNING course_code)
     SELECT course_code, count(*)::int AS n FROM gone GROUP BY course_code`,
  );
  for (const r of rows) await addCourseCounts(c, r.course_code, { wishes: -r.n });
  return rows.reduce((s, r) => s + r.n, 0);
}

/** Trước khi xóa tài khoản: trừ wish_count cho các lượt xin của người này (lượt xin bị xóa theo CASCADE). */
export async function releaseWishesOf(c, userId) {
  const { rows } = await c.query(
    'SELECT course_code, count(*)::int AS n FROM luck_wishes WHERE user_id = $1 GROUP BY course_code', [userId]);
  for (const r of rows) await addCourseCounts(c, r.course_code, { wishes: -r.n });
}
