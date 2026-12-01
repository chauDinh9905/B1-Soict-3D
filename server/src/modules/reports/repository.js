// TẦNG DỮ LIỆU: báo cáo vi phạm.
import { query } from '../../infra/db.js';

/** Trả true nếu ghi được, false nếu người này đã báo cáo nội dung này rồi. */
export async function insert(c, r) {
  const { rowCount } = await c.query(
    `INSERT INTO reports (target_type, target_id, reporter_id, reason, note) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (target_type, target_id, reporter_id) DO NOTHING`,
    [r.targetType, r.targetId, r.reporterId, r.reason, r.note],
  );
  return rowCount > 0;
}

/** Số người khác nhau đang báo cáo (chưa xử lý) nội dung này. */
export async function countOpen(c, targetType, targetId) {
  const { rows: [{ n }] } = await c.query(
    "SELECT count(*)::int AS n FROM reports WHERE target_type = $1 AND target_id = $2 AND status = 'open'",
    [targetType, targetId],
  );
  return n;
}

/** Gộp theo nội dung: mỗi dòng một nội dung kèm số báo cáo, các lý do, lúc báo cáo đầu tiên. */
export async function listGrouped(status, limit = 100) {
  const { rows } = await query(
    `SELECT target_type, target_id, count(*)::int AS reports, array_agg(DISTINCT reason) AS reasons,
            array_remove(array_agg(note ORDER BY created_at), NULL) AS notes,
            min(created_at) AS first_at, max(created_at) AS last_at
     FROM reports WHERE status = $1
     GROUP BY target_type, target_id
     ORDER BY count(*) DESC, min(created_at)
     LIMIT $2`,
    [status, limit],
  );
  return rows;
}

export async function closeOpen(c, { targetType, targetId, status, adminId }) {
  const { rowCount } = await c.query(
    `UPDATE reports SET status = $3, resolved_by = $4, resolved_at = now()
     WHERE target_type = $1 AND target_id = $2 AND status = 'open'`,
    [targetType, targetId, status, adminId],
  );
  return rowCount;
}
