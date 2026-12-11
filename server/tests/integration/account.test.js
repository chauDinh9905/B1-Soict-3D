// Thiết bị đang đăng nhập, hồ sơ, đổi mật khẩu, xóa tài khoản.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, query, redis, PASSWORD } from '../helpers.js';
import {endAllSessions} from '../../src/middleware/session.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(reset);

const EMAIL = 'sv@gmail.com';
async function twoDevices() {
  const phone = browser(env.base);
  const { data } = await phone.req('POST', '/api/auth/register', { email: EMAIL, password: PASSWORD }, { 'User-Agent': 'Dien thoai' });
  const laptop = browser(env.base);
  await laptop.req('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD }, { 'User-Agent': 'Laptop' });
  return { phone, laptop, userId: data.user.id };
}

test('GET /auth/sessions: liệt kê thiết bị, đánh dấu thiết bị hiện tại, KHÔNG lộ session id thật', async () => {
  const { phone, laptop } = await twoDevices();
  const r = await phone.req('GET', '/api/auth/sessions');
  assert.equal(r.status, 200);
  assert.equal(r.data.sessions.length, 2);
  assert.deepEqual(r.data.sessions.filter((s) => s.current).map((s) => s.userAgent), ['Dien thoai']);
  const text = JSON.stringify(r.data);
  assert.ok(!text.includes(phone.sid) && !text.includes(laptop.sid));
  assert.equal((await browser(env.base).req('GET', '/api/auth/sessions')).status, 401);
});

test('DELETE /auth/sessions/:id: đăng xuất từ xa thiết bị kia; id lạ -> 404', async () => {
  const { phone, laptop } = await twoDevices();
  const { data } = await phone.req('GET', '/api/auth/sessions');
  const other = data.sessions.find((s) => !s.current);
  assert.equal((await phone.req('DELETE', `/api/auth/sessions/${other.id}`)).status, 204);
  assert.equal((await laptop.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await phone.req('GET', '/api/auth/me')).status, 200);
  assert.equal((await phone.req('DELETE', '/api/auth/sessions/khong-co')).status, 404);
});

test('DELETE /auth/sessions: đăng xuất mọi thiết bị khác, giữ thiết bị này', async () => {
  const { phone, laptop } = await twoDevices();
  assert.equal((await phone.req('DELETE', '/api/auth/sessions')).status, 204);
  assert.equal((await laptop.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await phone.req('GET', '/api/auth/me')).status, 200);
  assert.equal((await phone.req('GET', '/api/auth/sessions')).data.sessions.length, 1);
});

test('danh sách thiết bị tự dọn phiên đã hết hạn trên Redis', async () => {
  const { phone, laptop, userId } = await twoDevices();
  await redis.del(`sess:${laptop.sid}`);                     // giả lập phiên tự hết hạn
  assert.equal((await phone.req('GET', '/api/auth/sessions')).data.sessions.length, 1);
  assert.deepEqual(await redis.sMembers(`user:sessions:${userId}`), [phone.sid]);
});

test('PATCH /users/me: đổi tên hiển thị; tên rỗng -> 400; null -> xóa tên', async () => {
  const { phone } = await twoDevices();
  const r = await phone.req('PATCH', '/api/users/me', { displayName: '  Châu  ' });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.displayName, 'Châu');
  assert.equal((await phone.req('PATCH', '/api/users/me', { displayName: '' })).status, 400);
  assert.equal((await phone.req('PATCH', '/api/users/me', { displayName: null })).data.user.displayName, null);
  assert.equal((await browser(env.base).req('PATCH', '/api/users/me', { displayName: 'X' })).status, 401);
});

test('đổi mật khẩu: sai mật khẩu hiện tại -> 401; thành công -> thiết bị khác bị đăng xuất, thiết bị này đổi sid nhưng vẫn đăng nhập', async () => {
  const { phone, laptop } = await twoDevices();
  const NEW = 'mat-khau-moi-rat-dai-789';
  const wrong = await phone.req('POST', '/api/users/me/password', { currentPassword: 'sai-roi-sai-roi', newPassword: NEW });
  assert.equal(wrong.status, 401);
  assert.equal((await phone.req('POST', '/api/users/me/password', { currentPassword: PASSWORD, newPassword: PASSWORD })).status, 400);
  assert.equal((await phone.req('POST', '/api/users/me/password', { currentPassword: PASSWORD, newPassword: 'ngan' })).status, 400);
  const oldSid = phone.sid;
  assert.equal((await phone.req('POST', '/api/users/me/password', { currentPassword: PASSWORD, newPassword: NEW })).status, 204);
  assert.notEqual(phone.sid, oldSid);
  assert.equal((await phone.req('GET', '/api/auth/me')).status, 200);
  assert.equal((await laptop.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await browser(env.base).req('POST', '/api/auth/login', { email: EMAIL, password: NEW })).status, 200);
});

