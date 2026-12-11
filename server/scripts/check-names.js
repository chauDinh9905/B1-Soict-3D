// Chỉ đọc; in JSON từng tài khoản có tên vi phạm để admin xem, không thay dữ liệu.
import { pool, query } from '../src/infra/db.js';
import { displayName } from '../src/shared/schemas.js';

try {
  const { rows } = await query('SELECT id, display_name FROM users WHERE display_name IS NOT NULL ORDER BY id');
  let count = 0;
  for (const user of rows) {
    const result = displayName.safeParse(user.display_name);
    if (result.success) continue;
    console.log(JSON.stringify({ id: user.id, displayName: user.display_name, reason: result.error.issues[0].message }));
    count++;
  }
  console.log(`Có ${count} tài khoản cần xem lại tên hiển thị. Không thay đổi dữ liệu.`);
} catch (err) {
  console.error('Không kiểm tra được tên hiển thị:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
