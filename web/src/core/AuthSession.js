/** Trạng thái tài khoản chỉ giữ trong bộ nhớ; cookie HttpOnly do backend quản lý. */
export class AuthSession {
  constructor(api) {
    this.api = api;
    this.user = null;
    this.listeners = new Set();
    this.lastRefresh = 0;
    this.pending = null;
    this.version = 0;
  }

  onChange(fn) {
    this.listeners.add(fn);
    fn(this.user);
    return () => this.listeners.delete(fn);
  }

  setUser(user) {
    if (JSON.stringify(this.user) === JSON.stringify(user)) return;
    this.user = user;
    this.version++;
    for (const fn of this.listeners) fn(user);
  }

  refresh({ force = false } = {}) {
    if (this.pending) return this.pending;
    if (!force && Date.now() - this.lastRefresh < 30_000) return Promise.resolve(this.user);
    this.lastRefresh = Date.now();
    const version = this.version;
    this.pending = this.api.me().then((user) => {
      if (user !== undefined && this.version === version) this.setUser(user);
      return this.user;
    }).finally(() => { this.pending = null; });
    return this.pending;
  }

  async login(credentials) {
    const result = await this.api.login(credentials);
    if (result.ok) this.setUser(result.data.user);
    return result;
  }

  async register(details) {
    const result = await this.api.register(details);
    if (result.ok) this.setUser(result.data.user);
    return result;
  }

  async logout() {
    const result = await this.api.logout();
    if (result.ok) this.setUser(null);
    return result;
  }
}
