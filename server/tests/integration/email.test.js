// Xác thực email, quên / đặt lại mật khẩu – chạy hết luồng: API -> outbox -> worker -> "hộp thư" -> link -> API.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, query, fakeMailbox, PASSWORD } from '../helpers.js';
import { runOnce } from '../../src/infra/outbox.js';
import { authJobs } from '../../src/modules/auth/jobs.js';

const log = { warn() {}, error() {}, info() {} };
let env;
let box;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(async () => { await reset(); box = fakeMailbox(); });

const work = async () => { while ((await runOnce(authJobs({ sendMail: box.sendMail }), log)) > 0); };
const EMAIL = 'sv@gmail.com';
const register = (b) => b.req('POST', '/api/auth/register', { email: EMAIL, password: PASSWORD, displayName: 'Châu' });

test('đăng ký -> có email xác thực; bấm link -> emailVerified true; link dùng lần 2 -> 400', async () => {
  const b = browser(env.base);
  assert.equal((await register(b)).data.user.emailVerified, false);
  await work();
  assert.equal(box.sent.length, 1);
  assert.match(box.sent[0].subject, /Xác thực email/);
  assert.match(box.sent[0].html, /Châu/);
  const token = box.lastToken(EMAIL, 'verify');
  assert.ok(token);
  const { rows } = await query('SELECT token_hash FROM auth_tokens');            // CSDL chỉ có bản băm
  assert.ok(rows.every((r) => r.token_hash !== token));
  const { rows: [job] } = await query('SELECT payload FROM outbox');
  assert.ok(!JSON.stringify(job.payload).includes(token));                         // outbox không chứa token gốc

  const other = browser(env.base);                                                 // mở link ở trình duyệt khác cũng được
  assert.equal((await other.req('POST', '/api/auth/verify-email', { token })).status, 204);
  assert.equal((await b.req('GET', '/api/auth/me')).data.user.emailVerified, true);
  const again = await other.req('POST', '/api/auth/verify-email', { token });
  assert.equal(again.status, 400);
  assert.equal(again.data.code, 'TOKEN_INVALID');
});

test('token sai dạng / không tồn tại / hết hạn -> 400 TOKEN_INVALID', async () => {
  const b = browser(env.base);
  await register(b);
  await work();
  for (const token of ['', 'abc', 'x'.repeat(43), '<script>']) {
    const r = await b.req('POST', '/api/auth/verify-email', { token });
    assert.equal(r.status, 400, token);
    assert.equal(r.data.code, 'TOKEN_INVALID');
  }
  await query("UPDATE auth_tokens SET expires_at = now() - interval '1 minute'");
  assert.equal((await b.req('POST', '/api/auth/verify-email', { token: box.lastToken(EMAIL, 'verify') })).status, 400);
});

test('gửi lại email xác thực: link cũ hết hiệu lực; đã xác thực -> 204; quá 3 lần/giờ -> 429', async () => {
  const b = browser(env.base);
  await register(b);
  await work();
  const first = box.lastToken(EMAIL, 'verify');
  assert.equal((await b.req('POST', '/api/auth/verify-email/resend')).status, 202);
  await work();
  const second = box.lastToken(EMAIL, 'verify');
  assert.notEqual(first, second);
  assert.equal((await b.req('POST', '/api/auth/verify-email', { token: first })).status, 400);
  assert.equal((await b.req('POST', '/api/auth/verify-email/resend')).status, 202);
  assert.equal((await b.req('POST', '/api/auth/verify-email/resend')).status, 202);
  assert.equal((await b.req('POST', '/api/auth/verify-email/resend')).status, 429);
  assert.equal((await browser(env.base).req('POST', '/api/auth/verify-email/resend')).status, 401);
});

test('quên mật khẩu: email có và không có tài khoản -> cùng 202, cùng nội dung; chỉ email thật nhận thư', async () => {
  await register(browser(env.base));
  await work();
  box.sent.length = 0;
  const known = await browser(env.base).req('POST', '/api/auth/password/forgot', { email: EMAIL });
  const unknown = await browser(env.base).req('POST', '/api/auth/password/forgot', { email: 'khong-co@gmail.com' });
  assert.equal(known.status, 202);
  assert.equal(unknown.status, 202);
  assert.deepEqual(known.data, unknown.data);
  await work();
  assert.deepEqual(box.sent.map((m) => m.to), [EMAIL]);
  assert.match(box.sent[0].subject, /Đặt lại mật khẩu/);
});

