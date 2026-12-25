import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RealtimeClient } from '../src/core/RealtimeClient.js';

class Socket {
  static instances = [];
  constructor(url) { this.url = url; this.sent = []; Socket.instances.push(this); }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  open() { this.onopen(); }
  message(data) { this.onmessage({ data: JSON.stringify(data) }); }
  close() { this.onclose?.(); }
}
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function setup(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  Socket.instances = [];
  const events = [];
  let tickets = 0;
  const api = {
    getRealtimeTicket: async () => ({ ok: true, data: { ticket: `ticket-${++tickets}` } }),
    getStudyLive: async () => ({ ok: true, data: { counts: { lobby: 2 }, total: 2, at: 'now' } }),
  };
  const client = new RealtimeClient({ api, url: 'ws://localhost:3000/ws', WebSocketClass: Socket,
    bus: { emit: (type, data) => events.push({ type, data }) }, ...options });
  t.after(() => client.dispose());
  return { client, api, events, tickets: () => tickets };
}

test('vé gửi trong message, chờ ready rồi subscribe; phân phối đúng kênh và unsubscribe', async (t) => {
  const { client } = setup(t);
  const received = [];
  const off = client.subscribe('study:b1', (events) => received.push(events));
  await settle();
  const ws = Socket.instances[0];
  assert.equal(ws.url, 'ws://localhost:3000/ws');
  ws.open();
  assert.deepEqual(ws.sent, [{ type: 'auth', ticket: 'ticket-1' }]);
  ws.message({ type: 'ready' });
  assert.deepEqual(ws.sent[1], { type: 'subscribe', channel: 'study:b1' });
  ws.message({ type: 'event', channel: 'luck:IT3100', events: [{ type: 'gift' }] });
  const counts = { type: 'counts', counts: { lobby: 3 }, total: 3 };
  ws.message({ type: 'event', channel: 'study:b1', events: [counts] });
  assert.deepEqual(received.at(-1), [counts]);
  off();
  assert.deepEqual(ws.sent.at(-1), { type: 'unsubscribe', channel: 'study:b1' });
});

test('server restart: polling Study, vé mới sau 1 giây, khôi phục kênh; bỏ timer khi dispose', async (t) => {
  const { client, tickets, api } = setup(t);
  const poll = t.mock.method(api, 'getStudyLive');
  client.subscribe('study:b1', () => {});
  await settle();
  Socket.instances[0].open();
  Socket.instances[0].message({ type: 'ready' });
  Socket.instances[0].close();
  await settle();
  assert.ok(poll.mock.callCount() > 0);
  t.mock.timers.tick(1000);
  await settle();
  assert.equal(tickets(), 2);
  Socket.instances[1].open();
  assert.equal(Socket.instances[1].sent[0].ticket, 'ticket-2');
  Socket.instances[1].message({ type: 'ready' });
  assert.deepEqual(Socket.instances[1].sent[1], { type: 'subscribe', channel: 'study:b1' });
  client.dispose();
  t.mock.timers.tick(120000);
  await settle();
  assert.equal(tickets(), 2);
});

test('mất mạng: retry 1, 2, 4 giây; thiếu cấu hình WebSocket chỉ polling mỗi 60 giây', async (t) => {
  const { client, api } = setup(t);
  let tries = 0;
  api.getRealtimeTicket = async () => { tries++; throw new Error('offline'); };
  client.subscribe('luck:IT3100', () => {});
  await settle();
  assert.equal(Socket.instances.length, 0);
  assert.equal(tries, 1);
  for (const [delay, expected] of [[1000, 2], [2000, 3], [4000, 4], [8000, 5], [16000, 6], [32000, 7], [60000, 8], [60000, 9]]) {
    t.mock.timers.tick(delay - 1);
    await settle();
    assert.equal(tries, expected - 1);
    t.mock.timers.tick(1);
    await settle();
    assert.equal(tries, expected);
  }
  client.dispose();
  const polling = new RealtimeClient({ api, url: '', WebSocketClass: Socket });
  t.after(() => polling.dispose());
  const read = t.mock.method(api, 'getStudyLive');
  polling.subscribe('study:b1', () => {});
  await settle();
  assert.equal(read.mock.callCount(), 1);
  t.mock.timers.tick(60000);
  await settle();
  assert.equal(read.mock.callCount(), 2);
  assert.equal(Socket.instances.length, 0);
});

