// Tính năng 26 – Study with me: góc học, đếm người đang học (Redis), ghi số phút (Postgres).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, signedIn, query, redis } from '../helpers.js';
import { cleanup } from '../../src/modules/maintenance/cleanup.js';
import { clearCache } from '../../src/modules/study/live.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(async () => { await reset(); clearCache(); });

const V1 = 'khach-thu-nhat-0001';
const V2 = 'khach-thu-hai-00002';
const live = async () => (await browser(env.base).req('GET', '/api/study/live?building=b1')).data;

test('góc học công khai, có cache public, không Set-Cookie', async () => {
  const r = await browser(env.base).req('GET', '/api/study/spots?building=b1');
  assert.equal(r.status, 200);
  assert.deepEqual(r.setCookie, []);
  assert.deepEqual(r.data.items.map((s) => s.id), ['b1-sanh', 'b1-hanh-lang-t2', 'b1-giang-duong', 'b1-bac-them']);
  assert.equal(r.data.items[0].view, 'Cam_SanhEntry');
  assert.match((await fetch(`${env.base}/api/study/live?building=b1`)).headers.get('cache-control'), /public/);
});

test('khách: cần visitorId; đếm theo góc; đổi góc thì không bị đếm hai lần; dừng thì giảm', async () => {
  const g = browser(env.base);
  assert.equal((await g.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25 })).status, 400);
  assert.equal((await g.req('POST', '/api/study/sessions', { spotId: 'khong-co', plannedMinutes: 25, visitorId: V1 })).status, 404);
  assert.equal((await g.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 120, visitorId: V1 })).status, 400);
  const s = await g.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25, visitorId: V1 });
  assert.equal(s.status, 201);
  assert.equal(s.data.sessionId, null);
  assert.deepEqual(s.setCookie, []);                                          // khách không bị tạo session
  await g.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25, visitorId: V2 });
  assert.deepEqual((await live()).counts, { 'b1-sanh': 2 });
  await g.req('POST', '/api/study/sessions', { spotId: 'b1-giang-duong', plannedMinutes: 50, visitorId: V1 });
  const l = await live();
  assert.deepEqual(l.counts, { 'b1-sanh': 1, 'b1-giang-duong': 1 });
  assert.equal(l.total, 2);
  await g.req('POST', '/api/study/sessions/stop', { buildingId: 'b1', visitorId: V1 });
  assert.deepEqual((await live()).counts, { 'b1-sanh': 1 });
});

test('Redis không giữ id thật; phiên quá giờ kết thúc không còn được đếm', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const { data } = await a.req('GET', '/api/auth/me');
  await a.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25 });
  const keys = await redis.keys('study:*');
  const dump = JSON.stringify(await Promise.all(keys.map(async (k) => (await redis.type(k)) === 'zset' ? redis.zRange(k, 0, -1) : redis.get(k))));
  assert.ok(!dump.includes(data.user.id) && !keys.join().includes(data.user.id));
  // đẩy giờ kết thúc về quá khứ
  const [zkey] = keys.filter((k) => k.endsWith(':live'));
  const [member] = await redis.zRange(zkey, 0, -1);
  await redis.zAdd(zkey, { score: Math.floor(Date.now() / 1000) - 1, value: member });
  clearCache();
  assert.deepEqual((await live()).counts, {});
});

