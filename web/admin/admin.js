import { ApiClient } from '../src/core/ApiClient.js';
import { icon } from '../src/ui/icons.js';
import './admin.css';

const api = new ApiClient({ API_URL: '/api' });
const root = document.getElementById('admin');
root.innerHTML = `
  <header class="admin-header">
    <a href="/" class="admin-brand" aria-label="Về trang tham quan"><img src="/images/soict-logo.png" alt="SOICT" /><span>B1 WEB<small>Không gian quản trị</small></span></a>
    <div class="admin-account" hidden><span class="admin-avatar" aria-hidden="true">${icon('user')}</span><div><p id="account"></p><small id="account-role" hidden>Quản trị viên</small></div><button id="logout" class="admin-btn admin-btn--quiet" hidden>Đăng xuất</button></div>
  </header>
  <p id="message" role="status" aria-live="polite"></p>
  <section id="gate" class="admin-access">
    <div class="access-intro"><p class="admin-eyebrow">BÁCH KHOA · KHÔNG GIAN B1</p><h1>Quản lý nội dung<br>không gian B1.</h1><p>Cập nhật điểm thông tin, tiếp nhận góp ý và chăm chút không gian tham quan B1.</p>
      <div class="access-features"><span>${icon('pin')} Thông tin không gian</span><span>${icon('message')} Góp ý từ cộng đồng</span><span>${icon('shield')} Kiểm duyệt nội dung</span></div>
      <a href="/">${icon('back')} Trở về trang tham quan</a>
    </div>
    <div class="access-card"><p class="admin-eyebrow">CHÀO MỪNG TRỞ LẠI</p><h2 id="gate-title">Đăng nhập quản trị</h2><p class="admin-muted">Dùng tài khoản admin đã xác thực email để tiếp tục.</p>
      <form id="login"><label>Email<input name="email" type="email" autocomplete="username" maxlength="254" placeholder="Email của bạn" required></label>
      <label>Mật khẩu<input name="password" type="password" autocomplete="current-password" maxlength="128" placeholder="Nhập mật khẩu" required></label>
      <button type="submit" class="admin-btn admin-btn--primary">Đăng nhập ${icon('arrowRight')}</button></form>
      <div class="access-actions"><button id="resend" class="admin-btn admin-btn--secondary" hidden>Gửi lại email xác thực</button><button id="refresh" class="admin-btn admin-btn--quiet">Kiểm tra lại tài khoản</button></div>
      <p class="access-note">${icon('shield')} Quyền truy cập dành riêng cho quản trị viên.</p>
    </div>
  </section>
  <section id="workspace" class="admin-workspace" hidden>
    <aside class="admin-sidebar"><p class="admin-eyebrow">KHÔNG GIAN LÀM VIỆC</p><nav aria-label="Chức năng quản trị">
      <button data-tab="pois">${icon('pin')} Điểm thông tin</button><button data-tab="feedback">${icon('message')} Góp ý</button>
      <button data-tab="reports">${icon('shield')} Kiểm duyệt</button><button data-tab="stats">${icon('chart')} Thống kê</button>
    </nav><div class="sidebar-footer"><span class="sidebar-mark">B1</span><div><strong>Bách Khoa 3D</strong><small>Nội dung cho không gian chung</small></div></div></aside>
    <div class="admin-main"><div class="workspace-heading"><div><p class="admin-eyebrow">QUẢN TRỊ NỘI DUNG</p><h1 id="view-title">Điểm thông tin</h1><p id="view-description" class="admin-muted"></p></div><span id="view-meta" class="admin-badge"></span></div>
      <section id="content" aria-live="polite"></section>
    </div>
  </section>
  <dialog id="confirmation"><form method="dialog"><span class="confirmation-icon">${icon('shield')}</span><h2>Xác nhận thao tác</h2><p></p><div class="admin-actions">
    <button value="cancel" class="admin-btn admin-btn--secondary" autofocus>Hủy</button><button value="confirm" class="admin-btn admin-btn--primary">Xác nhận</button></div>
  </form></dialog>`;
const $ = s => root.querySelector(s);
let user = null, busy = false, tab = 'pois', buildingId = 'b1', pois = [], reportStatus = 'open';

