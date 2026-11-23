// Tạo tài khoản cho đo tải bằng k6: load+1@example.test … load+N@example.test, cùng mật khẩu, đã xác thực email.
//   npm run seed-load-users -- 200
// Băm mật khẩu MỘT lần rồi dùng chung hash → tạo 200 tài khoản mất vài giây. KHÔNG chạy ở production.
import { config } from '../src/config.js';
import { pool, query } from '../src/infra/db.js';
import { hashPassword } from '../src/shared/password.js';

export const LOAD_PASSWORD = 'mat-khau-test-tai-01';
const n = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 200);

try {
  if (config.isProd) throw new Error('Không tạo tài khoản đo tải trên production.');
  const hash = await hashPassword(LOAD_PASSWORD);
  const { rowCount } = await query(
    `INSERT INTO users (email, password_hash, display_name, email_verified_at)
     SELECT 'load+' || i || '@example.test', $1, 'Tải ' || i, now() FROM generate_series(1, $2::int) AS i
     ON CONFLICT ((lower(email))) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [hash, n],
  );
  console.log(`[seed-load-users] ${rowCount} tài khoản load+1..${n}@example.test, mật khẩu: ${LOAD_PASSWORD}`);
} catch (err) {
  console.error('[seed-load-users]', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
