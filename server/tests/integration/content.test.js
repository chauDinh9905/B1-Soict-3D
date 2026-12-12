// Các API nội dung cũ – phải trả ĐÚNG hình dạng như trước khi chuyển từ SQLite sang Postgres.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { setup, reset, browser, query, loginAsAdmin, signedIn } from '../helpers.js';

// fetch() tự thêm "Cache-Control: no-cache" khi có If-None-Match (theo chuẩn Fetch) → server buộc trả 200.
// Dùng node:http để gửi y như trình duyệt hỏi lại bản đã cache.
const statusWithEtag = (url, etag) => new Promise((ok, fail) => {
  request(url, { headers: { 'If-None-Match': etag } }, (res) => { res.resume(); ok(res.statusCode); }).on('error', fail).end();
});

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(reset);

test('healthz và readyz', async () => {
  const b = browser(env.base);
  assert.equal((await b.req('GET', '/healthz')).status, 200);
  assert.equal((await b.req('GET', '/readyz')).status, 200);
});

test('GET /campus giống hệt file tĩnh web/public/data/campus.json', async () => {
  const { data } = await browser(env.base).req('GET', '/api/campus');
  const expected = JSON.parse(await readFile(new URL('../../../web/public/data/campus.json', import.meta.url), 'utf8'));
  assert.deepEqual(data, expected);
});

test('GET /buildings/b1 giống hệt file tĩnh web/public/data/buildings/b1.json', async () => {
  const { data } = await browser(env.base).req('GET', '/api/buildings/b1');
  const expected = JSON.parse(await readFile(new URL('../../../web/public/data/buildings/b1.json', import.meta.url), 'utf8'));
  assert.deepEqual(
    { ...data, description: data.description ?? undefined },
    { ...expected, description: expected.description ?? undefined },
  );
});

test('tòa nhà không tồn tại -> 404 có code', async () => {
  const r = await browser(env.base).req('GET', '/api/buildings/zz');
  assert.equal(r.status, 404);
  assert.equal(r.data.code, 'NOT_FOUND');
});

test('gửi góp ý rỗng -> 400, hợp lệ -> 201', async () => {
  const b = browser(env.base);
  assert.equal((await b.req('POST', '/api/feedback', { message: '' })).status, 400);
  assert.equal((await b.req('POST', '/api/feedback', { message: 'Đẹp quá' })).status, 201);
});

test('admin chỉ dùng session: Bearer cũ không có tác dụng; user thường và admin chưa xác thực bị chặn', async () => {
  const b = browser(env.base);
  assert.equal((await b.req('GET', '/api/feedback')).status, 401);
  for (const path of ['/api/feedback', '/api/reports', '/api/stats']) {
    assert.equal((await b.req('GET', path, undefined, { Authorization: `Bearer ${process.env.ADMIN_TOKEN || 'token-cu-chi-de-test'}` })).status, 401);
  }
  const user = await signedIn(env.base, 'normal@b1.vn');
  assert.equal((await user.req('GET', '/api/feedback')).status, 403);
  await query("UPDATE users SET role = 'admin', email_verified_at = NULL WHERE email = 'normal@b1.vn'");
  const pending = await user.req('GET', '/api/reports');
  assert.equal(pending.status, 403);
  assert.equal(pending.data.code, 'EMAIL_NOT_VERIFIED');
  const admin = await loginAsAdmin(env.base);
  for (const path of ['/api/feedback', '/api/reports', '/api/stats']) assert.equal((await admin.req('GET', path)).status, 200);
});

test('đếm lượt xem nguyên tử: 20 khách KHÁC NHAU cùng lúc -> đúng 20', async () => {
  const b = browser(env.base);
  await Promise.all(Array.from({ length: 20 }, (_, i) =>
    b.req('POST', '/api/stats/visit', undefined, { 'User-Agent': `trinh-duyet-${i}` })));
  const { rows: [row] } = await query('SELECT sum(count)::int AS n FROM visits');
  assert.equal(row.n, 20);
});

test('một khách gửi 20 lượt trong ngày -> chỉ đếm 1', async () => {
  const b = browser(env.base);
  await Promise.all(Array.from({ length: 20 }, () =>
    b.req('POST', '/api/stats/visit', undefined, { 'User-Agent': 'cung-mot-trinh-duyet' })));
  const { rows: [row] } = await query('SELECT sum(count)::int AS n FROM visits');
  assert.equal(row.n, 1);
});

test('người ĐÃ đăng nhập đọc nội dung công khai: không Set-Cookie, có Cache-Control public, ETag -> 304', async () => {
  const b = browser(env.base);
  await b.req('POST', '/api/auth/register', { email: 'sv@gmail.com', password: 'mat-khau-du-dai-123' });
  assert.ok(b.cookie);
  for (const path of ['/api/campus', '/api/buildings/b1']) {
    const res = await fetch(env.base + path, { headers: { Cookie: b.cookie } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.headers.getSetCookie(), [], path);
    assert.match(res.headers.get('cache-control'), /public/);
    assert.equal(await statusWithEtag(env.base + path, res.headers.get('etag')), 304);
  }
  // các đường dẫn cần đăng nhập vẫn nhận ra người dùng
  assert.equal((await b.req('GET', '/api/auth/me')).status, 200);
});

test('x-request-id: giá trị an toàn được giữ, giá trị lạ bị thay bằng uuid', async () => {
  const ok = await fetch(`${env.base}/api/campus`, { headers: { 'x-request-id': 'abc-123' } });
  assert.equal(ok.headers.get('x-request-id'), 'abc-123');
  const bad = await fetch(`${env.base}/api/campus`, { headers: { 'x-request-id': 'x'.repeat(200) } });
  assert.match(bad.headers.get('x-request-id'), /^[0-9a-f-]{36}$/);
});

test('response API mặc định Cache-Control: no-store (Vercel CDN không được cache dữ liệu riêng)', async () => {
  const b = browser(env.base);
  await b.req('POST', '/api/auth/register', { email: 'rieng@gmail.com', password: 'mat-khau-du-dai-123' });
  for (const path of ['/api/auth/me', '/api/khong-co', '/api/feedback']) {
    const res = await fetch(env.base + path, { headers: { Cookie: b.cookie } });
    assert.equal(res.headers.get('cache-control'), 'no-store', path);
  }
  const campus = await fetch(`${env.base}/api/campus`);
  assert.match(campus.headers.get('cache-control'), /^public/);
});
