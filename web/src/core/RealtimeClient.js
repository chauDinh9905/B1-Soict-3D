const MAX_BACKLOG = 4096;      // byte: mạng không kịp gửi thì thôi, lần sau gửi vị trí mới hơn

/**
 * WebSocket chỉ nhận dữ liệu, trừ chỗ đứng của người đang đi dạo (publish, kênh presence).
 * Vé và polling đều đi qua ApiClient (docs/API.md).
 */
export class RealtimeClient {
  constructor({ api, bus, url = '', WebSocketClass = globalThis.WebSocket }) {
    this.api = api;
    this.bus = bus;
    this.url = url;
    this.WebSocketClass = WebSocketClass;
    this.channels = new Map();
    this.epoch = 0;
    this.attempt = 0;
    this.state = 'idle';
  }

  get status() { return this.state === 'ready' ? 'connected' : 'disconnected'; }

  /** onEvents nhận mảng sự kiện của kênh. Hàm trả về hủy đăng ký; một kết nối dùng chung tối đa 5 kênh. */
  subscribe(channel, onEvents = () => {}) {
    if (this.disposed) throw new Error('RealtimeClient đã đóng');
    if (!/^(study|luck|lost|presence):[A-Za-z0-9-]{1,32}$/.test(channel)) throw new Error('Kênh realtime không hợp lệ');
    if (!this.channels.has(channel) && this.channels.size >= 5) throw new Error('Chỉ được đăng ký tối đa 5 kênh');
    const first = !this.channels.has(channel);
    const listeners = this.channels.get(channel) ?? new Set();
    const listener = (events) => onEvents(events);
    listeners.add(listener);
    this.channels.set(channel, listeners);
    if (first && this.state === 'ready') this._send({ type: 'subscribe', channel });
    else if (this.state !== 'ready') {
      this._startPolling();
      if (first) this._pollStudy(channel);
      this._connect();
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size || this.channels.get(channel) !== listeners) return;
      this.channels.delete(channel);
      if (this.state === 'ready') this._send({ type: 'unsubscribe', channel });
      if (!this.channels.size) { this._stop(); this._setState('idle'); }
    };
  }

  /** Gửi tin ngắn hạn ('move', 'leave') lên kênh đang nghe. false = chưa gửi được (mất kết nối, mạng nghẽn), bỏ luôn tin đó. */
  publish(channel, message) {
    if (this.state !== 'ready' || !this.channels.has(channel) || this.socket.bufferedAmount > MAX_BACKLOG) return false;
    this._send({ ...message, channel });
    return true;
  }

  _setState(state) {
    if (this.state === state) return;
    this.state = state;
    this.bus?.emit('realtime:status', { state });
    this.bus?.emit('rt:status', this.status);
  }

  _send(message) { this.socket?.send(JSON.stringify(message)); }

  async _connect() {
    if (this.disposed || !this.channels.size || this.connecting || this.socket || this.retryTimer) return;
    if (!this.url || !this.WebSocketClass) { this._setState('polling'); return; }
    const epoch = this.epoch;
    this.connecting = true;
    this._setState('connecting');
    try {
      const result = await this.api.getRealtimeTicket();
      if (epoch !== this.epoch) return;
      if (!result.ok || !result.data?.ticket) throw new Error('Không lấy được vé');
      const url = new URL(this.url, globalThis.location?.href);
      if (url.protocol === 'http:') url.protocol = 'ws:';
      if (url.protocol === 'https:') url.protocol = 'wss:';
      if (!['ws:', 'wss:'].includes(url.protocol)) throw new Error('URL WebSocket không hợp lệ');
      const socket = new this.WebSocketClass(url.href);
      this.socket = socket;
      this.connecting = false;
      this.authTimer = setTimeout(() => socket.close(), 10000);
      socket.onopen = () => this._send({ type: 'auth', ticket: result.data.ticket });
      socket.onmessage = ({ data }) => this._message(data);
      socket.onerror = () => socket.close();
      socket.onclose = () => {
        if (this.socket !== socket) return;
        clearTimeout(this.authTimer);
        this.socket = null;
        this._setState('polling');
        this._startPolling();
        for (const channel of this.channels.keys()) this._pollStudy(channel);
        this._retry();
      };
    } catch {
      if (epoch !== this.epoch) return;
      this.connecting = false;
      this._setState('polling');
      this._retry();
    }
  }

  _message(raw) {
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (message?.type === 'ready') {
      clearTimeout(this.authTimer);
      clearInterval(this.pollTimer);
      this.pollTimer = null;
      this.attempt = 0;
      this._setState('ready');
      for (const channel of this.channels.keys()) this._send({ type: 'subscribe', channel });
    } else if (this.state === 'ready' && message?.type === 'event' && Array.isArray(message.events)) {
      this._deliver(message.channel, message.events, 'ws');
    } else if (message?.type === 'error') {
      this.bus?.emit('realtime:error', { code: message.code });
    }
  }

  _deliver(channel, events, source) {
    const listeners = this.channels.get(channel);
    if (!listeners) return;
    this.bus?.emit('realtime:event', { channel, events, source });
    if (this.channels.get(channel) !== listeners) return;
    for (const listener of listeners) listener(events);
  }

  _retry() {
    if (!this.channels.size || this.disposed || this.retryTimer) return;
    const delay = Math.min(60000, 1000 * 2 ** Math.min(this.attempt++, 6));
    this.retryTimer = setTimeout(() => { this.retryTimer = null; this._connect(); }, delay);
  }

  _startPolling() {
    if (this.pollTimer) return;
    this.pollTimer = setInterval(() => {
      for (const channel of this.channels.keys()) this._pollStudy(channel);
    }, 60000);
  }

  async _pollStudy(channel) {
    if (!channel.startsWith('study:') || !this.api.getStudyLive) return;
    const listeners = this.channels.get(channel);
    try {
      const result = await this.api.getStudyLive(channel.slice(6));
      if (this.channels.get(channel) !== listeners || this.state === 'ready') return;
      if (result.ok && result.data?.counts) this._deliver(channel, [{ ...result.data, type: 'counts' }], 'poll');
    } catch { /* Lỗi đọc không được thay số người bằng 0 giả. Chờ lần polling kế tiếp. */ }
  }

  /** Đổi danh tính sau đăng nhập/đăng xuất: lấy vé mới, giữ các kênh đang nghe. */
  reconnect() {
    this._stop();
    if (!this.channels.size || this.disposed) return;
    this._setState('polling');
    this._startPolling();
    this._connect();
  }

  _stop() {
    this.epoch++;
    this.connecting = false;
    clearTimeout(this.retryTimer);
    clearTimeout(this.authTimer);
    clearInterval(this.pollTimer);
    this.retryTimer = this.pollTimer = null;
    if (this.socket) {
      const socket = this.socket;
      this.socket = null;
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      socket.close();
    }
    this.attempt = 0;
  }

  dispose() {
    this.disposed = true;
    this.channels.clear();
    this._stop();
  }
}
