/**
 * Lớp DUY NHẤT trong frontend gọi backend. Feature không tự gọi fetch tới server.
 * Nếu backend không chạy (hoặc bản deploy chỉ có frontend), dữ liệu NỘI DUNG tự lấy từ JSON tĩnh trong public/data.
 * Tài khoản thì không có dự phòng tĩnh: backend tắt -> me() trả null, các hàm ghi trả { ok:false, offline:true }.
 * Cookie phiên (sid, HttpOnly) do trình duyệt tự gửi vì /api cùng tên miền (proxy Vite khi dev, vercel.json khi deploy).
 * Hợp đồng API: docs/API.md
 *
 * Chịu được backend chậm / đang "ngủ" (host gói miễn phí):
 *  - mọi request có timeout → không bao giờ treo màn hình tải;
 *  - lỗi mạng / 5xx / timeout → coi là offline trong RETRY_AFTER_MS rồi tự thử lại (không tắt vĩnh viễn);
 *  - warmUp() đánh thức backend ngay khi mở trang; backend dậy thì tự chuyển lại online.
 */
const GET_TIMEOUT_MS = 4500;       // đọc nội dung: quá thời gian này thì dùng dữ liệu tĩnh
const SEND_TIMEOUT_MS = 15000;     // đăng nhập / đăng ký: băm mật khẩu trên máy yếu có thể mất vài giây
const WARMUP_TIMEOUT_MS = 60000;   // host gói miễn phí có thể mất vài chục giây để khởi động
const RETRY_AFTER_MS = 30000;

export class ApiClient {
  constructor(config) {
    this.base = config.API_URL;
    this.staticBase = config.STATIC_DATA_URL;
    this.offlineUntil = 0;
  }

  /** false nếu backend vừa lỗi trong RETRY_AFTER_MS gần đây (feature dùng để ẩn nút đăng nhập, góp ý). */
  get online() { return Date.now() >= this.offlineUntil; }

  _markOffline() { this.offlineUntil = Date.now() + RETRY_AFTER_MS; }

  _fetch(path, options, timeoutMs) {
    return fetch(`${this.base}${path}`, { credentials: 'same-origin', ...options, signal: AbortSignal.timeout(timeoutMs) });
  }

  /** Gọi sớm khi mở trang, không cần chờ: đánh thức backend; dậy thì bật lại online. */
  warmUp() {
    this._fetch('/health', {}, WARMUP_TIMEOUT_MS)
      .then((res) => { if (res.ok) this.offlineUntil = 0; })
      .catch(() => {});
  }

  async _get(path, staticPath) {
    if (this.online) {
      try {
        const res = await this._fetch(path, {}, GET_TIMEOUT_MS);
        if (res.ok) return await res.json();
        if (res.status >= 500) this._markOffline();      // 404… là lỗi dữ liệu, không phải backend chết
        console.warn(`[api] ${path} -> HTTP ${res.status}, dùng dữ liệu tĩnh`);
      } catch (err) {
        console.warn(`[api] ${path} lỗi (${err.name === 'TimeoutError' ? 'quá thời gian' : err.message}) -> dùng dữ liệu tĩnh`);
        this._markOffline();
      }
    }
    const res = await fetch(`${this.staticBase}${staticPath}`);
    if (!res.ok) throw new Error(`Không tải được ${staticPath}`);
    return res.json();
  }

  getCampus() { return this._get('/campus', '/campus.json'); }
  getBuilding(id) { return this._get(`/buildings/${id}`, `/buildings/${id}.json`); }

  /** Gửi request ghi dữ liệu. Luôn trả { ok, status, data } – không ném lỗi, để UI tự hiện data.error. */
  async _send(method, path, body) {
    if (!this.online) return { ok: false, offline: true, status: 0, data: null };
    try {
      const res = await this._fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },   // backend chỉ nhận JSON (chống CSRF)
        body: body === undefined ? undefined : JSON.stringify(body),
      }, SEND_TIMEOUT_MS);
      if (res.status >= 500) this._markOffline();
      return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
    } catch {
      this._markOffline();
      return { ok: false, offline: true, status: 0, data: null };
    }
  }

  _post(path, body) { return this._send('POST', path, body); }

  sendFeedback({ name, message, poiId }) { return this._post('/feedback', { name, message, poiId }); }
  trackVisit() { return this._post('/stats/visit', {}).catch(() => {}); }

  // ---- Tài khoản (xem docs/API.md – phần /auth) ----
  register({ email, password, displayName }) { return this._post('/auth/register', { email, password, displayName }); }
  login({ email, password }) { return this._post('/auth/login', { email, password }); }
  logout() { return this._post('/auth/logout'); }
  verifyEmail(token) { return this._post('/auth/verify-email', { token }); }
  resendVerification() { return this._post('/auth/verify-email/resend'); }

  // Hạ tầng realtime (Mai); các API lost/luck/study còn lại do Ninh nối thêm.
  getRealtimeTicket() { return this._post('/realtime/ticket'); }
  getStudyLive(buildingId) { return this._send('GET', `/study/live?building=${encodeURIComponent(buildingId)}`); }

  /** User đang đăng nhập, hoặc null (chưa đăng nhập / backend tắt). */
  async me() {
    if (!this.online) return null;
    try {
      const res = await this._fetch('/auth/me', {}, GET_TIMEOUT_MS);
      if (res.status >= 500) this._markOffline();
      return res.ok ? (await res.json()).user : null;
    } catch {
      this._markOffline();
      return null;
    }
  }
}