function text(tag, value, parent) {
  const el = document.createElement(tag);
  el.textContent = value ?? ''; parent.append(el); return el;
}
function button(label, parent, action) {
  const el = text('button', label, parent); el.type = 'button'; el.onclick = action;
  el.className = `admin-btn ${label.startsWith('Xóa') ? 'admin-btn--danger' : 'admin-btn--secondary'}`;
  return el;
}
function emptyState(parent, title, detail) {
  const el = text('div', '', parent); el.className = 'admin-empty';
  el.innerHTML = icon('orbit');
  text('h2', title, el); text('p', detail, el);
}
function message(value, error = false) {
  $('#message').textContent = value; $('#message').setAttribute('role', error ? 'alert' : 'status');
}
function showAccess() {
  const allowed = user?.role === 'admin' && user.emailVerified;
  $('#workspace').hidden = !allowed; $('#gate').hidden = !!allowed;
  $('#login').hidden = !!user; $('#logout').hidden = !user;
  $('#resend').hidden = !(user?.role === 'admin' && !user.emailVerified);
  $('#account').textContent = user?.email ?? '';
  $('.admin-account').hidden = !user;
  $('#account-role').hidden = !allowed;
  $('#gate-title').textContent = user ? 'Xác nhận quyền truy cập' : 'Đăng nhập quản trị';
  if (!allowed) $('#content').replaceChildren();
  if (user && user.role !== 'admin') message('Tài khoản không có quyền quản trị. Hãy đăng xuất và dùng tài khoản admin.', true);
  else if (user && !user.emailVerified) message('Cần xác thực email. Mở link trong thư, rồi bấm Kiểm tra lại tài khoản.', true);
  return allowed;
}
async function request(action, success, form) {
  if (busy) return;
  busy = true; root.setAttribute('aria-busy', 'true');
  root.querySelectorAll('button, select').forEach(b => { b.disabled = true; });
  form?.querySelectorAll('[data-field-error]').forEach(el => el.remove());
  form?.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  message('Đang xử lý…');
  try {
    let res = await action();
    if (res.ok) {
      const next = await success(res);
      if (!next || next.ok) return;
      res = next;
    }
    {
      if (res.status === 401) { user = null; showAccess(); }
      if (res.status === 403 && user) {
        if (res.data?.code === 'EMAIL_NOT_VERIFIED') user.emailVerified = false;
        else user.role = 'user';
        showAccess();
      }
      message(res.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau ít phút.'
        : res.data?.error || (res.status === 429 ? 'Thử quá nhiều lần. Hãy chờ rồi thử lại.' : 'Không thực hiện được. Hãy thử lại.'), true);
      for (const field of res.data?.fields ?? []) {
        const parts = field.path.split('.');
        const name = parts[0] === 'position' ? ['x', 'y', 'z'][Number(parts[1])] : parts[0];
        const input = name && form?.elements.namedItem(name);
        if (!input?.parentElement) continue;
        input.setAttribute('aria-invalid', 'true');
        text('span', field.message, input.parentElement).dataset.fieldError = field.path;
      }
    }
  } catch { message('Không thực hiện được. Hãy thử lại.', true); }
  finally {
    busy = false; root.removeAttribute('aria-busy');
    root.querySelectorAll('button, select').forEach(b => { b.disabled = false; });
  }
}
async function loadAccount() {
  const res = await api._read('/auth/me');
  if (res.ok) user = res.data.user;
  if (res.status === 401) { user = null; return { ok: true }; }
  return res;
}
async function accountReady() {
  if (showAccess()) return loadTab();
  if (!user) message('Đăng nhập bằng tài khoản admin đã xác thực email.');
  return {ok: true};
}
const loaded = () => accountReady();
$('#login').onsubmit = event => {
  event.preventDefault();
  const form = event.currentTarget, body = Object.fromEntries(new FormData(form));
  request(() => api.login(body), async () => {
    form.reset();
    const res = await loadAccount();
    if (!res.ok) { user = null; showAccess(); return res; }
    return loaded();
  }, form);
};
$('#refresh').onclick = () => request(loadAccount, loaded);
$('#logout').onclick = () => request(() => api.logout(), () => {
  user = null; showAccess(); message('Đã đăng xuất.'); $('#login').reset();
});
$('#resend').onclick = () => request(() => api.resendVerification(), async res => {
  if (res.status === 204) { const account = await loadAccount(); return account.ok ? loaded() : account; }
  else message('Đã yêu cầu gửi thư. Hãy kiểm tra hộp thư và thư rác.');
});
root.querySelectorAll('[data-tab]').forEach(b => { b.onclick = () => {
  tab = b.dataset.tab; request(loadTab, () => {});
}; });
function confirmAction(prompt, action) {
  const dialog = $('#confirmation');
  dialog.querySelector('p').textContent = prompt;
  dialog.onclose = () => { if (dialog.returnValue === 'confirm') action(); };
  dialog.returnValue = 'cancel'; dialog.showModal();
}
async function loadTab() {
  $('#content').replaceChildren();
  root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
  message('');
  const labels = {
    pois: ['Điểm thông tin', 'Quản lý các điểm giới thiệu xuất hiện trong cảnh tham quan 3D.'],
    feedback: ['Góp ý', 'Lắng nghe phản hồi của người tham quan không gian B1.'],
    reports: ['Kiểm duyệt', 'Xem xét báo cáo và giữ nội dung cộng đồng phù hợp.'],
    stats: ['Thống kê', 'Theo dõi lượt truy cập được hệ thống ghi nhận.'],
  };
  $('#view-title').textContent = labels[tab][0]; $('#view-description').textContent = labels[tab][1];
  $('#view-meta').textContent = '';
  if (tab === 'pois') return loadPois();
  if (tab === 'reports') return loadReports();
  const res = await (tab === 'feedback' ? api.adminFeedback() : api.adminStats());
  if (!res.ok) return res;
  $('#view-meta').textContent = `${res.data.length} ${tab === 'feedback' ? 'góp ý' : 'ngày có dữ liệu'}`;
  if (!res.data.length) emptyState($('#content'), tab === 'feedback' ? 'Chưa có góp ý' : 'Chưa có dữ liệu truy cập', 'Dữ liệu mới sẽ được hiển thị tại đây.');
  const list = text('div', '', $('#content')); list.className = 'admin-list';
  if (tab === 'stats' && res.data.length) {
    const summary = text('div', '', list); summary.className = 'stats-summary';
    text('span', 'Tổng lượt truy cập trong dữ liệu hiện có', summary);
    text('strong', `${res.data.reduce((n, row) => n + Number(row.count), 0).toLocaleString('vi-VN')} lượt`, summary);
  }
  for (const row of res.data) {
    const card = text('article', '', list); card.className = 'admin-card';
    if (tab === 'feedback') {
      text('h2', row.name || 'Ẩn danh', card); text('p', row.message, card);
      text('p', `${row.createdAt} · POI: ${row.poiId || '—'}`, card).className = 'card-meta';
      const actions = text('div', '', card); actions.className = 'admin-actions';
      button('Xóa góp ý', actions, () => confirmAction('Xóa góp ý này? Không thể hoàn tác.', () => request(
        () => api.deleteFeedback(row.id), () => {
          card.remove();
          const remaining = list.querySelectorAll('article').length;
          $('#view-meta').textContent = `${remaining} góp ý`;
          if (!remaining) emptyState(list, 'Chưa có góp ý', 'Dữ liệu mới sẽ được hiển thị tại đây.');
          message('Đã xóa góp ý.');
        },
      )));
    } else {
      card.classList.add('stats-row');
      text('span', row.day, card); text('strong', `${row.count} lượt truy cập`, card);
    }
  }
  return res;
}
async function loadPois() {
  const campus = await api.adminCampus();
  if (!campus.ok) return campus;
  const ids = campus.data.buildings;
  if (!ids.includes(buildingId)) buildingId = ids[0];
  if (!buildingId) { emptyState($('#content'), 'Chưa có tòa nhà', 'Thêm dữ liệu tòa nhà trước khi quản lý điểm thông tin.'); return campus; }
  const toolbar = text('div', '', $('#content')); toolbar.className = 'admin-toolbar';
  const label = text('label', 'Tòa nhà', toolbar);
  const select = document.createElement('select'); select.disabled = busy; label.append(select);
  for (const id of ids) { const opt = text('option', id, select); opt.value = id; }
  select.value = buildingId;
  select.onchange = () => { buildingId = select.value; request(loadTab, () => {}); };
  const res = await api.adminBuilding(buildingId);
  if (!res.ok) return res;
  pois = res.data.pois;
  const layout = text('div', '', $('#content')); layout.className = 'poi-layout';
  const list = text('div', '', layout), editor = text('section', '', layout);
  list.className = 'admin-list'; editor.className = 'poi-editor';
  button('Thêm POI', toolbar, () => editPoi(null, editor, renderList)).className = 'admin-btn admin-btn--primary';
  const renderList = () => {
    list.replaceChildren(); $('#view-meta').textContent = `${pois.length} điểm thông tin`;
    if (!pois.length) emptyState(list, 'Chưa có điểm thông tin', 'Chọn Thêm POI để tạo điểm giới thiệu đầu tiên cho tòa nhà.');
    for (const poi of pois) {
      const card = text('article', '', list); card.className = 'admin-card poi-card';
      text('h2', poi.title, card); text('p', poi.text, card);
      text('p', `${poi.id} · ${poi.position.join(', ')}`, card).className = 'card-meta';
      const actions = text('div', '', card); actions.className = 'admin-actions';
      button('Sửa POI', actions, () => editPoi(poi, editor, renderList));
      button('Xóa POI', actions, () => confirmAction('Xóa điểm thông tin này? Không thể hoàn tác.', () => request(
        () => api.deletePoi(poi.id), () => {
          pois = pois.filter(p => p.id !== poi.id); editor.replaceChildren(); renderList(); message('Đã xóa POI.');
        },
      )));
    }
  };
  renderList(); return res;
}
function editPoi(poi, editor, renderList) {
  editor.innerHTML = `<form id="poi-form"><p class="admin-eyebrow">BIÊN TẬP NỘI DUNG</p><h2>${poi ? 'Sửa' : 'Thêm'} điểm thông tin</h2>
    <label>ID<input name="id" pattern="[a-z0-9][a-z0-9-]{1,63}" maxlength="64" required></label>
    <label>Tiêu đề<input name="title" maxlength="120" required></label>
    <label>Nội dung<textarea name="text" maxlength="5000"></textarea></label>
    <label>Ảnh (images/... hoặc https://...)<input name="image" maxlength="300"></label>
    <fieldset><legend>Tọa độ cục bộ của tòa nhà (mét)</legend>
      <label>X<input name="x" type="number" min="-5000" max="5000" step="any" required></label>
      <label>Y<input name="y" type="number" min="-5000" max="5000" step="any" required></label>
      <label>Z<input name="z" type="number" min="-5000" max="5000" step="any" required></label>
    </fieldset><div class="admin-actions"><button type="submit" class="admin-btn admin-btn--primary">Lưu POI</button><button type="button" class="admin-btn admin-btn--secondary" data-cancel>Hủy</button></div></form>`;
  const form = editor.querySelector('form');
  for (const name of ['id', 'title', 'text', 'image']) form.elements[name].value = poi?.[name] ?? '';
  ['x', 'y', 'z'].forEach((name, i) => { form.elements[name].value = poi?.position[i] ?? 0; });
  form.elements.id.readOnly = !!poi;
  form.querySelector('[data-cancel]').onclick = () => editor.replaceChildren();
  form.onsubmit = event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const body = { buildingId, title: data.title, text: data.text || null, image: data.image || null,
      position: ['x', 'y', 'z'].map(name => Number(data[name])) };
    if (!poi) body.id = data.id;
    request(() => poi ? api.updatePoi(poi.id, body) : api.createPoi(body), res => {
      // GET được CDN cache: cập nhật từ response ghi, không tải lại danh sách.
      pois = [...pois.filter(p => p.id !== res.data.poi.id), res.data.poi];
      renderList(); editor.replaceChildren(); message('Đã lưu POI.');
    }, form);
  };
  form.elements.title.focus();
}
async function loadReports() {
  const toolbar = text('div', '', $('#content')); toolbar.className = 'admin-toolbar';
  const label = text('label', 'Trạng thái báo cáo', toolbar);
  const select = document.createElement('select'); select.disabled = busy; label.append(select);
  for (const [value, title] of [['open', 'Chưa xử lý'], ['actioned', 'Đã xử lý'], ['dismissed', 'Đã bỏ báo cáo']]) {
    const opt = text('option', title, select); opt.value = value;
  }
  select.value = reportStatus;
  select.onchange = () => { reportStatus = select.value; request(loadTab, () => {}); };
  const res = await api.adminReports(reportStatus);
  if (!res.ok) return res;
  $('#view-meta').textContent = `${res.data.items.length} nội dung bị báo cáo`;
  if (!res.data.items.length) emptyState($('#content'), 'Không có báo cáo ở trạng thái này', 'Bạn có thể đổi bộ lọc để xem các báo cáo đã xử lý.');
  const list = text('div', '', $('#content')); list.className = 'admin-list';
  for (const row of res.data.items) {
    const card = text('article', '', list); card.className = 'admin-card';
    text('h2', `${row.targetType} · ${row.reports} báo cáo`, card);
    text('p', row.content?.text ?? 'Nội dung đã bị xóa.', card);
    text('p', `Trạng thái: ${row.content?.status ?? 'đã xóa'} · ${row.targetId}`, card).className = 'card-meta';
    text('p', `Lý do: ${row.reasons.join(', ')} · ${row.lastAt}`, card).className = 'card-meta';
    for (const note of row.notes) text('p', note, card);
    const actions = text('div', '', card); actions.className = 'admin-actions';
    for (const [action, title] of [['hide', 'Ẩn'], ['restore', 'Hiện lại'], ['delete', 'Xóa'], ['dismiss', 'Bỏ báo cáo']]) {
      if (!row.content && action !== 'dismiss') continue;
      button(title, actions, () => confirmAction(`${title} nội dung này?${action === 'delete' ? ' Không thể hoàn tác.' : ''}`, () => request(
        () => api.resolveReport({targetType: row.targetType, targetId: row.targetId, action}), async () => {
          const refreshed = await loadTab();
          if (!refreshed.ok) return refreshed;
          message('Đã xử lý báo cáo.');
        },
      )));
    }
  }
  return res;
}
request(loadAccount, loaded);