test('đặt lại mật khẩu: mọi thiết bị bị đăng xuất, mật khẩu mới dùng được, link dùng 1 lần, email coi như đã xác thực', async () => {
  const phone = browser(env.base);
  await register(phone);
  const laptop = browser(env.base);
  await laptop.req('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD });
  await browser(env.base).req('POST', '/api/auth/password/forgot', { email: EMAIL });
  await work();
  const token = box.lastToken(EMAIL, 'reset');
  box.sent.length = 0;

  const tooShort = await browser(env.base).req('POST', '/api/auth/password/reset', { token, password: 'ngan' });
  assert.equal(tooShort.status, 400);                                     // sai quy tắc → token KHÔNG bị phí
  const sameAsEmail = await browser(env.base).req('POST', '/api/auth/password/reset', { token, password: EMAIL });
  assert.equal(sameAsEmail.status, 400);

  const NEW = 'mat-khau-moi-rat-dai-456';
  assert.equal((await browser(env.base).req('POST', '/api/auth/password/reset', { token, password: NEW })).status, 204);
  await work();
  assert.equal(box.sent.length, 1);
  assert.equal(box.sent[0].to, EMAIL);
  assert.match(box.sent[0].subject, /Mật khẩu.*thay đổi/);
  assert.match(box.sent[0].text, /đặt lại qua Quên mật khẩu/);
  for (const secret of [PASSWORD, NEW, token]) assert.ok(!JSON.stringify(box.sent[0]).includes(secret));
  assert.doesNotMatch(box.sent[0].text + box.sent[0].html, /#(?:verify|reset)=|\b(?:\d{1,3}\.){3}\d{1,3}\b/);
  assert.equal((await phone.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await laptop.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await browser(env.base).req('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD })).status, 401);
  const ok = await browser(env.base).req('POST', '/api/auth/login', { email: EMAIL, password: NEW });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.emailVerified, true);
  assert.equal((await browser(env.base).req('POST', '/api/auth/password/reset', { token, password: 'lan-thu-hai-khong-duoc' })).status, 400);
});

test('hai request đặt lại cùng lúc với một token -> đúng một cái thành công', async () => {
  await register(browser(env.base));
  await browser(env.base).req('POST', '/api/auth/password/forgot', { email: EMAIL });
  await work();
  const token = box.lastToken(EMAIL, 'reset');
  const results = await Promise.all([
    browser(env.base).req('POST', '/api/auth/password/reset', { token, password: 'mat-khau-moi-so-mot-1' }),
    browser(env.base).req('POST', '/api/auth/password/reset', { token, password: 'mat-khau-moi-so-hai-2' }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [204, 400]);
});

test('quên mật khẩu: quá 3 lần/giờ cho cùng một email -> 429 (không spam được hộp thư người khác)', async () => {
  const statuses = [];
  for (let i = 0; i < 4; i++) {
    statuses.push((await browser(env.base).req('POST', '/api/auth/password/forgot', { email: EMAIL })).status);
  }
  assert.deepEqual(statuses, [202, 202, 202, 429]);
});

test('đổi mật khẩu chỉ gửi một email cảnh báo khi thành công, giờ Việt Nam và không chứa bí mật', async () => {
  const b = browser(env.base);
  const {data: {user}} = await register(b);
  await work();
  const oldToken = box.lastToken(EMAIL, 'verify');
  box.sent.length = 0;
  const NEW = 'mat-khau-moi-canh-bao-123';
  assert.equal((await b.req('POST', '/api/users/me/password', {currentPassword: 'sai-mat-khau-roi', newPassword: NEW})).status, 401);
  await work();
  assert.equal(box.sent.length, 0);
  const started = Date.now();
  assert.equal((await b.req('POST', '/api/users/me/password', {currentPassword: PASSWORD, newPassword: NEW})).status, 204);
  const {rows: [job]} = await query("SELECT payload FROM outbox WHERE kind = 'email.password_changed'");
  assert.ok(job);
  assert.deepEqual(Object.keys(job.payload).sort(), ['at', 'how', 'userId']);
  assert.equal(job.payload.userId, user.id);
  assert.equal(job.payload.how, 'change');
  assert.ok(Date.parse(job.payload.at) >= started && Date.parse(job.payload.at) <= Date.now());
  // Giả lập việc cũ đang chờ gửi: email phải dùng thời điểm sự kiện, không dùng giờ worker.
  await query("UPDATE outbox SET payload = jsonb_set(payload, '{at}', $1::jsonb) WHERE kind = 'email.password_changed'", [JSON.stringify('2026-12-10T00:01:02.000Z')]);
  await work();
  assert.equal(box.sent.length, 1);
  const mail = box.sent[0];
  assert.equal(mail.to, EMAIL);
  assert.match(mail.subject, /Mật khẩu.*thay đổi/);
  assert.match(mail.text, /đổi trong tài khoản/);
  assert.match(mail.text, /07:01:02/);
  assert.match(mail.text, /10\/12\/2026/);
  assert.match(mail.text, /giờ Việt Nam/);
  assert.match(mail.text, /Nếu không phải bạn, hãy dùng Quên mật khẩu ngay/);
  for (const secret of [PASSWORD, NEW, oldToken]) assert.ok(!JSON.stringify(mail).includes(secret));
  assert.doesNotMatch(mail.text + mail.html, /#(?:verify|reset)=|\b(?:\d{1,3}\.){3}\d{1,3}\b/);
  await work();
  assert.equal(box.sent.length, 1);
});

test('transaction mật khẩu và email: outbox lỗi thì cả đổi/reset mật khẩu và token đều được hoàn tác', async () => {
  const b = browser(env.base);
  const {data: {user}} = await register(b);
  await browser(env.base).req('POST', '/api/auth/password/forgot', {email: EMAIL});
  await work();
  const token = box.lastToken(EMAIL, 'reset');
  const {rows: [before]} = await query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
  const NEW = 'mat-khau-moi-transaction-123';
  // Chỉ tác động tour_test; chặn INSERT để kiểm tra rollback của transaction thật.
  await query("ALTER TABLE outbox ADD CONSTRAINT test_password_notice_rollback CHECK (kind <> 'email.password_changed') NOT VALID");
  try {
    const change = await b.req('POST', '/api/users/me/password', {currentPassword: PASSWORD, newPassword: NEW});
    assert.equal(change.status, 500);
    const reset = await browser(env.base).req('POST', '/api/auth/password/reset', {token, password: NEW});
    assert.equal(reset.status, 500);
    const {rows: [after]} = await query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    assert.equal(after.password_hash, before.password_hash);
    const {rows: [link]} = await query("SELECT used_at FROM auth_tokens WHERE user_id = $1 AND purpose = 'reset_password'", [user.id]);
    assert.equal(link.used_at, null);
    const {rows: [jobs]} = await query("SELECT count(*)::int AS n FROM outbox WHERE kind = 'email.password_changed'");
    assert.equal(jobs.n, 0);
  } finally {
    await query('ALTER TABLE outbox DROP CONSTRAINT test_password_notice_rollback');
  }
  assert.equal((await browser(env.base).req('POST', '/api/auth/password/reset', {token, password: NEW})).status, 204);
});

test('email cảnh báo chưa gửi bị hủy khi xóa tài khoản', async () => {
  const b = browser(env.base);
  const {data: {user}} = await register(b);
  await work();
  box.sent.length = 0;
  const NEW = 'mat-khau-moi-roi-xoa-123';
  assert.equal((await b.req('POST', '/api/users/me/password', {currentPassword: PASSWORD, newPassword: NEW})).status, 204);
  const {rows: [jobs]} = await query("SELECT count(*)::int AS n FROM outbox WHERE kind = 'email.password_changed' AND done_at IS NULL");
  assert.equal(jobs.n, 1);
  assert.equal((await b.req('DELETE', '/api/users/me', {password: NEW})).status, 204);
  await work();
  assert.equal(box.sent.length, 0);
  // Handler cũng bỏ qua user đã xóa nếu nhận lại một việc cũ.
  await authJobs({sendMail: box.sendMail})['email.password_changed']({userId: user.id, at: new Date().toISOString(), how: 'change'}, {query});
  assert.equal(box.sent.length, 0);
});
