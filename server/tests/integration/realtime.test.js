// Websocket /ws: vé dùng một lần, kiểm tra Origin, kênh, sự kiện qua Redis pub/sub, tắt êm.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { setup, reset, browser, signedIn, redis, ORIGIN } from '../helpers.js';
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
async function ready() {
  const c = open();
  await c.opened;
  c.send({ type: 'auth', ticket: await ticket() });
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
