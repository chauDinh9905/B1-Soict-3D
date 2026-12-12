import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setup, reset, browser, signedIn, query, PASSWORD, vnDate } from '../helpers.js';

let env;
before(async () => { env = await setup(); });
after(async () => { await env?.teardown(); });
beforeEach(reset);

test('đăng ký và đổi tên: chặn link, điện thoại, từ cấm; không thay tên khi lỗi', async () => {
  const sv = await signedIn(env.base, 'names@b1.vn', { displayName: 'Nguyễn Văn An' });
  for (const displayName of ['abc.com', '0912 345 678', 'đéo học']) {
    const registration = await browser(env.base).req('POST', '/api/auth/register', {
      email: 'bad-name@b1.vn', password: PASSWORD, displayName,
    });
    assert.equal(registration.status, 422);
    assert.equal(registration.data.code, 'CONTENT_REJECTED');
    const update = await sv.req('PATCH', '/api/users/me', { displayName });
    assert.equal(update.status, 422);
    assert.equal(update.data.code, 'CONTENT_REJECTED');
  }
  assert.equal((await sv.req('GET', '/api/auth/me')).data.user.displayName, 'Nguyễn Văn An');
  assert.equal((await query("SELECT count(*)::int AS n FROM users WHERE email = 'bad-name@b1.vn'")).rows[0].n, 0);
  for (const displayName of ['An 2k5', '20215555', '  Nguye\u0302\u0303n\u200b   Văn An  ', null]) {
    const r = await sv.req('PATCH', '/api/users/me', { displayName });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.displayName, typeof displayName === 'string' && displayName.includes('Nguye') ? 'Nguyễn Văn An' : displayName);
  }
});

test('tên cũ vi phạm bị ẩn trên lượt xin/cho vía, tin thất lạc và response tạo tin', async () => {
  const sv = await signedIn(env.base, 'legacy-name@b1.vn', { displayName: 'Lan' });
  await query("UPDATE users SET display_name = 'abc.com' WHERE email = 'legacy-name@b1.vn'");
  const wish = await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1, showName: true });
  assert.equal(wish.status, 201);
  assert.equal(wish.data.wish.author, null);
  const gift = await sv.req('POST', '/api/luck/gifts', { courseCode: 'IT3100', presetId: 1, showName: true });
  assert.equal(gift.status, 201);
  assert.equal(gift.data.gift.author, null);
  const item = await sv.req('POST', '/api/lost-items', {
    buildingId: 'b1', kind: 'lost', category: 'vi', title: 'Mất ví màu đen',
    position: [0, 0, 0], happenedOn: vnDate(), showName: true,
  });
  assert.equal(item.status, 201);
  assert.equal(item.data.item.author, null);
  const guest = browser(env.base);
  const course = await guest.req('GET', '/api/luck/courses/IT3100');
  assert.equal(course.status, 200);
  assert.equal(course.data.wishes[0].author, null);
  assert.equal(course.data.gifts[0].author, null);
  const lost = await guest.req('GET', '/api/lost-items?building=b1');
  assert.equal(lost.status, 200);
  assert.equal(lost.data.items[0].author, null);
  // payload websocket được route tạo từ chính gift DTO đã kiểm tra ở trên.
  await query("UPDATE users SET display_name = '  Nguyễn   Văn An  ' WHERE email = 'legacy-name@b1.vn'");
  const clean = await guest.req('GET', '/api/luck/courses/IT3100');
  assert.equal(clean.data.wishes[0].author, 'Nguyễn Văn An');
  assert.equal(clean.data.gifts[0].author, 'Nguyễn Văn An');
  assert.equal((await guest.req('GET', '/api/lost-items?building=b1')).data.items[0].author, 'Nguyễn Văn An');
});

test('check-names: chỉ liệt kê id/tên vi phạm, không email/hash và không sửa dữ liệu', async () => {
  await query("INSERT INTO users (email, display_name) VALUES ('bad@b1.vn', 'abc.com'), ('good@b1.vn', 'Nguyễn Văn An'), ('none@b1.vn', NULL)");
  const before = (await query('SELECT id, email, display_name FROM users ORDER BY id')).rows;
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/check-names.js'], {
    cwd: new URL('../../', import.meta.url), env: process.env,
  });
  const lines = stdout.trim().split(/\r?\n/);
  assert.equal(lines.length, 2);
  const result = JSON.parse(lines[0]);
  assert.deepEqual(Object.keys(result).sort(), ['displayName', 'id', 'reason']);
  assert.equal(result.id, before.find((u) => u.email === 'bad@b1.vn').id);
  assert.equal(result.displayName, 'abc.com');
  assert.match(lines[1], /Có 1 tài khoản/);
  assert.deepEqual((await query('SELECT id, email, display_name FROM users ORDER BY id')).rows, before);
});
