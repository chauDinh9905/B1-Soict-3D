// Giới hạn tần suất phải hợp thực tế: chặn kẻ dò mật khẩu / spam, nhưng KHÔNG chặn cả lớp dùng chung Wi-Fi.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, query, makeAdmin, PASSWORD } from '../helpers.js';
import { LIMITS } from '../../src/middleware/rateLimit.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(reset);

const login = (b, password = PASSWORD) => b.req('POST', '/api/auth/login', { email: 'sv@gmail.com', password });

test('đăng nhập ĐÚNG 6 lần liên tiếp -> không bị chặn (chỉ đếm lần sai)', async () => {
  await browser(env.base).req('POST', '/api/auth/register', { email: 'sv@gmail.com', password: PASSWORD });
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await login(browser(env.base))).status);
  assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200]);
});

test('sai 5 lần -> lần thứ 6 bị 429 kể cả đúng mật khẩu', async () => {
  await browser(env.base).req('POST', '/api/auth/register', { email: 'sv@gmail.com', password: PASSWORD });
  const b = browser(env.base);
  for (let i = 0; i < 5; i++) assert.equal((await login(b, 'sai-mat-khau-roi')).status, 401);
  const r = await login(b);
  assert.equal(r.status, 429);
  assert.equal(r.data.code, 'RATE_LIMITED');
});

test('cả lớp chung một IP: 10 người đăng ký liên tiếp -> đều thành công', async () => {
  const statuses = [];
  for (let i = 0; i < 10; i++) {
    statuses.push((await browser(env.base).req('POST', '/api/auth/register', { email: `sv${i}@gmail.com`, password: PASSWORD })).status);
  }
  assert.deepEqual(statuses, Array(10).fill(201));
});

test('đăng ký chung IP: đủ hạn mức một giờ được tạo tài khoản, lần kế tiếp bị 429', async () => {
  // Chốt cấu hình theo đề xuất 4; vòng gửi request luôn lấy ngưỡng từ LIMITS.
  assert.equal(LIMITS.register.limit, 100);
  assert.equal(LIMITS.register.windowMs, 60 * 60 * 1000);
  for (let i = 0; i < LIMITS.register.limit; i++) {
    const r = await browser(env.base).req('POST', '/api/auth/register', {
      email: `shared-wifi-${i}@example.test`, password: PASSWORD,
    });
    assert.equal(r.status, 201, `đăng ký thứ ${i + 1}`);
  }
  const blocked = await browser(env.base).req('POST', '/api/auth/register', {
    email: 'shared-wifi-over-limit@example.test', password: PASSWORD,
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.code, 'RATE_LIMITED');
  const { rows: [row] } = await query('SELECT count(*)::int AS n FROM users');
  assert.equal(row.n, LIMITS.register.limit);
});

test('spam góp ý: 20 lần được, lần 21 bị 429', async () => {
  const b = browser(env.base);
  for (let i = 0; i < 20; i++) assert.equal((await b.req('POST', '/api/feedback', { message: `góp ý ${i}` })).status, 201);
  assert.equal((await b.req('POST', '/api/feedback', { message: 'spam' })).status, 429);
  const { rows: [row] } = await query('SELECT count(*)::int AS n FROM feedback');
  assert.equal(row.n, 20);
});

test('admin xóa góp ý rác; user thường không xóa được; xóa lần 2 -> 404', async () => {
  const guest = browser(env.base);
  const { data: { id } } = await guest.req('POST', '/api/feedback', { message: '<script>alert(1)</script>' });
  const user = browser(env.base);
  await user.req('POST', '/api/auth/register', { email: 'sv@gmail.com', password: PASSWORD });
  assert.equal((await user.req('DELETE', `/api/feedback/${id}`)).status, 403);
  await makeAdmin('sv@gmail.com');
  const list = await user.req('GET', '/api/feedback');
  assert.equal(list.data[0].message, '<script>alert(1)</script>');     // lưu nguyên văn; frontend dùng textContent
  assert.equal((await user.req('DELETE', `/api/feedback/${id}`)).status, 204);
  assert.equal((await user.req('DELETE', `/api/feedback/${id}`)).status, 404);
  assert.equal((await user.req('DELETE', '/api/feedback/abc')).status, 400);
});
