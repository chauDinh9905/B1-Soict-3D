export function reconnectDelay(attempt, code = 0, random = Math.random()) {
  if (code === 1001) return 1000 + random * 2000;
  return Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5)) * (0.7 + random * 0.6);
}

/** Chỉ quản lý kênh và kết nối; không biết dữ liệu của từng feature. */
export class RealtimeClient {
  constructor({ api, url, bus }) {
    this.api = api;
    this.url = url;
    this.bus = bus;
    this.channels = new Map();
    this.attempt = 0;
    this.status = 'disconnected';
    this.hiddenAt = document.hidden ? Date.now() : 0;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.hiddenAt = Date.now();
        this.hideTimer = setTimeout(() => { if (document.hidden) this.stopSocket(); }, 300_000);
      } else {
        clearTimeout(this.hideTimer);
        this.hiddenAt = 0;
        this.connect();
      }
    });
  }

  subscribe(channel, fn) {
    if (!this.url || !/^(study|luck):[A-Za-z0-9-]{1,32}$/.test(channel)) return () => {};
    if (!this.channels.has(channel)) this.channels.set(channel, new Set());
    const listeners = this.channels.get(channel);
    listeners.add(fn);
    if (listeners.size === 1) {
      if (this.ready) this.send({ type: 'subscribe', channel });
      else this.connect();
    }
    return () => {
      listeners.delete(fn);
      if (!listeners.size) {
        this.channels.delete(channel);
        if (this.ready) this.send({ type: 'unsubscribe', channel });
        if (!this.channels.size) this.stopSocket();
      }
    };
  }

  send(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  async connect() {
    if (!this.url || !this.channels.size || document.hidden || this.connecting || this.socket) return;
    clearTimeout(this.retryTimer);
    this.connecting = true;
    const result = await this.api.realtimeTicket();
    this.connecting = false;
    if (!result.ok || !this.channels.size || document.hidden) { this.retry(); return; }
    try {
      const socket = new WebSocket(new URL(result.data.path, this.url));
      this.socket = socket;
      socket.onopen = () => this.send({ type: 'auth', ticket: result.data.ticket });
      socket.onmessage = (event) => {
        let message;
        try { message = JSON.parse(event.data); } catch { return; }
        if (message.type === 'ready') {
          this.ready = true;
          this.attempt = 0;
          this.status = 'connected';
          this.bus.emit('rt:status', this.status);
          for (const channel of this.channels.keys()) this.send({ type: 'subscribe', channel });
        } else if (message.type === 'event' && Array.isArray(message.events)) {
          for (const fn of this.channels.get(message.channel) || []) fn(message.events);
        }
      };
      socket.onclose = (event) => {
        if (this.socket !== socket) return;
        this.socket = null;
        this.ready = false;
        this.status = 'disconnected';
        this.bus.emit('rt:status', this.status);
        this.retry(event.code);
      };
      socket.onerror = () => socket.close();
    } catch { this.retry(); }
  }

  retry(code = 0) {
    if (!this.channels.size || document.hidden) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), reconnectDelay(this.attempt++, code));
  }

  stopSocket() {
    clearTimeout(this.retryTimer);
    const socket = this.socket;
    this.socket = null;
    this.ready = false;
    if (socket) socket.close(1000);
    if (this.status !== 'disconnected') {
      this.status = 'disconnected';
      this.bus.emit('rt:status', this.status);
    }
  }
}
