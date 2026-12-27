// Websocket /ws: vé dùng một lần, kiểm tra Origin, kênh, sự kiện qua Redis pub/sub, tắt êm.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { setup, reset, browser, signedIn, makeAdmin, redis, query, vnDate, ORIGIN } from '../helpers.js';
import { attachRealtime } from '../../src/infra/realtime.js';
import { readCounts, clearCache } from '../../src/modules/study/live.js';
import { logger } from '../../src/infra/logger.js';

let env;
let rt;
let wsBase;
before(async () => {
  env = await setup();
  rt = attachRealtime(env.server, { redis, log: logger, refreshers: { study: (id) => readCounts(redis, id, { fresh: true }) } });
  await rt.ready;
  wsBase = env.base.replace('http', 'ws');
});
after(async () => { await rt.close(); await env.teardown(); });
beforeEach(async () => { await reset(); clearCache(); });

/** Mở websocket; trả { ws, next(pred, ms) } – next chờ tin nhắn đầu tiên thỏa pred. */
function open({ origin = ORIGIN } = {}) {
  const ws = new WebSocket(`${wsBase}/ws`, { headers: { Origin: origin } });
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw.toString());
    const i = waiters.findIndex((w) => w.pred(msg));
    if (i >= 0) waiters.splice(i, 1)[0].ok(msg); else inbox.push(msg);
  });
  const closed = new Promise((ok) => ws.on('close', (code) => ok(code)));
  const failed = new Promise((ok) => ws.on('unexpected-response', (_req, res) => ok(res.statusCode)));
  ws.on('error', () => {});
  return {
    ws, closed, failed,
    opened: new Promise((ok) => ws.on('open', ok)),
    send: (m) => ws.send(JSON.stringify(m)),
    next(pred, ms = 3000) {
      const j = inbox.findIndex(pred);
      if (j >= 0) return Promise.resolve(inbox.splice(j, 1)[0]);
      return new Promise((ok, fail) => {
        const w = { pred, ok };
        waiters.push(w);
        setTimeout(() => fail(new Error('hết giờ chờ tin nhắn')), ms).unref();
      });
    },
  };
}
const ticket = async (b = browser(env.base)) => (await b.req('POST', '/api/realtime/ticket')).data.ticket;
async function ready(who) {
  const c = open();
  await c.opened;
  c.send({ type: 'auth', ticket: await ticket(who) });
  await c.next((m) => m.type === 'ready');
  return c;
}

test('Origin lạ → bắt tay bị từ chối 403', async () => {
  const c = open({ origin: 'https://evil.example' });
  assert.equal(await c.failed, 403);
});

test('vé: lấy qua HTTP (khách cũng được); sai vé → 4003; vé chỉ dùng MỘT lần', async () => {
  const r = await browser(env.base).req('POST', '/api/realtime/ticket');
  assert.equal(r.status, 200);
  assert.equal(r.data.path, '/ws');
  const bad = open();
  await bad.opened;
  bad.send({ type: 'auth', ticket: 'x'.repeat(32) });
  assert.equal(await bad.closed, 4003);

  const t = await ticket();
  const c1 = open();
  await c1.opened;
  c1.send({ type: 'auth', ticket: t });
  await c1.next((m) => m.type === 'ready');
  const c2 = open();
  await c2.opened;
  c2.send({ type: 'auth', ticket: t });
  assert.equal(await c2.closed, 4003);
  c1.ws.close();
});

test('chưa auth mà gửi lệnh khác → 4001; tin nhắn không phải JSON → 4400', async () => {
  const c = open();
  await c.opened;
  c.send({ type: 'subscribe', channel: 'study:b1' });
  assert.equal(await c.closed, 4001);
  const d = open();
  await d.opened;
  d.ws.send('khong phai json');
  assert.equal(await d.closed, 4400);
});

test('kênh sai → lỗi; tối đa 5 kênh', async () => {
  const c = await ready();
  c.send({ type: 'subscribe', channel: 'users:all' });
  assert.equal((await c.next((m) => m.type === 'error')).code, 'BAD_CHANNEL');
  for (const code of ['IT3100', 'IT3011', 'IT3020', 'IT3030', 'IT3070']) c.send({ type: 'subscribe', channel: `luck:${code}` });
  c.send({ type: 'subscribe', channel: 'luck:IT3080' });
  assert.equal((await c.next((m) => m.type === 'error')).code, 'TOO_MANY_CHANNELS');
  c.ws.close();
});