test('xóa tài khoản: sai mật khẩu -> 401; thành công -> mọi thiết bị đăng xuất, không đăng nhập lại được, dữ liệu cá nhân bị xóa', async () => {
  const { phone, laptop, userId } = await twoDevices();
  await phone.req('POST', '/api/feedback', { message: 'Góp ý trước khi xóa' });
  await browser(env.base).req('POST', '/api/auth/login', { email: EMAIL, password: 'sai-mat-khau-roi' });   // login_events có email
  assert.equal((await phone.req('DELETE', '/api/users/me', { password: 'sai-mat-khau-roi' })).status, 401);
  assert.equal((await phone.req('DELETE', '/api/users/me', { password: PASSWORD })).status, 204);
  assert.equal(phone.cookie, null);
  assert.equal((await laptop.req('GET', '/api/auth/me')).status, 401);
  assert.equal((await browser(env.base).req('POST', '/api/auth/login', { email: EMAIL, password: PASSWORD })).status, 401);
  const count = async (sql, p) => (await query(sql, p)).rows[0].n;
  assert.equal(await count('SELECT count(*)::int AS n FROM users WHERE id = $1', [userId]), 0);
  // còn đúng 1 dòng: lần đăng nhập SAU khi xóa (email không tồn tại nữa), không còn dòng nào từ trước
  assert.equal(await count("SELECT count(*)::int AS n FROM login_events WHERE created_at < (SELECT max(created_at) FROM login_events)", []), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM outbox', []), 0);
  const { rows: [fb] } = await query('SELECT user_id, message FROM feedback');
  assert.equal(fb.user_id, null);                                          // góp ý giữ lại, ẩn danh
  assert.equal(await redis.exists(`user:sessions:${userId}`), 0);
});

test('DELETE /auth/sessions/:id với chính thiết bị này -> đăng xuất, cookie bị xóa', async () => {
  const { phone } = await twoDevices();
  const { data } = await phone.req('GET', '/api/auth/sessions');
  const me = data.sessions.find((s) => s.current);
  assert.equal((await phone.req('DELETE', `/api/auth/sessions/${me.id}`)).status, 204);
  assert.equal(phone.cookie, null);
  assert.equal((await phone.req('GET', '/api/auth/me')).status, 401);
});

test('đăng nhập đồng thời đăng xuất mọi nơi: mọi sid còn sống đều được theo dõi và thu hồi được', async () => {
  const {phone, laptop, userId} = await twoDevices();
  const key = `user:sessions:${userId}`;
  const seen = [phone.sid, laptop.sid];
  for (const exceptSid of [phone.sid, null]) {
    for (let i = 0; i < 5; i++) {
      const device = browser(env.base);
      const loggingIn = device.req('POST', '/api/auth/login', {email: EMAIL, password: PASSWORD});
      // Ép lần đăng nhập chen giữa snapshot SMEMBERS và DEL của cách làm cũ.
      // Với Lua, login nằm trước hoặc sau toàn bộ thao tác nguyên tử.
      const racingRedis = new Proxy(redis, {get(target, prop) {
        if (prop === 'sMembers') return async (...args) => {
          const snapshot = await target.sMembers(...args);
          await loggingIn;
          return snapshot;
        };
        const value = Reflect.get(target, prop);
        return typeof value === 'function' ? value.bind(target) : value;
      }});
      const [result] = await Promise.all([loggingIn, endAllSessions(racingRedis, userId, exceptSid)]);
      assert.equal(result.status, 200);
      seen.push(device.sid);
      const members = await redis.sMembers(key);
      for (const sid of seen) {
        if (await redis.exists(`sess:${sid}`)) assert.ok(members.includes(sid), 'phiên còn sống không được mất khỏi danh sách');
      }
      if (exceptSid) assert.equal(await redis.exists(`sess:${exceptSid}`), 1);
    }
  }
  await endAllSessions(redis, userId);
  for (const sid of seen) assert.equal(await redis.exists(`sess:${sid}`), 0);
  assert.equal(await redis.exists(key), 0);
});