test('đã đăng nhập: server tự tính số phút (không quá planned + 5), phiên mới chốt phiên cũ', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const s1 = await a.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25 });
  assert.ok(s1.data.sessionId);
  await query("UPDATE study_sessions SET started_at = now() - interval '20 minutes' WHERE id = $1", [s1.data.sessionId]);
  const stop = await a.req('POST', '/api/study/sessions/stop', { buildingId: 'b1', sessionId: s1.data.sessionId });
  assert.equal(stop.status, 200);
  assert.equal(stop.data.minutes, 20);

  const s2 = await a.req('POST', '/api/study/sessions', { spotId: 'b1-giang-duong', plannedMinutes: 25 });
  await query("UPDATE study_sessions SET started_at = now() - interval '3 hours' WHERE id = $1", [s2.data.sessionId]);
  await a.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 50 });       // bỏ quên phiên 2 → bị chốt
  const { rows } = await query('SELECT minutes FROM study_sessions WHERE id = $1', [s2.data.sessionId]);
  assert.equal(rows[0].minutes, 30);                                                            // 25 + 5, không phải 180

  const me = await a.req('GET', '/api/users/me/study');
  assert.equal(me.status, 200);
  // "hôm nay" theo giờ VN: chạy test ngay sau nửa đêm thì phiên lùi giờ rơi sang hôm qua → chỉ kiểm tra theo 7 ngày
  assert.equal(me.data.weekMinutes, 50);
  assert.ok(me.data.todayMinutes <= 50);
  assert.equal(me.data.active.spotId, 'b1-sanh');
  assert.deepEqual(me.data.bySpot.map((x) => [x.spotId, x.minutes]), [['b1-giang-duong', 30], ['b1-sanh', 20]]);
  assert.equal((await browser(env.base).req('GET', '/api/users/me/study')).status, 401);
});

test('trần 600 phút một ngày; phiên của người khác không chốt được', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn');
  const { rows: [u] } = await query("SELECT id FROM users WHERE email = 'a@b1.vn'");
  const s = await a.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 90 });
  await query("UPDATE study_sessions SET started_at = now() - interval '80 minutes' WHERE id = $1", [s.data.sessionId]);
  // 540 phút đã ghi CÙNG NGÀY (giờ VN) với lúc phiên này bắt đầu
  await query(`INSERT INTO study_sessions (user_id, spot_id, planned_minutes, started_at, ended_at, minutes)
               SELECT $1, 'b1-sanh', 90, (SELECT started_at FROM study_sessions WHERE id = $2), now(), 90
               FROM generate_series(1, 6)`, [u.id, s.data.sessionId]);
  await b.req('POST', '/api/study/sessions/stop', { buildingId: 'b1', sessionId: s.data.sessionId });   // người khác: không có tác dụng
  assert.equal((await query('SELECT ended_at FROM study_sessions WHERE id = $1', [s.data.sessionId])).rows[0].ended_at, null);
  const stop = await a.req('POST', '/api/study/sessions/stop', { buildingId: 'b1', sessionId: s.data.sessionId });
  assert.equal(stop.data.minutes, 60);                    // 80 phút thực nhưng chỉ còn 60 phút trước trần 600
  const { rows: [{ total }] } = await query('SELECT sum(minutes)::int AS total FROM study_sessions WHERE user_id = $1', [u.id]);
  assert.equal(total, 600);
});

test('dừng phiên kiểu sendBeacon (JSON + Origin) chạy được; thiếu Origin → 403', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  await a.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25 });
  const res = await fetch(`${env.base}/api/study/sessions/stop`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: a.cookie }, body: JSON.stringify({ buildingId: 'b1' }),
  });
  assert.equal(res.status, 403);
  assert.equal((await a.req('POST', '/api/study/sessions/stop', { buildingId: 'b1' })).status, 200);
  assert.deepEqual((await live()).counts, {});
});

test('dọn dữ liệu: chốt phiên bỏ quên bằng planned_minutes; xóa tài khoản xóa phiên học', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const s = await a.req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25 });
  await query("UPDATE study_sessions SET started_at = now() - interval '2 hours' WHERE id = $1", [s.data.sessionId]);
  const r = await cleanup();
  assert.equal(r.studyClosed, 1);
  assert.equal((await query('SELECT minutes FROM study_sessions WHERE id = $1', [s.data.sessionId])).rows[0].minutes, 25);
  assert.equal((await a.req('DELETE', '/api/users/me', { password: 'mat-khau-du-dai-123' })).status, 204);
  assert.equal((await query('SELECT count(*)::int AS n FROM study_sessions')).rows[0].n, 0);
});