test('study:b1 – nhận ngay số người hiện tại, rồi nhận số mới khi có người bắt đầu học', async () => {
  const c = await ready();
  c.send({ type: 'subscribe', channel: 'study:b1' });
  const first = await c.next((m) => m.type === 'event' && m.channel === 'study:b1');
  assert.deepEqual(first.events[0].counts, {});
  await browser(env.base).req('POST', '/api/study/sessions', { spotId: 'b1-sanh', plannedMinutes: 25, visitorId: 'khach-websocket-0001' });
  const ev = await c.next((m) => m.type === 'event' && m.events[0].total === 1, 7000);
  assert.deepEqual(ev.events[0].counts, { 'b1-sanh': 1 });
  c.ws.close();
});

test('luck:<môn> – cho vía xong thì người đang xem môn đó nhận sự kiện (qua Redis pub/sub)', async () => {
  const c = await ready();
  c.send({ type: 'subscribe', channel: 'luck:IT3100' });
  await c.next((m) => m.type === 'subscribed');
  const giver = await signedIn(env.base, 'giver@b1.vn', { displayName: 'Hà' });
  await giver.req('POST', '/api/luck/gifts', { courseCode: 'IT3100', presetId: 1 });
  const ev = await c.next((m) => m.type === 'event' && m.channel === 'luck:IT3100');
  assert.equal(ev.events[0].type, 'gift');
  assert.equal(ev.events[0].gift.author, 'Hà');
  assert.equal(ev.events[0].luckCount, 1);
  assert.ok(!JSON.stringify(ev).includes('giver@b1.vn'));
  c.ws.close();
});

/** Nối websocket, vào một kênh; hear(type) chờ sự kiện kế tiếp loại đó. */
async function listener(channel) {
  const c = await ready();
  c.send({ type: 'subscribe', channel });
  await c.next((m) => m.type === 'subscribed');
  c.hear = async (type) => (await c.next((m) => m.type === 'event' && m.channel === channel && m.events.some((e) => e.type === type)))
    .events.find((e) => e.type === type);
  return c;
}
const adminOf = async () => { const b = await signedIn(env.base, 'admin@b1.vn'); await makeAdmin('admin@b1.vn'); return b; };
const resolveBy = (admin, targetType, targetId) => (action) => admin.req('POST', '/api/reports/resolve', { targetType, targetId, action });
const LOST = { buildingId: 'b1', kind: 'lost', category: 'vi', title: 'Ví da màu nâu', position: [0, 0, 0], happenedOn: vnDate(0) };

test('lost:<tòa nhà> – đăng, sửa, đóng, xóa tin: người đang xem nhận ngay, không lộ email / id', async () => {
  const c = await listener('lost:b1');
  const nam = await signedIn(env.base, 'nam@b1.vn', { displayName: 'Nam' });
  const { data: { item } } = await nam.req('POST', '/api/lost-items', LOST);
  const added = await c.hear('item');
  assert.equal(added.item.id, item.id);
  assert.equal(added.item.author, 'Nam');
  const listed = (await browser(env.base).req('GET', '/api/lost-items?building=b1')).data.items;
  assert.deepEqual([added.item], listed);                    // cùng hình dạng với GET /lost-items
  const { rows: [{ id: userId }] } = await query("SELECT id::text FROM users WHERE email = 'nam@b1.vn'");
  assert.ok(!JSON.stringify(added).includes('nam@b1.vn') && !JSON.stringify(added).includes(userId));

  await nam.req('PATCH', `/api/lost-items/${item.id}`, { title: 'Ví da màu đen' });
  assert.equal((await c.hear('item')).item.title, 'Ví da màu đen');
  await nam.req('PATCH', `/api/lost-items/${item.id}`, { resolve: true });
  assert.deepEqual(await c.hear('gone'), { type: 'gone', id: item.id });

  const second = (await nam.req('POST', '/api/lost-items', LOST)).data.item;
  await c.hear('item');
  await nam.req('DELETE', `/api/lost-items/${second.id}`);
  assert.equal((await c.hear('gone')).id, second.id);
  c.ws.close();
});

