// Tính năng 8 – Đồ thất lạc B1: ghim tin, liên hệ qua email chuyển tiếp, hạn tin.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, signedIn, makeAdmin, query, fakeMailbox, vnDate } from '../helpers.js';
import { runOnce } from '../../src/infra/outbox.js';
import { lostfoundJobs } from '../../src/modules/lostfound/jobs.js';
import { cleanup } from '../../src/modules/maintenance/cleanup.js';

const log = { warn() {}, error() {}, info() {} };
let env;
let box;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(async () => { await reset(); box = fakeMailbox(); });
const work = async () => { while ((await runOnce(lostfoundJobs({ sendMail: box.sendMail }), log)) > 0); };

const ITEM = {
  buildingId: 'b1', interiorId: 'sanh', kind: 'lost', category: 'vi', title: 'Ví da màu nâu',
  description: 'Rơi gần bàn đá sảnh, bên trong có thẻ xe.', position: [3, 0.8, -4], happenedOn: vnDate(0),
};

test('đăng tin: 401 / 403 chưa xác thực / 201; GET công khai thấy tin, không lộ user_id, không Set-Cookie', async () => {
  assert.equal((await browser(env.base).req('POST', '/api/lost-items', ITEM)).status, 401);
  assert.equal((await (await signedIn(env.base, 'x@b1.vn', { verified: false })).req('POST', '/api/lost-items', ITEM)).status, 403);
  const a = await signedIn(env.base, 'a@b1.vn', { displayName: 'An' });
  const r = await a.req('POST', '/api/lost-items', ITEM);
  assert.equal(r.status, 201);
  assert.equal(r.data.item.title, 'Ví da màu nâu');
  assert.equal(r.data.item.status, 'open');

  const pub = await browser(env.base).req('GET', '/api/lost-items?building=b1');
  assert.equal(pub.status, 200);
  assert.deepEqual(pub.setCookie, []);
  assert.equal(pub.data.items.length, 1);
  const it = pub.data.items[0];
  assert.deepEqual(it.position, [3, 0.8, -4]);
  assert.equal(it.author, 'An');
  assert.ok(!('userId' in it) && !('status' in it));
  assert.ok(!JSON.stringify(pub.data).includes('a@b1.vn'));
  assert.equal((await browser(env.base).req('GET', '/api/lost-items?building=b1&kind=found')).data.items.length, 0);
  assert.equal((await browser(env.base).req('GET', '/api/lost-items')).status, 400);              // thiếu building
  assert.ok((await browser(env.base).req('GET', '/api/lost-items/categories')).data.items.length >= 5);
});

test('đầu vào sai: phòng không có, ghim ngoài tòa nhà, ngày tương lai, số điện thoại trong mô tả, danh mục lạ', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  for (const [patch, code] of [
    [{ interiorId: 'tang-99' }, 'VALIDATION'],
    [{ position: [500, 0, 0] }, 'VALIDATION'],
    [{ happenedOn: vnDate(2) }, 'VALIDATION'],
    [{ happenedOn: vnDate(-40) }, 'VALIDATION'],
    [{ description: 'Gọi mình 0912 345 678 nhé' }, 'VALIDATION'],
    [{ title: 'Mất ví, xem ở bit.ly/abc' }, 'VALIDATION'],
    [{ category: 'xe_may' }, 'VALIDATION'],
    [{ buildingId: 'zz9' }, 'NOT_FOUND'],
  ]) {
    const r = await a.req('POST', '/api/lost-items', { ...ITEM, ...patch });
    assert.equal(r.data.code, code, JSON.stringify(patch));
  }
});

test('mỗi người tối đa 3 tin đang mở; đóng bớt (resolve) thì đăng tiếp được', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const ids = [];
  for (let i = 0; i < 3; i += 1) ids.push((await a.req('POST', '/api/lost-items', { ...ITEM, title: `Tin số ${i}` })).data.item.id);
  const over = await a.req('POST', '/api/lost-items', ITEM);
  assert.equal(over.status, 409);
  assert.equal(over.data.code, 'LOST_LIMIT');
  const done = await a.req('PATCH', `/api/lost-items/${ids[0]}`, { resolve: true });
  assert.equal(done.data.item.status, 'resolved');
  assert.equal((await a.req('POST', '/api/lost-items', ITEM)).status, 201);
  assert.equal((await browser(env.base).req('GET', '/api/lost-items?building=b1')).data.items.length, 3);   // tin đã đóng không hiện
  assert.equal((await a.req('GET', '/api/users/me/lost-items')).data.items.length, 4);                       // của tôi: thấy hết
});

test('sửa / gia hạn / xóa: chỉ chủ tin; gia hạn một lần; admin xóa được', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn');
  const id = (await a.req('POST', '/api/lost-items', ITEM)).data.item.id;
  assert.equal((await b.req('PATCH', `/api/lost-items/${id}`, { title: 'Của tôi' })).status, 403);
  const before0 = (await query('SELECT expires_at FROM lost_items WHERE id = $1', [id])).rows[0].expires_at;
  const ext = await a.req('PATCH', `/api/lost-items/${id}`, { extend: true, title: 'Ví da nâu (đã gia hạn)' });
  assert.equal(ext.status, 200);
  assert.equal(ext.data.item.title, 'Ví da nâu (đã gia hạn)');
  assert.ok(new Date(ext.data.item.expiresAt) - before0 > 13 * 86_400_000);
  assert.equal((await a.req('PATCH', `/api/lost-items/${id}`, { extend: true })).data.code, 'ALREADY_EXTENDED');
  assert.equal((await a.req('PATCH', `/api/lost-items/${id}`, { position: [999, 0, 0] })).status, 400);
  assert.equal((await b.req('DELETE', `/api/lost-items/${id}`)).status, 403);
  await makeAdmin('b@b1.vn');
  assert.equal((await b.req('DELETE', `/api/lost-items/${id}`)).status, 204);
});

