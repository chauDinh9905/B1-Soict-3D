// Websocket /ws – đẩy sự kiện thời gian thực xuống trình duyệt (docs/decisions/008).
//
//   Trình duyệt ──HTTP qua Vercel──> POST /api/realtime/ticket  → vé ngẫu nhiên, hạn 60 giây, dùng MỘT lần
//   Trình duyệt ──wss thẳng tới backend──> /ws  → gửi { type: 'auth', ticket } trong 5 giây đầu
//                                              → { type: 'subscribe', channel: 'study:b1' | 'luck:IT3100' | 'lost:b1' | 'presence:b1' }
//
// - Vì sao vé: rewrite của Vercel không chuyển tiếp websocket → trình duyệt nối thẳng tên miền backend, cookie `sid`
//   (thuộc tên miền Vercel) không đi theo. Vé lấy qua Vercel nên vẫn qua originSecret, rate limit. Vé không nằm trên
//   URL để không lọt vào log.
// - Kiểm tra Origin lúc bắt tay (websocket không bị CORS chặn) – thay vai trò originSecret, vốn chỉ áp cho HTTP.
// - Websocket CHỈ ĐẨY XUỐNG: mọi thao tác ghi vẫn đi HTTP (xác thực, rate limit, sameOrigin giữ nguyên).
//   Ngoại lệ duy nhất: chỗ đứng của người đang đi dạo (tin 'move' / 'leave' trên kênh presence, docs/decisions/009) –
//   không ghi xuống đâu cả, chỉ giữ trong bộ nhớ (infra/presence.js).
// - Nhiều bản sao: sự kiện đi qua Redis pub/sub (infra/events.js). Không cần sticky session.
// - Gộp sự kiện: mỗi kênh gửi tối đa một lần mỗi FLUSH_MS; kênh study gửi số người đã tính lại (tối đa 5 giây/lần).
import { WebSocketServer } from 'ws';
import proxyaddr from 'proxy-addr';
import { randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { hashToken } from '../shared/tokens.js';
import { isAllowedOrigin } from '../middleware/sameOrigin.js';
import { CHANNEL_PREFIX, isChannel, isPresenceChannel } from './events.js';
import { PresenceRooms, TICK_MS } from './presence.js';

export const WS_PATH = '/ws';
export const TICKET_TTL_S = 60;
const AUTH_TIMEOUT_MS = 5_000;
const PING_MS = 30_000;
const MAX_CHANNELS = 5;
const MAX_MESSAGE_BYTES = 1024;
const MAX_MESSAGES = 400, MESSAGE_WINDOW_MS = 10_000;   // mỗi kết nối; đi dạo gửi 5 tin / giây, chừa chỗ cho mạng dồn cục
const MAX_BACKLOG_BYTES = 64 * 1024;  // người nhận chậm: bỏ các nhịp vị trí, khi kịp thì gửi lại toàn bộ
const FLUSH_MS = 1_000;
const STUDY_MIN_INTERVAL_MS = 5_000;
const STUDY_REFRESH_MS = 60_000;      // phiên tự hết giờ không phát sự kiện → định kỳ tính lại cho kênh có người nghe

/** Giống cách Express hiểu 'trust proxy' (true / số bước proxy / danh sách địa chỉ) → req.ip của websocket khớp với HTTP. */
function compileTrust(v) {
  if (v === true) return () => true;
  if (typeof v === 'number') return (_addr, i) => i < v;
  if (typeof v === 'string') v = v.split(',').map((x) => x.trim()).filter(Boolean);
  return proxyaddr.compile(v || []);
}

const ticketKey = (t) => `rt:ticket:${hashToken(t)}`;

/** Cấp vé (route POST /api/realtime/ticket gọi). Lưu sha256 của vé, không lưu vé gốc. name: tên cho người khác thấy khi đi dạo. */
export async function issueTicket(redis, { userId = null, name = null } = {}) {
  const ticket = randomBytes(24).toString('base64url');
  await redis.set(ticketKey(ticket), JSON.stringify({ userId, name }), { EX: TICKET_TTL_S });
  return ticket;
}

/** Đổi vé ra danh tính rồi xóa ngay (dùng một lần). null nếu vé sai / hết hạn / đã dùng. */
async function redeemTicket(redis, ticket) {
  if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(ticket)) return null;
  const raw = await redis.getDel(ticketKey(ticket));
  return raw ? JSON.parse(raw) : null;
}

/**
 * Gắn websocket vào http server. refreshers: { study: (id) => Promise<data> } – kênh nào cần TÍNH LẠI dữ liệu
 * thay vì chuyển tiếp nguyên sự kiện (study: đếm lại số người trên Redis).
 * Trả { close(), stats() }.
 */
