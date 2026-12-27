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
 *  - lỗi mạng / 5xx khác BUSY / timeout → coi là offline trong RETRY_AFTER_MS rồi tự thử lại;
 *  - warmUp() đánh thức backend ngay khi mở trang; backend dậy thì tự chuyển lại online.
 */
import { clientId } from '../shared/clientId.js';
import { classifyResponse } from './classifyResponse.js';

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

/** Tham số lạ backend bỏ qua, nhưng làm URL khác đi nên trình duyệt và CDN không trả bản cache cũ. */
const fresh = (on) => (on ? { fresh: Date.now() } : {});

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
        const data = res.status === 503 ? await res.clone().json().catch(() => null) : null;
        if (res.status >= 500 && data?.code !== 'BUSY') this._markOffline();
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
  /** Manifest tĩnh của model, không đi qua BE (web-frontend W7). */
  async getManifest(buildingId) {
    if (!/^[a-z0-9-]+$/.test(buildingId)) throw new Error('buildingId không hợp lệ');
    const res = await fetch(`${this.staticBase}/manifests/${buildingId}.json`, { signal: AbortSignal.timeout(GET_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`Thiếu manifest ${buildingId}`);
    const data = await res.json();
    if (data.manifestVersion !== 2 || data.buildingId !== buildingId || !Array.isArray(data.areas)) throw new Error('Manifest không hợp lệ');
    const ids = new Set(data.areas.filter((area) => area.kind === 'interior').map((area) => area.id));
    if (data.areas.some((area) => area.kind === 'interior'
      && (!Array.isArray(area.loadGroup) || !area.loadGroup.includes(area.id)
        || area.loadGroup.some((id) => !ids.has(id))))) throw new Error('Manifest thiếu loadGroup');
    return data;
  }

  /** Gửi request ghi dữ liệu. Luôn trả { ok, status, data } – không ném lỗi, để UI tự hiện data.error. */
  async _send(method, path, body) {
    // Hành động chủ động của người dùng được thử lại ngay cả khi lần đọc nền vừa timeout.
    // Vé websocket cũng vậy: RealtimeClient đã tự giãn nhịp thử lại; chặn ở đây thì server lên lại rồi vẫn mất hàng chục giây mới nối được.
    if (!this.online && !/^\/(auth|realtime)\//.test(path)) return { ok: false, offline: true, status: 0, data: null };
    try {
      const res = await this._fetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },   // backend chỉ nhận JSON (chống CSRF)
        body: body === undefined ? undefined : JSON.stringify(body),
      }, SEND_TIMEOUT_MS);
      const data = await res.json().catch(() => null);
      const result = classifyResponse(res, data);
      if (res.ok) this.offlineUntil = 0;
      else if (res.status >= 500 && !result.busy) this._markOffline();
      if ((res.status === 401 && ['SESSION_EXPIRED', 'UNAUTHENTICATED'].includes(data?.code))
        || (res.status === 403 && data?.code === 'EMAIL_NOT_VERIFIED')) this.auth?.refresh({ force: true });
      return result;
    } catch {
      this._markOffline();
      return { ok: false, offline: true, status: 0, data: null };
    }
  }

  _post(path, body) { return this._send('POST', path, body); }
  _delete(path, body) { return this._send('DELETE', path, body); }

  /** Đọc nội dung người dùng tạo: không có bản tĩnh dự phòng, nên trả { ok, status, data } thay vì ném lỗi. */
  async _read(path) {
    if (!this.online) return OFFLINE();
    try {
      const res = await this._fetch(path, {}, GET_TIMEOUT_MS);
      const data = await res.json().catch(() => null);
      const result = classifyResponse(res, data);
      if (res.status >= 500 && !result.busy) this._markOffline();
      if ((res.status === 401 && ['SESSION_EXPIRED', 'UNAUTHENTICATED'].includes(data?.code))
        || (res.status === 403 && data?.code === 'EMAIL_NOT_VERIFIED')) this.auth?.refresh({ force: true });
      return result;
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
  // docs/API.md – xác thực email và khôi phục mật khẩu.
  verifyEmail(token) { return this._post('/auth/verify-email', { token }); }
  resendVerification() { return this._post('/auth/verify-email/resend'); }
  forgotPassword(email) { return this._post('/auth/password/forgot', { email }); }
  resetPassword({ token, password }) { return this._post('/auth/password/reset', { token, password }); }
  // docs/API.md – vé websocket dùng một lần.
  realtimeTicket() { return this._post('/realtime/ticket'); }
  // docs/API.md – hồ sơ và các phiên đăng nhập.
  updateMe(displayName) { return this._send('PATCH', '/users/me', { displayName }); }
  changePassword({ currentPassword, newPassword }) { return this._post('/users/me/password', { currentPassword, newPassword }); }
  sessions() { return this._read('/auth/sessions'); }
  endSession(id) { return this._delete(`/auth/sessions/${encodeURIComponent(id)}`); }
  endOtherSessions() { return this._delete('/auth/sessions'); }
  deleteAccount(password) { return this._delete('/users/me', { password }); }
  // docs/API.md – quản trị nội dung và kiểm duyệt (BE kiểm tra quyền admin).
  adminCampus() { return this._read('/campus'); }
  adminBuilding(id) { return this._read(`/buildings/${encodeURIComponent(id)}?adminRead=${crypto.randomUUID()}`); }
  createPoi(body) { return this._post('/pois', body); }
  updatePoi(id, body) { return this._send('PUT', `/pois/${encodeURIComponent(id)}`, body); }
  deletePoi(id) { return this._delete(`/pois/${encodeURIComponent(id)}`); }
  adminFeedback() { return this._read('/feedback'); }
  deleteFeedback(id) { return this._delete(`/feedback/${encodeURIComponent(id)}`); }
  adminStats() { return this._read('/stats'); }
  adminReports(status = 'open') { return this._read(`/reports${qs({ status })}`); }
  resolveReport(body) { return this._post('/reports/resolve', body); }
  getRealtimeTicket() { return this.realtimeTicket(); }
  getStudyLive(buildingId) { return this._read(`/study/live${qs({ building: buildingId })}`); }

  /** User hoặc null khi chưa đăng nhập; undefined khi chưa xác định được do mạng/server. */
  async me() {
    if (!this.online) return undefined;
    try {
      const res = await this._fetch('/auth/me', {}, GET_TIMEOUT_MS);
      if (res.ok) return (await res.json()).user;
      if (res.status >= 500) {
        const data = res.status === 503 ? await res.json().catch(() => null) : null;
        if (data?.code !== 'BUSY') this._markOffline();
        return undefined;
      }
      return res.status === 401 ? null : undefined;
    } catch {
      this._markOffline();
      return undefined;
    }
  }

  // ---- Đồ thất lạc (docs/API.md – /lost-items). Đăng / sửa / liên hệ cần đăng nhập + email đã xác thực ----
  listLostItems({ building, kind, category }, { bypassCache = false } = {}) {
    return this._read(`/lost-items${qs({ building, kind, category, ...fresh(bypassCache) })}`);
  }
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
  luckCourse(code, { bypassCache = false } = {}) { return this._read(`/luck/courses/${encodeURIComponent(code)}${qs(fresh(bypassCache))}`); }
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