test('liên hệ: email tới người đăng; không tự liên hệ; mỗi tin một lần; Reply-To chỉ khi người liên hệ đồng ý', async () => {
  const a = await signedIn(env.base, 'a@b1.vn', { displayName: 'An' });
  const b = await signedIn(env.base, 'b@b1.vn', { displayName: 'Bình' });
  const c = await signedIn(env.base, 'c@b1.vn');
  const id = (await a.req('POST', '/api/lost-items', ITEM)).data.item.id;

  assert.equal((await a.req('POST', `/api/lost-items/${id}/contact`, { message: 'Tin của chính mình mà' })).data.code, 'OWN_CONTENT');
  assert.equal((await b.req('POST', `/api/lost-items/${id}/contact`, { message: 'ngắn' })).status, 400);
  const r = await b.req('POST', `/api/lost-items/${id}/contact`, { message: 'Mình nhặt được ví <b>nâu</b> ở sảnh, hẹn gặp chiều nay.', shareEmail: true });
  assert.equal(r.status, 202);
  assert.equal((await b.req('POST', `/api/lost-items/${id}/contact`, { message: 'Gửi lần hai cho chắc ăn' })).data.code, 'ALREADY_CONTACTED');
  await c.req('POST', `/api/lost-items/${id}/contact`, { message: 'Mình cũng thấy một cái ví tương tự' });
  await work();

  assert.equal(box.sent.length, 2);
  const [m1, m2] = box.sent;
  assert.equal(m1.to, 'a@b1.vn');
  assert.equal(m1.replyTo, 'b@b1.vn');
  assert.match(m1.text, /Bình/);
  assert.match(m1.text, /<b>nâu<\/b>/);                         // bản text giữ nguyên chữ
  assert.ok(!m1.html.includes('<b>nâu</b>'));                   // bản HTML đã escape
  assert.match(m1.html, /&lt;b&gt;nâu/);
  assert.equal(m2.replyTo, undefined);
  assert.ok(!m2.text.includes('c@b1.vn'));                      // không đồng ý → không lộ email
});

test('liên hệ tin đã đóng trước khi email được gửi → không gửi; tin hết hạn không hiện và bị dọn', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn');
  const id = (await a.req('POST', '/api/lost-items', ITEM)).data.item.id;
  await b.req('POST', `/api/lost-items/${id}/contact`, { message: 'Mình thấy cái ví đó ở phòng 301' });
  await a.req('PATCH', `/api/lost-items/${id}`, { resolve: true });
  await work();
  assert.equal(box.sent.length, 0);

  const id2 = (await a.req('POST', '/api/lost-items', { ...ITEM, title: 'Chìa khóa xe' })).data.item.id;
  await query("UPDATE lost_items SET expires_at = now() - interval '1 minute' WHERE id = $1", [id2]);
  assert.equal((await browser(env.base).req('GET', '/api/lost-items?building=b1')).data.items.length, 0);
  assert.equal((await b.req('POST', `/api/lost-items/${id2}/contact`, { message: 'Còn tìm chìa khóa không bạn?' })).status, 404);
  await query("UPDATE lost_items SET resolved_at = now() - interval '8 days' WHERE id = $1", [id]);
  const r = await cleanup();
  assert.equal(r.lostItems, 2);
});

test('xóa tài khoản người liên hệ trước khi gửi → email bị hủy; xóa chủ tin → tin mất', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn');
  const id = (await a.req('POST', '/api/lost-items', ITEM)).data.item.id;
  await b.req('POST', `/api/lost-items/${id}/contact`, { message: 'Mình nhặt được, nhắn lại nhé' });
  assert.equal((await b.req('DELETE', '/api/users/me', { password: 'mat-khau-du-dai-123' })).status, 204);
  await work();
  assert.equal(box.sent.length, 0);
  assert.equal((await a.req('DELETE', '/api/users/me', { password: 'mat-khau-du-dai-123' })).status, 204);
  assert.equal((await query('SELECT count(*)::int AS n FROM lost_items')).rows[0].n, 0);
});

test('seed --force KHÔNG xóa tin đồ thất lạc (tòa nhà được upsert, không DELETE)', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  await a.req('POST', '/api/lost-items', ITEM);
  const { seed } = await import('../../src/db/seed.js');
  await seed({ force: true });
  assert.equal((await browser(env.base).req('GET', '/api/lost-items?building=b1')).data.items.length, 1);
});

test('rate limit: tối đa 5 tin một ngày – chỉ đếm tin đăng ĐƯỢC, lượt lỗi dữ liệu không mất hạn mức', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  for (let i = 0; i < 6; i += 1) await a.req('POST', '/api/lost-items', { ...ITEM, category: 'sai' });   // 6 lượt lỗi
  for (let i = 0; i < 5; i += 1) {
    const r = await a.req('POST', '/api/lost-items', { ...ITEM, title: `Tin ${i}` });
    assert.equal(r.status, 201, `tin ${i}`);
    await a.req('PATCH', `/api/lost-items/${r.data.item.id}`, { resolve: true });                     // tránh chạm trần 3 tin mở
  }
  const r = await a.req('POST', '/api/lost-items', ITEM);
  assert.equal(r.status, 429);
  assert.equal(r.data.code, 'RATE_LIMITED');
});
