// Các phần dùng khi deploy: chặn truy cập thẳng backend, định dạng request gửi email Brevo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { originSecret, ORIGIN_HEADER } from '../../src/middleware/originSecret.js';
import { brevoRequest, parseAddress } from '../../src/shared/email.js';

const SECRET = 'a'.repeat(40);
function run(mw, { path = '/api/campus', header } = {}) {
  let status = null;
  let nexted = false;
  const req = { path, get: (h) => (h === ORIGIN_HEADER ? header : undefined) };
  const res = { status(s) { status = s; return this; }, json() { return this; } };
  mw(req, res, () => { nexted = true; });
  return { status, nexted };
}

test('originSecret: không cấu hình -> cho qua (dev)', () => {
  assert.ok(run(originSecret([])).nexted);
});

test('originSecret: thiếu / sai header -> 403; đúng -> qua; khóa cũ khi đổi khóa vẫn qua', () => {
  const mw = originSecret([SECRET, 'b'.repeat(40)]);
  assert.equal(run(mw).status, 403);
  assert.equal(run(mw, { header: 'sai' }).status, 403);
  assert.equal(run(mw, { header: `${SECRET}x` }).status, 403);
  assert.ok(run(mw, { header: SECRET }).nexted);
  assert.ok(run(mw, { header: 'b'.repeat(40) }).nexted);
});

test('originSecret: health check của host (gọi thẳng) được miễn', () => {
  const mw = originSecret([SECRET]);
  assert.ok(run(mw, { path: '/healthz' }).nexted);
  assert.ok(run(mw, { path: '/readyz' }).nexted);
});

test('parseAddress tách tên và email', () => {
  assert.deepEqual(parseAddress('B1Web <b1web.hust@gmail.com>'), { name: 'B1Web', email: 'b1web.hust@gmail.com' });
  assert.deepEqual(parseAddress('"Nhóm B1" <a@b.vn>'), { name: 'Nhóm B1', email: 'a@b.vn' });
  assert.deepEqual(parseAddress('a@b.vn'), { email: 'a@b.vn' });
});

test('brevoRequest: đúng endpoint, header api-key, định dạng body của Brevo v3', () => {
  const { url, init } = brevoRequest(
    { to: 'sv@gmail.com', subject: 'Chủ đề', text: 'chữ', html: '<p>chữ</p>' },
    { from: 'B1Web <b1@gmail.com>', apiKey: 'KHOA' },
  );
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(init.headers['api-key'], 'KHOA');
  assert.deepEqual(JSON.parse(init.body), {
    sender: { name: 'B1Web', email: 'b1@gmail.com' },
    to: [{ email: 'sv@gmail.com' }],
    subject: 'Chủ đề',
    textContent: 'chữ',
    htmlContent: '<p>chữ</p>',
  });
});
