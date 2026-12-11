// Báo cáo vi phạm dùng chung + hàng chờ kiểm duyệt của admin.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, signedIn, makeAdmin, query, vnDate } from '../helpers.js';
import { resolve } from '../../src/modules/reports/service.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(() => reset());

test('kiểm duyệt ghi UUID admin vào CSDL và log, không có danh tính token dùng chung', async () => {
  const { id } = await wishOf('owner-audit@b1.vn');
  const reporter = await signedIn(env.base, 'report-audit@b1.vn');
  await reporter.req('POST', '/api/reports', {targetType:'luck_wish',targetId:id,reason:'spam'});
  const b = await signedIn(env.base, 'admin-audit@b1.vn');
  await makeAdmin('admin-audit@b1.vn');
  const admin = (await b.req('GET', '/api/auth/me')).data.user;
  const logs = [];
  await resolve(admin, {targetType:'luck_wish',targetId:id,action:'hide'}, {info: fields => logs.push(fields)});
  assert.equal(logs[0].adminId, admin.id);
  assert.match(logs[0].adminId, /^[0-9a-f-]{36}$/);
  assert.equal((await query('SELECT resolved_by FROM reports WHERE target_id = $1', [id])).rows[0].resolved_by, admin.id);
});

async function wishOf(email, message = 'Xin vía môn mạng máy tính') {
  const u = await signedIn(env.base, email);
  const { data } = await u.req('POST', '/api/luck/wishes', { courseCode: 'IT3080', message });
  return { u, id: data.wish.id };
}
const wishesShown = async () => (await browser(env.base).req('GET', '/api/luck/courses/IT3080')).data.wishes.length;

test('báo cáo: cần xác thực email; không báo cáo nội dung của mình; mỗi người một lần; id lạ 404', async () => {
  const { u: owner, id } = await wishOf('owner@b1.vn');
  const body = { targetType: 'luck_wish', targetId: id, reason: 'spam' };
  assert.equal((await browser(env.base).req('POST', '/api/reports', body)).status, 401);
  assert.equal((await (await signedIn(env.base, 'x@b1.vn', { verified: false })).req('POST', '/api/reports', body)).status, 403);
  assert.equal((await owner.req('POST', '/api/reports', body)).data.code, 'OWN_CONTENT');
  const r1 = await signedIn(env.base, 'r1@b1.vn');
  const first = await r1.req('POST', '/api/reports', { ...body, note: 'Quảng cáo trá hình' });
  assert.equal(first.status, 201);
  assert.equal(first.data.autoHidden, false);
  assert.equal((await r1.req('POST', '/api/reports', body)).data.code, 'ALREADY_REPORTED');
  assert.equal((await r1.req('POST', '/api/reports', { ...body, targetId: '00000000-0000-4000-8000-000000000000' })).status, 404);
  assert.equal((await r1.req('POST', '/api/reports', { ...body, targetType: 'users' })).status, 400);
});

test('3 người khác nhau báo cáo → tự ẩn (số đếm giữ nguyên); admin dismiss → hiện lại', async () => {
  const { id } = await wishOf('owner@b1.vn');
  const body = { targetType: 'luck_wish', targetId: id, reason: 'xuc_pham' };
  let last;
  for (const e of ['r1@b1.vn', 'r2@b1.vn', 'r3@b1.vn']) last = await (await signedIn(env.base, e)).req('POST', '/api/reports', body);
  assert.equal(last.data.autoHidden, true);
  assert.equal(await wishesShown(), 0);
  assert.equal((await query("SELECT wish_count FROM courses WHERE code = 'IT3080'")).rows[0].wish_count, 1);

  const admin = await signedIn(env.base, 'admin@b1.vn');
  await makeAdmin('admin@b1.vn');
  const q = await admin.req('GET', '/api/reports');
  assert.equal(q.status, 200);
  assert.equal(q.data.items.length, 1);
  assert.equal(q.data.items[0].reports, 3);
  assert.equal(q.data.items[0].content.status, 'hidden');
  assert.equal(q.data.items[0].content.text, 'Xin vía môn mạng máy tính');
  const res = await admin.req('POST', '/api/reports/resolve', { targetType: 'luck_wish', targetId: id, action: 'dismiss' });
  assert.equal(res.data.closedReports, 3);
  assert.equal(await wishesShown(), 1);
  assert.equal((await admin.req('GET', '/api/reports')).data.items.length, 0);
  assert.equal((await admin.req('GET', '/api/reports?status=dismissed')).data.items[0].reports, 3);
});

test('admin: hide / restore / delete; user thường 403', async () => {
  const { id } = await wishOf('owner@b1.vn');
  const r1 = await signedIn(env.base, 'r1@b1.vn');
  await r1.req('POST', '/api/reports', { targetType: 'luck_wish', targetId: id, reason: 'spam' });
  assert.equal((await r1.req('GET', '/api/reports')).status, 403);
  assert.equal((await r1.req('POST', '/api/reports/resolve', { targetType: 'luck_wish', targetId: id, action: 'hide' })).status, 403);

  const admin = await signedIn(env.base, 'admin@b1.vn');
  await makeAdmin('admin@b1.vn');
  await admin.req('POST', '/api/reports/resolve', { targetType: 'luck_wish', targetId: id, action: 'hide' });
  assert.equal(await wishesShown(), 0);
  await admin.req('POST', '/api/reports/resolve', { targetType: 'luck_wish', targetId: id, action: 'restore' });
  assert.equal(await wishesShown(), 1);
  await admin.req('POST', '/api/reports/resolve', { targetType: 'luck_wish', targetId: id, action: 'delete' });
  assert.equal(await wishesShown(), 0);
  assert.equal((await query("SELECT wish_count FROM courses WHERE code = 'IT3080'")).rows[0].wish_count, 0);
  assert.equal((await admin.req('POST', '/api/reports/resolve', { targetType: 'luck_wish', targetId: id, action: 'hide' })).status, 404);
});

test('admin xóa lời chúc rác → trừ luôn số vía nó đã cộng; báo cáo tin đồ thất lạc dùng chung luồng', async () => {
  const { u: a, id: wishId } = await wishOf('a@b1.vn');
  const spammer = await signedIn(env.base, 'spam@b1.vn');
  const { data } = await spammer.req('POST', '/api/luck/gifts', { courseCode: 'IT3080', wishId, message: 'Mua đề thi giá rẻ inbox' });
  const admin = await signedIn(env.base, 'admin@b1.vn');
  await makeAdmin('admin@b1.vn');
  await admin.req('POST', '/api/reports/resolve', { targetType: 'luck_gift', targetId: data.gift.id, action: 'delete' });
  assert.equal((await query("SELECT luck_count FROM courses WHERE code = 'IT3080'")).rows[0].luck_count, 0);
  assert.equal((await query('SELECT luck_received FROM luck_wishes WHERE id = $1', [wishId])).rows[0].luck_received, 0);

  const item = await a.req('POST', '/api/lost-items', {
    buildingId: 'b1', kind: 'found', category: 'khac', title: 'Nhặt được ô màu xanh', position: [0, 0, 0], happenedOn: vnDate(0),
  });
  const rep = await spammer.req('POST', '/api/reports', { targetType: 'lost_item', targetId: item.data.item.id, reason: 'lua_dao' });
  assert.equal(rep.status, 201);
  const q = await admin.req('GET', '/api/reports');
  assert.equal(q.data.items[0].targetType, 'lost_item');
  assert.match(q.data.items[0].content.text, /Nhặt được ô/);
});