test('kiểm duyệt tin thất lạc: đủ 3 báo cáo → gỡ khỏi máy người xem; admin hiện lại → tin quay về', async () => {
  const c = await listener('lost:b1');
  const nam = await signedIn(env.base, 'nam@b1.vn');
  const { id } = (await nam.req('POST', '/api/lost-items', LOST)).data.item;
  await c.hear('item');
  for (const e of ['r1@b1.vn', 'r2@b1.vn', 'r3@b1.vn']) {
    await (await signedIn(env.base, e)).req('POST', '/api/reports', { targetType: 'lost_item', targetId: id, reason: 'spam' });
  }
  assert.equal((await c.hear('gone')).id, id);
  const act = resolveBy(await adminOf(), 'lost_item', id);
  await act('dismiss');
  assert.equal((await c.hear('item')).item.id, id);
  await act('delete');
  assert.equal((await c.hear('gone')).id, id);
  c.ws.close();
});

test('luck:<môn> – lượt xin mới, rút lại, bị ẩn, hiện lại đều tới người đang xem môn đó', async () => {
  const c = await listener('luck:IT3100');
  const u = await signedIn(env.base, 'xin@b1.vn', { displayName: 'Lan' });
  const made = await u.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', message: 'Mong qua môn' });
  assert.equal(made.data.wishCount, 1);
  const { id } = made.data.wish;
  const added = await c.hear('wish');
  assert.deepEqual([added.wish.id, added.wish.author, added.wishCount], [id, 'Lan', 1]);
  assert.ok(!JSON.stringify(added).includes('xin@b1.vn'));

  const act = resolveBy(await adminOf(), 'luck_wish', id);
  await act('hide');
  assert.deepEqual(await c.hear('unwish'), { type: 'unwish', id, wishCount: 1, removed: false });   // ẩn: số đếm giữ nguyên
  await act('restore');
  assert.equal((await c.hear('wish')).wish.message, 'Mong qua môn');
  await u.req('DELETE', `/api/luck/wishes/${id}`);
  assert.deepEqual(await c.hear('unwish'), { type: 'unwish', id, wishCount: 0, removed: true });
  c.ws.close();
});

test('luck:<môn> – admin xóa lời chúc rác: gỡ lời chúc và gửi số vía đã trừ', async () => {
  const owner = await signedIn(env.base, 'a@b1.vn');
  const wishId = (await owner.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1 })).data.wish.id;
  const spammer = await signedIn(env.base, 'spam@b1.vn');
  const giftId = (await spammer.req('POST', '/api/luck/gifts', { courseCode: 'IT3100', wishId, message: 'Mua đề thi giá rẻ' })).data.gift.id;
  const c = await listener('luck:IT3100');
  await resolveBy(await adminOf(), 'luck_gift', giftId)('delete');
  assert.deepEqual(await c.hear('ungift'), { type: 'ungift', id: giftId, wishId, luckCount: 0, luckReceived: 0 });
  c.ws.close();
});

// ---------- Nhìn thấy nhau khi đi dạo (docs/decisions/009) ----------
const PRESENCE = 'presence:b1';
const people = (pred = () => true) => (m) => m.type === 'event' && m.channel === PRESENCE && pred(m.events[0]);
/** Vào kênh presence; trả client kèm mã của chính nó. */
async function visitor(who) {
  const c = await ready(who);
  c.send({ type: 'subscribe', channel: PRESENCE });
  c.first = (await c.next(people((e) => e.full))).events[0];
  c.id = c.first.you;
  return c;
}
const move = (c, at, action = 'walk', extra = {}) => c.send({ type: 'move', channel: PRESENCE, at, do: action, ...extra });

