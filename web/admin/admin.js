import { ApiClient } from '../src/core/ApiClient.js';
import { AuthSession } from '../src/core/AuthSession.js';
import { CONFIG } from '../src/app/config.js';
import { h } from '../src/ui/dom.js';
import { verifyGate } from '../src/ui/components/VerifyGate.js';
import './admin.css';

const api = new ApiClient(CONFIG);
const auth = new AuthSession(api);
api.auth = auth;
const root = document.getElementById('admin');
let tab = 'poi';
let buildingId;
let pois = [];

const btn = (label, click) => h('button', { type: 'button', onClick: click }, label);
const status = (message) => { const el = root.querySelector('[role="status"]'); if (el) el.textContent = message; };
const failure = (r) => r.offline ? 'Mất kết nối. Hãy thử lại.' : r.data?.error || 'Có lỗi xảy ra.';

function render() {
  root.replaceChildren(h('h1', null, 'Quản trị nội dung'));
  if (!auth.user) {
    root.append(h('form', { onSubmit: async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const result = await auth.login({ email: form.elements.email.value, password: form.elements.password.value });
      form.elements.password.value = '';
      if (!result.ok) status(failure(result));
    } }, h('label', null, 'Email', h('input', { name: 'email', type: 'email', autocomplete: 'username', required: true })),
    h('label', null, 'Mật khẩu', h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true })),
    h('button', { type: 'submit' }, 'Đăng nhập')), h('p', { role: 'status' }));
    return;
  }
  root.append(h('p', null, `Đăng nhập: ${auth.user.displayName || auth.user.email}`),
    btn('Đăng xuất', async () => { const r = await auth.logout(); if (!r.ok) status(failure(r)); }));
  if (auth.user.role !== 'admin') { root.append(h('p', null, 'Tài khoản không có quyền quản trị.')); return; }
  if (!auth.user.emailVerified) {
    root.append(...verifyGate({ what: 'quản trị', api, auth, button: btn }), h('p', { role: 'status' }));
    return;
  }
  root.append(h('nav', null, ...[['poi', 'POI'], ['feedback', 'Góp ý'], ['stats', 'Thống kê'], ['reports', 'Kiểm duyệt']]
    .map(([id, label]) => btn(label, () => { tab = id; render(); }))), h('p', { role: 'status' }), h('section', { class: 'admin-content' }));
  load();
}

async function load() {
  const content = root.querySelector('.admin-content');
  if (!content) return;
  content.replaceChildren(h('p', null, 'Đang tải…'));
  const selected = tab;
  if (tab === 'poi') { await loadPois(content); return; }
  const r = tab === 'feedback' ? await api.adminFeedback() : tab === 'stats' ? await api.adminStats() : await api.adminReports();
  if (selected !== tab || !content.isConnected) return;
  if (!r.ok) { content.replaceChildren(h('p', null, failure(r)), btn('Thử lại', load)); return; }
  if (tab === 'feedback') showFeedback(content, r.data);
  if (tab === 'stats') content.replaceChildren(h('h2', null, 'Lượt truy cập'), ...r.data.map((row) => h('p', null, `${row.day}: ${row.count}`)));
  if (tab === 'reports') showReports(content, r.data.items);
}

async function loadPois(content) {
  let campus;
  try { campus = await api.getCampus(); } catch { content.replaceChildren(h('p', null, 'Mất kết nối.'), btn('Thử lại', load)); return; }
  if (!content.isConnected || tab !== 'poi') return;
  buildingId ||= campus.buildings[0];
  const select = h('select', { onChange: (e) => { buildingId = e.target.value; loadPois(content); } },
    ...campus.buildings.map((id) => h('option', { value: id, selected: id === buildingId }, id)));
  content.replaceChildren(h('h2', null, 'Điểm thông tin'), h('label', null, 'Tòa nhà ', select));
  const r = await api.adminBuilding(buildingId);
  if (!r.ok) { content.append(h('p', null, failure(r))); return; }
  pois = r.data.pois || [];
  drawPois(content);
}

