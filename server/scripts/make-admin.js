// Cấp quyền admin cho một tài khoản ĐÃ đăng ký VÀ đã xác thực email. Không có API nào tự nâng quyền – chỉ script này.
//   npm run make-admin -- email@example.com
//   npm run make-admin -- email@example.com --mark-verified    (CHỈ dev/test: đánh dấu đã xác thực email luôn)
import { config } from '../src/config.js';
import { pool, query } from '../src/infra/db.js';

const email = process.argv.slice(2).find((a) => !a.startsWith('--'));
const markVerified = process.argv.includes('--mark-verified');

try {
  if (!email) throw new Error('Cách dùng: npm run make-admin -- email@example.com [--mark-verified]');
  if (markVerified && config.isProd) throw new Error('--mark-verified không dùng được ở production: hãy xác thực email bằng link trong thư.');
  const { rows: [user] } = await query('SELECT id, email, email_verified_at FROM users WHERE lower(email) = lower($1)', [email.trim()]);
  if (!user) throw new Error(`Không có tài khoản ${email} – hãy đăng ký trên web trước.`);
  if (!user.email_verified_at && !markVerified) {
    throw new Error(`${user.email} chưa xác thực email. Bấm link trong thư xác thực (dev: xem Mailpit http://localhost:8025 `
      + 'hoặc log của server), hoặc ở máy dev thêm --mark-verified.');
  }
  await query(
    `UPDATE users SET role = 'admin', updated_at = now(),
       email_verified_at = CASE WHEN $2 THEN COALESCE(email_verified_at, now()) ELSE email_verified_at END
     WHERE id = $1`,
    [user.id, markVerified],
  );
  console.log(`Đã cấp quyền admin cho ${user.email}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