test('presence: hai người thấy nhau vào, đi, vẫy tay, rời đi', async () => {
  const a = await visitor();
  assert.deepEqual([a.first.names, a.first.moves], [[], []]);
  assert.match(a.id, /^[\w-]{8}$/);
  move(a, [1, 0.75, -30, 0], 'idle');
  await a.next(people((e) => e.moves.length));

  const b = await visitor();                                  // vào sau vẫn thấy người đang đứng yên
  assert.notEqual(b.id, a.id);
  assert.deepEqual(b.first.moves, [[a.id, 1, 0.75, -30, 0, 'idle']]);

  move(b, [2.001, 0.75, -30, 1.5]);
  const seen = await a.next(people((e) => e.moves.some((m) => m[0] === b.id)));
  assert.deepEqual(seen.events[0].moves, [[b.id, 2, 0.75, -30, 1.5, 'walk']]);
  assert.deepEqual(seen.events[0].names, [[b.id, null]]);     // khách: không có tên

  move(b, [2, 0.75, -30, 1.5], 'wave');
  await a.next(people((e) => e.moves.some((m) => m[0] === b.id && m[5] === 'wave')));

  b.send({ type: 'leave', channel: PRESENCE });               // thôi đi dạo nhưng vẫn xem
  await a.next(people((e) => e.gone.includes(b.id)));
  move(b, [3, 0.75, -30, 0]);
  await a.next(people((e) => e.moves.some((m) => m[0] === b.id)));
  b.ws.close();                                               // đóng tab
  await a.next(people((e) => e.gone.includes(b.id)));
  a.ws.close();
});

test('presence: tên chỉ hiện với tài khoản đã xác thực email, tắt được, không lộ email / id', async () => {
  const a = await visitor();
  const verified = await visitor(await signedIn(env.base, 'thay-ten@b1.vn', { displayName: 'Hà' }));
  const nameOf = async (c) => (await a.next(people((e) => e.names.some(([id]) => id === c.id)))).events[0].names.find(([id]) => id === c.id)[1];
  move(verified, [0, 0, 0, 0]);
  assert.equal(await nameOf(verified), 'Hà');
  move(verified, [0, 0, 0, 0], 'walk', { showName: false });
  assert.equal(await nameOf(verified), null);
  move(verified, [0, 0, 0, 0], 'walk', { showName: true, name: 'Giả mạo' });
  assert.equal(await nameOf(verified), 'Hà');

  const unverified = await visitor(await signedIn(env.base, 'chua-xac-thuc@b1.vn', { verified: false, displayName: 'Lan' }));
  move(unverified, [5, 0, 0, 0]);
  assert.equal(await nameOf(unverified), null);
  const { rows } = await query('SELECT id::text FROM users');
  const all = JSON.stringify((await visitor()).first);
  assert.ok(!all.includes('@') && rows.every((r) => !all.includes(r.id)));
  for (const c of [a, verified, unverified]) c.ws.close();
});

test('presence: chưa vào kênh thì không gửi được; tọa độ sai bị từ chối, kết nối vẫn sống', async () => {
  const c = await ready();
  move(c, [0, 0, 0, 0]);
  assert.equal((await c.next((m) => m.type === 'error')).code, 'NOT_SUBSCRIBED');
  c.send({ type: 'subscribe', channel: PRESENCE });
  await c.next(people((e) => e.full));
  move(c, [0, 0, 'x', 0]);
  assert.equal((await c.next((m) => m.type === 'error')).code, 'BAD_MOVE');
  move(c, [0, 0, 0, 0]);
  await c.next(people((e) => e.moves.length === 1));
  c.ws.close();
});

test('gửi dồn dập → 4429', async () => {
  const c = await visitor();
  for (let i = 0; i < 450; i++) move(c, [i / 10, 0, 0, 0]);
  assert.equal(await c.closed, 4429);
});

test('tắt êm: client nhận mã đóng 1001; sau đó bắt tay mới bị từ chối', async () => {
  const local = attachRealtime(env.server, { redis, log: logger });
  await local.ready;
  await rt.close();                                    // tắt bản đang chạy, để bản local nhận kết nối
  rt = local;
  const c = await ready();
  await rt.close();
  assert.equal(await c.closed, 1001);
  rt = attachRealtime(env.server, { redis, log: logger });   // để after() đóng được
  await rt.ready;
});