test('không nhận ready thì đóng sau 10 giây; đổi danh tính dùng vé mới và giữ kênh', async (t) => {
  const { client, tickets } = setup(t);
  client.subscribe('luck:IT3100', () => {});
  await settle();
  Socket.instances[0].open();
  t.mock.timers.tick(10000);
  await settle();
  t.mock.timers.tick(1000);
  await settle();
  assert.equal(tickets(), 2);
  Socket.instances[1].open();
  Socket.instances[1].message({ type: 'ready' });
  client.reconnect();
  await settle();
  assert.equal(tickets(), 3);
  Socket.instances[2].open();
  Socket.instances[2].message({ type: 'ready' });
  assert.deepEqual(Socket.instances[2].sent, [{ type: 'auth', ticket: 'ticket-3' }, { type: 'subscribe', channel: 'luck:IT3100' }]);
});

test('nhiều listener dùng chung kênh; chặn kênh sai và kênh thứ 6', async (t) => {
  const { client } = setup(t);
  const a = client.subscribe('study:b1', () => {});
  client.subscribe('study:b1', () => {});
  for (const ch of ['luck:IT1', 'luck:IT2', 'luck:IT3', 'luck:IT4']) client.subscribe(ch, () => {});
  assert.throws(() => client.subscribe('study:b2', () => {}), /5/);
  assert.throws(() => client.subscribe('private:users', () => {}), /Kênh/);
  await settle();
  const ws = Socket.instances[0];
  ws.open(); ws.message({ type: 'ready' });
  a();
  assert.equal(ws.sent.filter((x) => x.type === 'unsubscribe').length, 0);
  assert.equal(ws.sent.filter((x) => x.type === 'subscribe').length, 5);
});

test('hủy đăng ký trong lúc lấy vé không tạo kết nối thừa', async (t) => {
  let resolve;
  const api = { getRealtimeTicket: () => new Promise((r) => { resolve = r; }) };
  const { client } = setup(t, { api });
  const off = client.subscribe('luck:IT3100', () => {});
  off();
  resolve({ ok: true, data: { ticket: 'old-ticket' } });
  await settle();
  assert.equal(Socket.instances.length, 0);
});

test('listener qua bus có thể dispose ngay trong lúc nhận event', async (t) => {
  const { client } = setup(t);
  client.bus = { emit: (name) => { if (name === 'realtime:event') client.dispose(); } };
  client.subscribe('luck:IT3100');
  await settle();
  const ws = Socket.instances[0];
  ws.open(); ws.message({ type: 'ready' });
  assert.doesNotThrow(() => ws.message({ type: 'event', channel: 'luck:IT3100', events: [{ type: 'gift' }] }));
});

test('HTTP polling lỗi không phát số 0 giả; khi phục hồi thì phát counts mới', async (t) => {
  const { client, api, events } = setup(t, { url: '' });
  api.getStudyLive = async () => ({ ok: false, status: 503 });
  client.subscribe('study:b1');
  await settle();
  assert.equal(events.filter((e) => e.type === 'realtime:event').length, 0);
  api.getStudyLive = async () => ({ ok: true, data: { counts: { lobby: 4 }, total: 4 } });
  t.mock.timers.tick(60000);
  await settle();
  assert.deepEqual(events.find((e) => e.type === 'realtime:event').data, {
    channel: 'study:b1', events: [{ type: 'counts', counts: { lobby: 4 }, total: 4 }], source: 'poll',
  });
});

test('kênh presence: publish chỉ gửi khi đã sẵn sàng và đang nghe kênh, bỏ tin khi mạng nghẽn', async (t) => {
  const { client } = setup(t);
  const off = client.subscribe('presence:b1', () => {});
  const move = { type: 'move', at: [0, 0, 0, 0], do: 'walk' };
  assert.equal(client.publish('presence:b1', move), false);
  await settle();
  const ws = Socket.instances[0];
  ws.open(); ws.message({ type: 'ready' });
  assert.equal(client.publish('presence:b1', move), true);
  assert.deepEqual(ws.sent.at(-1), { ...move, channel: 'presence:b1' });
  assert.equal(client.publish('presence:c1', move), false);
  ws.bufferedAmount = 100_000;
  assert.equal(client.publish('presence:b1', move), false);
  ws.bufferedAmount = 0;
  off();
  assert.equal(client.publish('presence:b1', move), false);
});
