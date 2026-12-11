// TẦNG DỮ LIỆU của hồ sơ người dùng.
import { query } from '../../infra/db.js';
import { releaseWishesOf } from '../luck/repository.js';

const pool = { query };
const COLUMNS = 'id, email, password_hash, display_name, role, email_verified_at, last_login_at, created_at';

export async function updateDisplayName(id, displayName) {
  const { rows } = await query(
    `UPDATE users SET display_name = $2, updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`,
    [id, displayName],
  );
  return rows[0] ?? null;
}

export async function setPassword(id, passwordHash, db = pool) {
  await db.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [id, passwordHash]);
}

/**
 * Xóa tài khoản và dữ liệu cá nhân đi kèm. Chạy trong transaction (db = client của tx()).
 * - login_events: xóa theo user_id VÀ theo email (các lần đăng nhập sai không gắn user_id vẫn chứa email).
 * - auth_tokens, oauth_accounts: ON DELETE CASCADE. feedback.user_id: ON DELETE SET NULL (góp ý vẫn giữ, ẩn danh).
 * - Nội dung do người dùng tạo: lost_items, lost_item_contacts, luck_wishes, study_sessions, reports → CASCADE;
 *   luck_gifts.giver_id → SET NULL (vía đã cho vẫn tính, mất tên). Số đếm wish_count của môn phải trừ TRƯỚC khi xóa.
 * - Phiên học đang đếm trên Redis tự hết khi tới giờ kết thúc (định danh là HMAC, không chứa id thật).
 */
export async function deleteUser(user, db = pool) {
  await db.query('DELETE FROM login_events WHERE user_id = $1 OR lower(email) = lower($2)', [user.id, user.email]);
  await db.query(`DELETE FROM outbox WHERE done_at IS NULL AND (payload->>'userId' = $1 OR lower(payload->>'email') = lower($2))`, [user.id, user.email]);
  await releaseWishesOf(db, user.id);
  await db.query('DELETE FROM users WHERE id = $1', [user.id]);
}
