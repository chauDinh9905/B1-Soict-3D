// TẦNG DỮ LIỆU: góc học và phiên học (chỉ người đã đăng nhập).
import { query } from '../../infra/db.js';

export async function spotsOf(buildingId) {
  const { rows } = await query(
    'SELECT * FROM study_spots WHERE building_id = $1 AND enabled ORDER BY sort_order, id', [buildingId]);
  return rows;
}

export async function findSpot(id) {
  const { rows } = await query('SELECT * FROM study_spots WHERE id = $1 AND enabled', [id]);
  return rows[0] ?? null;
}

const TZ = "'Asia/Ho_Chi_Minh'";
const vnDay = (col) => `(${col} AT TIME ZONE ${TZ})::date`;

/**
 * Chốt các phiên chưa kết thúc của người này. Phút = thời gian thực, tối đa planned + 5, rồi cắt theo trần
 * dailyCap của NGÀY BẮT ĐẦU phiên (giờ Việt Nam) – phiên vắt qua nửa đêm vẫn tính vào ngày bắt đầu.
 * Trả mảng { id, minutes } các phiên vừa chốt.
 */
export async function closeOpen(c, userId, dailyCap, { sessionId = null } = {}) {
  const { rows } = await c.query(
    `SELECT id, planned_minutes, started_at, extract(epoch FROM now() - started_at)::int AS secs FROM study_sessions
     WHERE user_id = $1 AND ended_at IS NULL ${sessionId ? 'AND id = $2' : ''} ORDER BY started_at FOR UPDATE`,
    sessionId ? [userId, sessionId] : [userId]);
  const closed = [];
  for (const s of rows) {
    const { rows: [{ used }] } = await c.query(
      `SELECT coalesce(sum(minutes), 0)::int AS used FROM study_sessions
       WHERE user_id = $1 AND id <> $2 AND ${vnDay('started_at')} = ${vnDay('$3::timestamptz')}`,
      [userId, s.id, s.started_at]);
    const minutes = Math.max(0, Math.min(Math.floor(s.secs / 60), s.planned_minutes + 5, dailyCap - used));
    await c.query('UPDATE study_sessions SET ended_at = now(), minutes = $2 WHERE id = $1', [s.id, minutes]);
    closed.push({ id: s.id, minutes });
  }
  return closed;
}

export async function insertSession(c, { userId, spotId, plannedMinutes }) {
  const { rows: [row] } = await c.query(
    'INSERT INTO study_sessions (user_id, spot_id, planned_minutes) VALUES ($1, $2, $3) RETURNING *',
    [userId, spotId, plannedMinutes]);
  return row;
}

export async function stats(userId) {
  const tz = TZ;
  const { rows: [sum] } = await query(
    `SELECT
       coalesce(sum(minutes) FILTER (WHERE (started_at AT TIME ZONE ${tz})::date = (now() AT TIME ZONE ${tz})::date), 0)::int AS today,
       coalesce(sum(minutes) FILTER (WHERE started_at > now() - interval '7 days'), 0)::int AS week
     FROM study_sessions WHERE user_id = $1`, [userId]);
  const { rows: bySpot } = await query(
    `SELECT s.spot_id, p.name, sum(s.minutes)::int AS minutes FROM study_sessions s JOIN study_spots p ON p.id = s.spot_id
     WHERE s.user_id = $1 AND s.started_at > now() - interval '7 days' AND s.minutes > 0
     GROUP BY s.spot_id, p.name ORDER BY minutes DESC`, [userId]);
  const { rows: [active] } = await query(
    `SELECT s.id, s.spot_id, p.building_id, s.planned_minutes, s.started_at FROM study_sessions s JOIN study_spots p ON p.id = s.spot_id
     WHERE s.user_id = $1 AND s.ended_at IS NULL ORDER BY s.started_at DESC LIMIT 1`, [userId]);
  return { ...sum, bySpot, active: active ?? null };
}

/** Dọn: chốt phiên bỏ quên (quá giờ dự kiến + 5 phút) bằng planned_minutes; xóa phiên cũ hơn keepDays ngày. */
export async function closeAbandoned(c) {
  const { rowCount } = await c.query(
    `UPDATE study_sessions SET ended_at = started_at + make_interval(mins => planned_minutes), minutes = planned_minutes
     WHERE ended_at IS NULL AND started_at + make_interval(mins => planned_minutes + 5) < now()`);
  return rowCount;
}
export async function purgeOld(c, keepDays) {
  const { rowCount } = await c.query('DELETE FROM study_sessions WHERE started_at < now() - make_interval(days => $1)', [keepDays]);
  return rowCount;
}
