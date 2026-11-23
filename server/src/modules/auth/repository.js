// TẦNG DỮ LIỆU: chỉ câu lệnh SQL, không có quy tắc nghiệp vụ.
// Hàm nào nhận `db` thì chạy được cả ngoài transaction (mặc định: pool) lẫn trong transaction (client của tx()).
import { query } from '../../infra/db.js';

const pool = { query };
const COLUMNS = 'id, email, password_hash, display_name, role, email_verified_at, last_login_at, created_at';

/** Trả user mới, hoặc null nếu email đã tồn tại (ràng buộc UNIQUE quyết định – an toàn khi đăng ký đồng thời). */
export async function insertUser({ email, passwordHash, displayName }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO users (email, password_hash, display_name) VALUES ($1, $2, $3)
     ON CONFLICT ((lower(email))) DO NOTHING
     RETURNING ${COLUMNS}`,
    [email, passwordHash, displayName ?? null],
  );
  return rows[0] ?? null;
}

export async function findByEmail(email, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE lower(email) = lower($1)`, [email]);
  return rows[0] ?? null;
}

export async function findById(id, db = pool) {
  const { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

export async function markLogin(id, newPasswordHash = null) {
  await query(
    `UPDATE users SET last_login_at = now(),
       password_hash = COALESCE($2, password_hash),
       updated_at = CASE WHEN $2::text IS NULL THEN updated_at ELSE now() END
     WHERE id = $1`,
    [id, newPasswordHash],
  );
}

export async function logLoginEvent({ userId = null, email, success, reason, ip, userAgent }) {
  await query(
    'INSERT INTO login_events (user_id, email, success, reason, ip, user_agent) VALUES ($1, $2, $3, $4, $5, $6)',
    [userId, email, success, reason, ip ?? null, userAgent?.slice(0, 300) ?? null],
  );
}

export async function markEmailVerified(userId, db = pool) {
  await db.query(
    'UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1',
    [userId],
  );
}

export async function setPassword(userId, passwordHash, db = pool) {
  await db.query('UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1', [userId, passwordHash]);
}

// ---- Token trong email (bảng auth_tokens) ----

/** Vô hiệu các token CHƯA dùng cùng mục đích (chỉ link mới nhất còn hiệu lực). */
export async function revokeTokens(userId, purpose, db = pool) {
  await db.query(
    'UPDATE auth_tokens SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL',
    [userId, purpose],
  );
}

export async function insertToken({ userId, purpose, tokenHash, ttlMinutes }, db = pool) {
  await db.query(
    `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
     VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
    [userId, purpose, tokenHash, ttlMinutes],
  );
}

/** Xem token còn hợp lệ không (KHÔNG tiêu thụ). Trả { user_id, email } hoặc null. */
export async function peekToken(tokenHash, purpose, db = pool) {
  const { rows } = await db.query(
    `SELECT t.user_id, u.email FROM auth_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash = $1 AND t.purpose = $2 AND t.used_at IS NULL AND t.expires_at > now()`,
    [tokenHash, purpose],
  );
  return rows[0] ?? null;
}

/**
 * Tiêu thụ token: MỘT câu UPDATE → dùng đúng một lần kể cả khi bấm link hai lần cùng lúc.
 * Trả user_id hoặc null nếu token sai / hết hạn / đã dùng.
 */
export async function consumeToken(tokenHash, purpose, db = pool) {
  const { rows } = await db.query(
    `UPDATE auth_tokens SET used_at = now()
     WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [tokenHash, purpose],
  );
  return rows[0]?.user_id ?? null;
}