export function attachRealtime(server, { redis, log, refreshers = {} }) {
  const trust = compileTrust(config.TRUST_PROXY);
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });
  const perIp = new Map();                 // ip -> số kết nối (trong bản sao này)
  const listeners = new Map();             // channel -> Set<ws>
  const pending = new Map();               // channel -> mảng sự kiện chờ gửi
  const studyState = new Map();            // channel -> { lastAt, timer }
  const presence = new PresenceRooms();
  let closing = false;

  const reject = (socket, status, text) => {
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  };

  function onUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== WS_PATH) return;                         // để handler khác (nếu có) xử lý
    if (closing) return reject(socket, 503, 'Service Unavailable');
    if (!isAllowedOrigin(req.headers.origin)) return reject(socket, 403, 'Forbidden');
    if (wss.clients.size >= config.WS_MAX_CONNECTIONS) return reject(socket, 503, 'Service Unavailable');
    const ip = proxyaddr(req, trust);
    if ((perIp.get(ip) ?? 0) >= config.WS_MAX_PER_IP) return reject(socket, 429, 'Too Many Requests');
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, ip));
  }

  function send(ws, msg) {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  function unsubscribe(ws, channel) {
    ws.channels.delete(channel);
    const set = listeners.get(channel);
    set?.delete(ws);
    if (set && !set.size) listeners.delete(channel);        // tên kênh do trình duyệt đặt: không để dồn lại
    if (isPresenceChannel(channel)) presence.leave(channel, ws.id);
  }

  /** Quá nhiều tin trong một khoảng ngắn: không phải trình duyệt bình thường. */
  function flooding(ws) {
    const now = Date.now();
    if (now - ws.windowAt > MESSAGE_WINDOW_MS) { ws.windowAt = now; ws.messages = 0; }
    return ++ws.messages > MAX_MESSAGES;
  }

  function onConnection(ws, ip) {
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1);
    ws.id = randomBytes(6).toString('base64url');           // mã trên kênh presence: đổi mỗi lần nối, không suy ra được tài khoản
    ws.channels = new Set();
    ws.identity = null;
    ws.windowAt = ws.messages = 0;
    ws.alive = true;
    const authTimer = setTimeout(() => { if (!ws.identity) ws.close(4001, 'auth timeout'); }, AUTH_TIMEOUT_MS);
    ws.on('pong', () => { ws.alive = true; });
    ws.on('close', () => {
      clearTimeout(authTimer);
      for (const ch of [...ws.channels]) unsubscribe(ws, ch);
      const n = (perIp.get(ip) ?? 1) - 1;
      if (n > 0) perIp.set(ip, n); else perIp.delete(ip);
    });
    ws.on('error', () => {});
    ws.on('message', async (raw, isBinary) => {
      if (flooding(ws)) return ws.close(4429, 'too many messages');
      let msg;
      try { msg = isBinary ? null : JSON.parse(raw.toString('utf8')); } catch { msg = null; }
      if (!msg || typeof msg.type !== 'string') return ws.close(4400, 'bad message');
      if (!ws.identity) {
        if (msg.type !== 'auth') return ws.close(4001, 'auth required');
        const who = await redeemTicket(redis, msg.ticket).catch(() => null);
        if (!who) return ws.close(4003, 'bad ticket');
        ws.identity = who;
        clearTimeout(authTimer);
        return send(ws, { type: 'ready' });
      }
      if (msg.type === 'subscribe') {
        if (!isChannel(msg.channel) && !isPresenceChannel(msg.channel)) return send(ws, { type: 'error', code: 'BAD_CHANNEL' });
        if (!ws.channels.has(msg.channel) && ws.channels.size >= MAX_CHANNELS) return send(ws, { type: 'error', code: 'TOO_MANY_CHANNELS' });
        ws.channels.add(msg.channel);
        if (!listeners.has(msg.channel)) listeners.set(msg.channel, new Set());
        listeners.get(msg.channel).add(ws);
        send(ws, { type: 'subscribed', channel: msg.channel });
        if (isPresenceChannel(msg.channel)) return sendPeople(ws, msg.channel);
        const snap = await snapshot(msg.channel).catch(() => null);      // trạng thái hiện tại để khỏi chờ sự kiện đầu
        if (snap) send(ws, { type: 'event', channel: msg.channel, events: [snap] });
        return;
      }
      if (msg.type === 'unsubscribe') return unsubscribe(ws, msg.channel);
      if (msg.type === 'move' || msg.type === 'leave') {
        if (!isPresenceChannel(msg.channel) || !ws.channels.has(msg.channel)) return send(ws, { type: 'error', code: 'NOT_SUBSCRIBED' });
        if (msg.type === 'leave') return presence.leave(msg.channel, ws.id);
        const code = presence.move(msg.channel, ws.id, msg.showName === false ? null : ws.identity.name ?? null, msg);
        if (code && ws.moveError !== code) send(ws, { type: 'error', code });   // báo một lần, không báo mỗi bước chân
        ws.moveError = code;
        return;
      }
      if (msg.type === 'ping') return send(ws, { type: 'pong' });
      return ws.close(4400, 'unknown type');
    });
  }

  const kindOf = (channel) => channel.slice(0, channel.indexOf(':'));
  const idOf = (channel) => channel.slice(channel.indexOf(':') + 1);

  async function snapshot(channel) {
    const refresh = refreshers[kindOf(channel)];
    return refresh ? { type: 'counts', ...(await refresh(idOf(channel))) } : null;
  }

  function broadcast(channel, events) {
    const set = listeners.get(channel);
    if (!set?.size) return;
    const text = JSON.stringify({ type: 'event', channel, events });
    for (const ws of set) if (ws.readyState === ws.OPEN) ws.send(text);
  }

  /** Gửi lại toàn bộ người đang có mặt (vừa nối vào, hoặc đã bỏ lỡ vài nhịp vì mạng chậm). */
  function sendPeople(ws, channel) {
    ws.behind = false;
    send(ws, { type: 'event', channel, events: [presence.snapshot(channel, ws.id)] });
  }

  const presenceTimer = setInterval(() => {
    for (const [channel, event] of presence.flush()) {
      const text = JSON.stringify({ type: 'event', channel, events: [event] });
      for (const ws of listeners.get(channel) ?? []) {
        if (ws.bufferedAmount > MAX_BACKLOG_BYTES) ws.behind = true;
        else if (!ws.behind && ws.readyState === ws.OPEN) ws.send(text);
      }
    }
    for (const ws of wss.clients) {
      if (!ws.behind || ws.bufferedAmount > MAX_BACKLOG_BYTES) continue;
      for (const channel of ws.channels) if (isPresenceChannel(channel)) sendPeople(ws, channel);
    }
  }, TICK_MS);
  presenceTimer.unref();

  // Kênh cần tính lại (study): gộp – tối đa một lần mỗi STUDY_MIN_INTERVAL_MS.
  function scheduleRefresh(channel) {
    const st = studyState.get(channel) ?? { lastAt: 0, timer: null };
    studyState.set(channel, st);
    if (st.timer) return;
    const wait = Math.max(0, st.lastAt + STUDY_MIN_INTERVAL_MS - Date.now());
    st.timer = setTimeout(async () => {
      st.timer = null;
      st.lastAt = Date.now();
      if (!listeners.get(channel)?.size) return;
      const snap = await snapshot(channel).catch((err) => { log.warn({ err: err.message, channel }, '[realtime] tính lại lỗi'); return null; });
      if (snap) broadcast(channel, [snap]);
    }, wait);
    st.timer.unref?.();
  }

  // Kênh chuyển tiếp (luck, lost): gộp sự kiện trong FLUSH_MS rồi gửi một lần.
  const flushTimer = setInterval(() => {
    for (const [channel, events] of pending) broadcast(channel, events.splice(0, 50));
    pending.clear();
  }, FLUSH_MS);
  flushTimer.unref();

  const refreshTimer = setInterval(() => {
    for (const [channel, set] of listeners) if (set.size && refreshers[kindOf(channel)]) scheduleRefresh(channel);
  }, STUDY_REFRESH_MS);
  refreshTimer.unref();

  const pingTimer = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, PING_MS);
  pingTimer.unref();

  // Kết nối Redis RIÊNG cho subscribe (client đang subscribe không chạy được lệnh khác).
  const sub = redis.duplicate();
  sub.on('error', (err) => log.error({ err: err.message }, '[realtime] lỗi kết nối Redis subscribe'));
  const ready = sub.connect().then(() => sub.pSubscribe(`${CHANNEL_PREFIX}*`, (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!isChannel(msg.channel) || !listeners.get(msg.channel)?.size) return;
    if (refreshers[kindOf(msg.channel)]) return scheduleRefresh(msg.channel);
    const list = pending.get(msg.channel) ?? [];
    list.push(msg.data);
    pending.set(msg.channel, list);
  }));

  server.on('upgrade', onUpgrade);

  return {
    ready,
    stats: () => ({ connections: wss.clients.size, channels: [...listeners].filter(([, s]) => s.size).length }),
    /** Tắt êm: mã 1001 (going away) → trình duyệt tự nối sang bản sao khác. */
    async close() {
      closing = true;
      server.off('upgrade', onUpgrade);
      clearInterval(flushTimer); clearInterval(refreshTimer); clearInterval(pingTimer); clearInterval(presenceTimer);
      for (const st of studyState.values()) clearTimeout(st.timer);
      for (const ws of wss.clients) ws.close(1001, 'server restarting');
      await new Promise((ok) => wss.close(ok));
      await sub.quit().catch(() => {});
    },
  };
}
