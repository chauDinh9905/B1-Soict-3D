import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';

// Chỉ tin proxy loopback của test, không bật trust proxy=true cho môi trường thật.
process.env.TRUST_PROXY = 'loopback';
const {setup, reset, browser, query, fakeMailbox, PASSWORD} = await import('../helpers.js');
const {runOnce} = await import('../../src/infra/outbox.js');
const {authJobs} = await import('../../src/modules/auth/jobs.js');
const EMAIL = 'account-limit@example.test';
const UNKNOWN = 'unknown-account@example.test';
const LIMIT = 30;
let env;
before(async () => { env = await setup(); });
after(async () => { await env?.teardown(); });
beforeEach(reset);
const fromIp = n => ({'X-Forwarded-For': `198.51.100.${n}`});
const login = (email, password, ip) => browser(env.base).req('POST', '/api/auth/login', {email, password}, fromIp(ip));
const variant = (email, i) => i % 2 ? ` ${email.toUpperCase()} ` : email;

test('30 lần sai từ nhiều IP khóa cả email thật/giả; reset hợp lệ chỉ mở lại đúng tài khoản', async () => {
  assert.equal((await browser(env.base).req('POST', '/api/auth/register', {email: EMAIL, password: PASSWORD})).status, 201);
  for (let i = 1; i <= LIMIT; i++) {
    const known = await login(variant(EMAIL, i), 'sai-mat-khau-roi', i);
    const unknown = await login(variant(UNKNOWN, i), 'sai-mat-khau-roi', i);
    assert.equal(known.status, 401, `email thật, lần ${i}`);
    assert.equal(unknown.status, 401, `email giả, lần ${i}`);
    assert.deepEqual(known.data, unknown.data);
  }
  const {rows: [events]} = await query('SELECT count(DISTINCT ip)::int AS n FROM login_events WHERE lower(email) = $1', [EMAIL]);
  assert.equal(events.n, LIMIT); // Chứng minh test thực sự đi qua 30 IP, không bị ngưỡng (IP,email) chặn.
  const blocked = await login(EMAIL, 'sai-mat-khau-roi', LIMIT + 1);
  const unknownBlocked = await login(UNKNOWN, 'sai-mat-khau-roi', LIMIT + 1);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.code, 'RATE_LIMITED');
  assert.equal(unknownBlocked.status, 429);
  assert.deepEqual(blocked.data, unknownBlocked.data);
  assert.equal((await login(EMAIL, PASSWORD, LIMIT + 2)).status, 429);

  const box = fakeMailbox();
  assert.equal((await browser(env.base).req('POST', '/api/auth/password/forgot', {email: EMAIL})).status, 202);
  const log = {warn() {}, error() {}, info() {}};
  while (await runOnce(authJobs({sendMail: box.sendMail}), log) > 0);
  const token = box.lastToken(EMAIL, 'reset');
  assert.ok(token);
  const NEW = 'mat-khau-moi-sau-reset-123';
  const invalid = await browser(env.base).req('POST', '/api/auth/password/reset', {token: 'x'.repeat(43), password: NEW});
  assert.equal(invalid.status, 400);
  assert.equal((await login(EMAIL, PASSWORD, LIMIT + 3)).status, 429);
  // Email tùy ý trong body không được quyết định tài khoản nào được mở khóa.
  const restored = await browser(env.base).req('POST', '/api/auth/password/reset', {token, password: NEW, email: UNKNOWN});
  assert.equal(restored.status, 204);
  assert.equal((await login(EMAIL.toUpperCase(), NEW, LIMIT + 1)).status, 200);
  assert.equal((await login(UNKNOWN, NEW, LIMIT + 4)).status, 429);
});

test('đăng nhập đúng và dữ liệu không hợp lệ không chiếm hạn mức sai mật khẩu của tài khoản', async () => {
  assert.equal((await browser(env.base).req('POST', '/api/auth/register', {email: EMAIL, password: PASSWORD})).status, 201);
  for (let i = 1; i <= LIMIT + 1; i++) {
    assert.equal((await login(variant(EMAIL, i), PASSWORD, 200)).status, 200, `đăng nhập đúng lần ${i}`);
    const invalid = await browser(env.base).req('POST', '/api/auth/login', {email: variant(EMAIL, i)}, fromIp(i));
    assert.equal(invalid.status, 400, `thiếu mật khẩu lần ${i}`);
  }
  assert.equal((await login(EMAIL, PASSWORD, 201)).status, 200);
});
