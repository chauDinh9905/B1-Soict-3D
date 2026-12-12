/**
 * Lớp DUY NHẤT trong frontend gọi backend. Feature không tự gọi fetch tới server.
 * Nếu backend không chạy (hoặc bản deploy chỉ có frontend), dữ liệu NỘI DUNG tự lấy từ JSON tĩnh trong public/data.
 * Tài khoản thì không có dự phòng tĩnh: backend tắt -> me() trả null, các hàm ghi trả { ok:false, offline:true }.
 * Nội dung người dùng tạo (đồ thất lạc, xin vía, góc học, báo cáo) cũng không có bản tĩnh (docs/decisions/007):
 * mọi hàm đó trả { ok, status, data, offline? } như hàm ghi, UI tự hiện data.error / thông báo mất kết nối.
 * Cookie phiên (sid, HttpOnly) do trình duyệt tự gửi vì /api cùng tên miền (proxy Vite khi dev, vercel.json khi deploy).
 * Hợp đồng API: docs/API.md
 *
 * Chịu được backend chậm / đang "ngủ" (host gói miễn phí):
 *  - mọi request có timeout → không bao giờ treo màn hình tải;
 *  - lỗi mạng / 5xx / timeout → coi là offline trong RETRY_AFTER_MS rồi tự thử lại (không tắt vĩnh viễn);
 *  - warmUp() đánh thức backend ngay khi mở trang; backend dậy thì tự chuyển lại online.
 */
import { clientId } from '../shared/clientId.js';

const GET_TIMEOUT_MS = 4500;       // đọc nội dung: quá thời gian này thì dùng dữ liệu tĩnh
const SEND_TIMEOUT_MS = 15000;     // đăng nhập / đăng ký: băm mật khẩu trên máy yếu có thể mất vài giây
const WARMUP_TIMEOUT_MS = 60000;   // host gói miễn phí có thể mất vài chục giây để khởi động
const RETRY_AFTER_MS = 30000;

const OFFLINE = () => ({ ok: false, offline: true, status: 0, data: null });

/** ?a=1&b=2 từ object, bỏ giá trị rỗng. */
function qs(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
}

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
      const data = await res.json().catch(() => null);
      if (res.status >= 500 && !(res.status === 503 && data?.code === 'BUSY')) this._markOffline();
      return { ok: res.ok, status: res.status, data };
    } catch {
      this._markOffline();
      return { ok: false, offline: true, status: 0, data: null };
    }
  }

  _post(path, body) { return this._send('POST', path, body); }

  /** Đọc nội dung người dùng tạo: không có bản tĩnh dự phòng, nên trả { ok, status, data } thay vì ném lỗi. */
  async _read(path) {
    if (!this.online) return OFFLINE();
    try {
      const res = await this._fetch(path, {}, GET_TIMEOUT_MS);
      if (res.status >= 500) this._markOffline();
      return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
    } catch {
      this._markOffline();
      return OFFLINE();
    }
  }

  sendFeedback({ name, message, poiId }) { return this._post('/feedback', { name, message, poiId }); }
  trackVisit() { return this._post('/stats/visit', {}).catch(() => {}); }

  // ---- Tài khoản (xem docs/API.md – phần /auth) ----
  register({ email, password, displayName }) { return this._post('/auth/register', { email, password, displayName }); }
  login({ email, password }) { return this._post('/auth/login', { email, password }); }
  logout() { return this._post('/auth/logout'); }
  // Quản trị chỉ đọc API thật và dùng cookie phiên.
  adminCampus() { return this._read('/campus'); }
  // URL mới tránh CDN/browser trả lại POI cũ khi admin quay lại tab sau khi sửa.
  adminBuilding(id) { return this._read(`/buildings/${encodeURIComponent(id)}?adminRead=${crypto.randomUUID()}`); }
  createPoi(body) { return this._post('/pois', body); }
  updatePoi(id, body) { return this._send('PUT', `/pois/${encodeURIComponent(id)}`, body); }
  deletePoi(id) { return this._send('DELETE', `/pois/${encodeURIComponent(id)}`); }
  adminFeedback() { return this._read('/feedback'); }
  deleteFeedback(id) { return this._send('DELETE', `/feedback/${encodeURIComponent(id)}`); }
  adminStats() { return this._read('/stats'); }
  adminReports(status) { return this._read(`/reports${qs({ status })}`); }
  resolveReport(body) { return this._post('/reports/resolve', body); }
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

  // ---- Đồ thất lạc (docs/API.md – /lost-items). Đăng / sửa / liên hệ cần đăng nhập + email đã xác thực ----
  listLostItems({ building, kind, category }) { return this._read(`/lost-items${qs({ building, kind, category })}`); }
  lostCategories() { return this._read('/lost-items/categories'); }
  createLostItem(body) { return this._post('/lost-items', body); }
  /** patch: { title?, description?, category?, position?, interiorId?, showName?, resolve?: true, extend?: true } */
  updateLostItem(id, patch) { return this._send('PATCH', `/lost-items/${id}`, patch); }
  deleteLostItem(id) { return this._send('DELETE', `/lost-items/${id}`); }
  contactLostItem(id, { message, shareEmail = false }) { return this._post(`/lost-items/${id}/contact`, { message, shareEmail }); }
  myLostItems() { return this._read('/users/me/lost-items'); }

  // ---- Xin vía qua môn (/luck) ----
  luckPresets() { return this._read('/luck/presets'); }
  luckCourses({ q, limit } = {}) { return this._read(`/luck/courses${qs({ q, limit })}`); }
  luckCourse(code) { return this._read(`/luck/courses/${encodeURIComponent(code)}`); }
  /** body: { courseCode, examDate?, presetId? | message?, showName? } */
  createWish(body) { return this._post('/luck/wishes', body); }
  deleteWish(id) { return this._send('DELETE', `/luck/wishes/${id}`); }
  /** body: { courseCode, wishId?, presetId? | message?, showName? } */
  createGift(body) { return this._post('/luck/gifts', body); }
  myLuck() { return this._read('/users/me/luck'); }

  // ---- Study with me (/study). Khách bắt buộc có visitorId: tự gắn từ clientId() ----
  studySpots(building) { return this._read(`/study/spots${qs({ building })}`); }
  /** Dự phòng khi websocket không nối được. */
  studyLive(building) { return this._read(`/study/live${qs({ building })}`); }
  startStudy({ spotId, plannedMinutes }) {
    return this._post('/study/sessions', { spotId, plannedMinutes, visitorId: clientId() });
  }
  stopStudy({ buildingId, sessionId }) {
    return this._post('/study/sessions/stop', { buildingId, sessionId, visitorId: clientId() });
  }
  /** Gọi khi đóng tab (pagehide): fetch bị hủy lúc đóng tab, sendBeacon thì vẫn gửi đi. Trả true nếu trình duyệt nhận. */
  stopStudyBeacon({ buildingId, sessionId }) {
    const body = JSON.stringify({ buildingId, sessionId, visitorId: clientId() });
    return navigator.sendBeacon?.(`${this.base}/study/sessions/stop`, new Blob([body], { type: 'application/json' })) ?? false;
  }
  myStudy() { return this._read('/users/me/study'); }

  // ---- Báo cáo vi phạm (/reports). 3 người khác nhau báo cáo thì nội dung tự ẩn ----
  /** targetType: 'lost_item' | 'luck_wish' | 'luck_gift'; reason: spam | xuc_pham | thong_tin_ca_nhan | lua_dao | khac */
  report({ targetType, targetId, reason, note }) { return this._post('/reports', { targetType, targetId, reason, note }); }
}