function drawPois(content) {
  content.querySelector('.admin-pois')?.remove();
  const section = h('div', { class: 'admin-pois' });
  const form = h('form');
  let editing = null;
  for (const [key, label] of [['id', 'ID'], ['title', 'Tiêu đề'], ['text', 'Nội dung'], ['image', 'Ảnh'], ['x', 'X'], ['y', 'Y'], ['z', 'Z']]) {
    form.append(h('label', null, label, key === 'text' ? h('textarea', { name: key })
      : h('input', { name: key, type: ['x', 'y', 'z'].includes(key) ? 'number' : 'text', step: 'any', required: ['id', 'title', 'x', 'y', 'z'].includes(key) })));
  }
  form.append(h('button', { type: 'submit' }, 'Lưu POI'));
  form.onsubmit = async (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const body = { buildingId, title: values.get('title'), text: values.get('text') || null, image: values.get('image') || null,
      position: ['x', 'y', 'z'].map((key) => Number(values.get(key))) };
    const r = editing ? await api.updatePoi(editing, body) : await api.createPoi({ id: values.get('id'), ...body });
    if (!r.ok) { status(failure(r)); return; }
    pois = editing ? pois.map((poi) => poi.id === editing ? r.data.poi : poi) : [...pois, r.data.poi];
    editing = null; form.reset(); form.elements.id.disabled = false; drawPois(content);
  };
  section.append(form);
  for (const poi of pois) section.append(h('article', null, h('strong', null, poi.title), h('p', null, poi.id),
    btn('Sửa', () => {
      editing = poi.id; form.elements.id.value = poi.id; form.elements.id.disabled = true;
      for (const key of ['title', 'text', 'image']) form.elements[key].value = poi[key] || '';
      ['x', 'y', 'z'].forEach((key, index) => { form.elements[key].value = poi.position[index]; });
      form.scrollIntoView();
    }), btn('Xóa', async () => {
      if (!confirm(`Xóa POI “${poi.title}”?`)) return;
      const r = await api.deletePoi(poi.id);
      if (r.ok) { pois = pois.filter((item) => item.id !== poi.id); drawPois(content); } else status(failure(r));
    })));
  content.append(section);
}

function showFeedback(content, items) {
  content.replaceChildren(h('h2', null, 'Góp ý'), ...(!items.length ? [h('p', null, 'Chưa có góp ý.')] : items.map((item) => h('article', null,
    h('p', null, item.message), h('small', null, `${item.name || 'Ẩn danh'} · ${item.createdAt}`),
    btn('Xóa', async () => {
      if (!confirm('Xóa góp ý này?')) return;
      const r = await api.deleteFeedback(item.id);
      if (r.ok) showFeedback(content, items.filter((row) => row.id !== item.id)); else status(failure(r));
    })))));
}

function showReports(content, items) {
  content.replaceChildren(h('h2', null, 'Kiểm duyệt'), ...(!items.length ? [h('p', null, 'Không có báo cáo đang mở.')] : items.map((item) => h('article', null,
    h('p', null, item.content?.text || 'Nội dung đã bị xóa'),
    h('small', null, `${item.targetType} · ${item.reports} báo cáo · ${item.reasons?.join(', ') || ''}`),
    ...[['hide', 'Ẩn'], ['restore', 'Hiện lại'], ['delete', 'Xóa'], ['dismiss', 'Bỏ qua']]
      .map(([action, label]) => btn(label, async () => {
        if (action === 'delete' && !confirm('Xóa nội dung này?')) return;
        const r = await api.resolveReport({ targetType: item.targetType, targetId: item.targetId, action });
        if (r.ok) showReports(content, items.filter((row) => row !== item)); else status(failure(r));
      }))))));
}

auth.onChange(render);
auth.refresh({ force: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) auth.refresh(); });
