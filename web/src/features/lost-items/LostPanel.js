import { h } from '../../ui/dom.js';
import { verifyGate } from '../../ui/components/VerifyGate.js';

const KIND = { lost: 'Mất', found: 'Nhặt được' };
const STATUS = { open: 'Đang mở', resolved: 'Đã xong', hidden: 'Đang bị ẩn' };
const REASONS = [
  ['spam', 'Spam, quảng cáo'], ['xuc_pham', 'Lời lẽ xúc phạm'], ['thong_tin_ca_nhan', 'Lộ thông tin cá nhân'],
  ['lua_dao', 'Có dấu hiệu lừa đảo'], ['khac', 'Lý do khác'],
];
const DAY = 86_400_000;

/** Ngày theo giờ Việt Nam, dạng YYYY-MM-DD (backend tính ngày theo giờ này). */
const dayVN = (offsetDays = 0) => new Date(Date.now() + 7 * 3_600_000 + offsetDays * DAY).toISOString().slice(0, 10);
const showDate = (iso) => iso.slice(0, 10).split('-').reverse().join('/');

/** Câu báo lỗi cho người dùng từ { ok, status, data, offline } của ApiClient. Backend đã viết sẵn tiếng Việt. */
export function explain(res) {
  if (res.offline) return 'Không kết nối được máy chủ. Thử lại sau ít phút.';
  if (res.status === 429) return res.data?.error ?? 'Bạn thử quá nhiều lần, chờ một lúc rồi thử lại.';
  return res.data?.fields?.[0]?.message ?? res.data?.error ?? `Có lỗi xảy ra (mã ${res.status}).`;
}

/**
 * Bảng "Đồ thất lạc": danh sách, chi tiết (liên hệ, báo cáo), đăng tin, tin của tôi.
 * Chỉ lo giao diện; dữ liệu, ghim 3D và chọn vị trí do LostItemsFeature (host) làm.
 * host: { api, items, myItems, categories, user, interiorName(id), fly(item), refresh(), startPick(cb), cancelPick(),
 *         standHere(), requestLogin(), onClose() }
 */
export class LostPanel {
  constructor(parent, host) {
    this.host = host;
    this.view = 'list';
    this.back = 'list';
    this.item = null;
    this.filter = { kind: '', category: '' };
    this.place = null;                       // vị trí đã chọn cho tin đang soạn: { position, interiorId }
    this.draft = null;
    this.picking = false;
    this.busy = false;

    this.body = h('div', { class: 'lost-body' });
    this.tabs = h('nav', { class: 'lost-tabs' },
      this.tab('list', 'Tin đang mở'), this.tab('mine', 'Tin của tôi'));
    this.el = h('aside', { class: 'lost-panel', 'data-keep-clear': '', hidden: true, role: 'dialog', 'aria-label': 'Đồ thất lạc' },
      h('header', { class: 'lost-head' }, h('h2', null, 'Đồ thất lạc'),
        h('button', { type: 'button', class: 'lost-x', 'aria-label': 'Đóng', onClick: () => this.close() }, '×')),
      this.tabs, this.body);
    parent.appendChild(this.el);
  }

  get isOpen() { return !this.el.hidden; }

  tab(view, text) {
    return h('button', { type: 'button', 'data-view': view, onClick: () => this.show(view) }, text);
  }

  open(view = 'list', item = null) {
    this.el.hidden = false;
    this.show(view, item);
  }

  close() {
    this.stopPicking();
    this.el.hidden = true;
    this.host.onClose();
  }

  /** back: màn quay về từ chi tiết ('list' hoặc 'mine'). */
  show(view, item = null, back = null) {
    if (view !== 'new') this.stopPicking();
    this.view = view;
    this.item = item;
    if (back) this.back = back;
    this.render();
  }

  /** Dữ liệu ngoài đổi (tải lại danh sách, đăng nhập / xuất): vẽ lại, giữ nguyên màn đang xem. */
  refresh() {
    if (!this.isOpen || this.view === 'new') return;
    if (this.view === 'detail') {
      const live = this.host.items.find((i) => i.id === this.item?.id);
      const mine = this.host.myItems.find((i) => i.id === this.item?.id);
      if (!live && !mine) {                    // đang xem thì người đăng đóng tin, hoặc tin bị ẩn
        this.show('list');
        this.say('Tin bạn đang xem vừa được đóng hoặc gỡ xuống.');
        return;
      }
      this.item = live ?? mine;
      if (this.slot()?.querySelector('textarea')) return;    // đang viết lời nhắn / báo cáo: không vẽ lại, kẻo mất chữ
    }
    // Danh sách đổi trong lúc đang đọc: giữ chỗ cuộn và thông báo đang hiện
    const { scrollTop } = this.body;
    const { textContent, hidden, className } = this.note;
    this.render();
    Object.assign(this.note, { textContent, hidden, className });
    this.body.scrollTop = scrollTop;
  }

  render() {
    const v = this.view;
    this.tabs.hidden = v === 'detail' || v === 'new';
    this.tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.view === v));
    this.note = h('p', { class: 'lost-note', role: 'status', hidden: true });
    const views = { list: () => this.listView(), mine: () => this.mineView(), detail: () => this.detailView(), new: () => this.formView() };
    this.body.replaceChildren(this.note, views[v]());
    this.body.scrollTop = 0;
  }

  say(text, bad = true) {
    this.note.textContent = text;
    this.note.hidden = !text;
    this.note.classList.toggle('is-bad', bad);
    this.note.scrollIntoView?.({ block: 'nearest' });
  }

  // ---------- chung ----------
  catName(id) { return this.host.categories.find((c) => c.id === id)?.name ?? id; }
  isMine(item) { return this.host.myItems.some((m) => m.id === item.id); }
  pill(text, onClick, primary = false) {
    return h('button', { type: 'button', class: `lost-pill${primary ? ' lost-pill--main' : ''}`, onClick }, text);
  }
  badge(item) { return h('span', { class: 'lost-badge' }, KIND[item.kind]); }
  meta(item) {
    return `${this.catName(item.category)} · ${showDate(item.happenedOn)} · ${item.author ?? 'Ẩn danh'}`;
  }
  /** Chặn đăng / liên hệ / báo cáo khi chưa đăng nhập hoặc chưa xác thực email; trả phần giao diện nhắc, hoặc null nếu được phép. */
  gate(what) {
    const u = this.host.user;
    if (u?.emailVerified) return null;
    if (!u) {
      return h('div', { class: 'lost-gate' }, h('p', null, `Đăng nhập để ${what}.`),
        this.pill('Đăng nhập', () => this.host.requestLogin()));
    }
    return h('div', { class: 'lost-gate' }, ...verifyGate({ what, api: this.host.api, auth: this.host.ctx.auth,
      button: (label, action) => this.pill(label, action) }));
  }

  card(item, onClick) {
    return h('button', { type: 'button', class: 'lost-card', onClick },
      h('span', { class: 'lost-card__top' }, this.badge(item), h('strong', null, item.title)),
      h('span', { class: 'lost-card__meta' }, this.meta(item)));
  }

  // ---------- danh sách ----------
  listView() {
    const { kind, category } = this.filter;
    const chip = (value, text) => h('button', {
      type: 'button', class: `lost-chip${kind === value ? ' is-on' : ''}`,
      onClick: () => { this.filter.kind = value; this.render(); },
    }, text);
    const sel = h('select', { 'aria-label': 'Loại đồ', onChange: (e) => { this.filter.category = e.target.value; this.render(); } },
      h('option', { value: '' }, 'Mọi loại đồ'),
      this.host.categories.map((c) => h('option', { value: c.id, selected: c.id === category }, c.name)));
    const shown = this.host.items.filter((i) => (!kind || i.kind === kind) && (!category || i.category === category));
    return h('div', null,
      h('div', { class: 'lost-filter' }, chip('', 'Tất cả'), chip('lost', 'Mất'), chip('found', 'Nhặt được'), sel),
      shown.length
        ? h('ul', { class: 'lost-list' }, shown.map((i) => h('li', null, this.card(i, () => this.show('detail', i, 'list')))))
        : h('p', { class: 'lost-empty' }, this.host.items.length ? 'Không có tin nào khớp bộ lọc.' : 'Chưa có tin nào. Mất hay nhặt được đồ thì đăng tin ở đây.'),
      h('div', { class: 'lost-actions' }, this.pill('Đăng tin', () => this.show('new'), true)));
  }

  // ---------- chi tiết ----------
  detailView() {
    const it = this.item;
    const where = it.interiorId ? `Trong ${this.host.interiorName(it.interiorId)}` : 'Bên ngoài tòa nhà';
    const mine = this.isMine(it);
    const contact = this.pill('Liên hệ người đăng', () => { contact.hidden = true; this.contactBox(it); }, true);   // form liên hệ có nút đỏ riêng
    return h('div', { class: 'lost-detail' },
      h('button', { type: 'button', class: 'lost-link', onClick: () => this.show(this.back) }, '‹ Quay lại'),
      h('div', { class: 'lost-detail__head' }, this.badge(it), h('h3', null, it.title)),
      h('p', { class: 'lost-card__meta' }, this.meta(it)),
      it.description ? h('p', { class: 'lost-desc' }, it.description) : null,
      h('p', { class: 'lost-card__meta' }, `${where} · tin hết hạn ${showDate(it.expiresAt)}`),
      h('div', { class: 'lost-actions' },
        this.pill('Xem trên model', () => this.host.fly(it)),
        mine ? this.pill('Quản lý tin của tôi', () => this.show('mine')) : contact),
      h('div', { class: 'lost-more' }),
      mine ? null : h('button', { type: 'button', class: 'lost-link lost-link--quiet', onClick: () => this.reportBox(it) }, 'Báo cáo tin này'));
  }

  slot() { return this.body.querySelector('.lost-more'); }

  contactBox(it) {
    const blocked = this.gate('liên hệ người đăng');
    if (blocked) { this.slot().replaceChildren(blocked); return; }
    const msg = h('textarea', { rows: 4, maxLength: 300, placeholder: 'Ví dụ: Mình nhặt được ở sảnh, bạn mô tả thêm đặc điểm để mình trả nhé (10–300 ký tự).' });
    const share = h('input', { type: 'checkbox' });
    const send = this.pill('Gửi lời nhắn', async () => {
      const text = msg.value.trim();
      if (text.length < 10) return this.say('Lời nhắn cần ít nhất 10 ký tự.');
      if (!this.begin(send)) return;
      this.say('');
      const res = await this.host.api.contactLostItem(it.id, { message: text, shareEmail: share.checked });
      this.end(send);
      if (!res.ok) return this.say(explain(res));
      this.slot().replaceChildren(h('p', { class: 'lost-note' }, 'Đã gửi. Người đăng sẽ nhận lời nhắn qua email.'));
    }, true);
    this.slot().replaceChildren(h('div', { class: 'lost-form' }, msg,
      h('label', { class: 'lost-check' }, share, 'Cho người đăng thấy email của tôi để trả lời trực tiếp'),
      h('p', { class: 'lost-hint' }, 'Đừng ghi số điện thoại hay link: hệ thống sẽ từ chối. Email của người đăng không bao giờ hiện ra.'), send));
  }

  reportBox(it) {
    const blocked = this.gate('báo cáo');
    if (blocked) { this.slot().replaceChildren(blocked); return; }
    const reason = h('select', { 'aria-label': 'Lý do' }, REASONS.map(([v, t]) => h('option', { value: v }, t)));
    const note = h('textarea', { rows: 2, maxLength: 300, placeholder: 'Ghi chú thêm (không bắt buộc)' });
    const send = this.pill('Gửi báo cáo', async () => {
      if (!this.begin(send)) return;
      this.say('');
      const res = await this.host.api.report({ targetType: 'lost_item', targetId: it.id, reason: reason.value, note: note.value.trim() || undefined });
      this.end(send);
      if (!res.ok) return this.say(explain(res));
      this.slot().replaceChildren(h('p', { class: 'lost-note' }, 'Cảm ơn bạn. Tin sẽ được xem xét.'));
      if (res.data?.autoHidden) this.host.refresh({ bypassCache: true });
    });
    this.slot().replaceChildren(h('div', { class: 'lost-form' }, reason, note, send));
  }

  begin(btn) {
    if (this.busy) return false;
    this.busy = true;
    btn.disabled = true;
    return true;
  }
  end(btn) { this.busy = false; btn.disabled = false; }

  // ---------- đăng tin ----------
  formView() {
    const d = this.draft ??= { kind: 'lost', category: 'khac', title: '', description: '', happenedOn: dayVN(), showName: true };
    const blocked = this.gate('đăng tin');
    if (blocked) return h('div', null, blocked, h('div', { class: 'lost-actions' }, this.pill('Quay lại', () => this.show('list'))));

    const kindBtns = Object.entries(KIND).map(([v, t]) => h('button', {
      type: 'button', class: `lost-chip${d.kind === v ? ' is-on' : ''}`,
      onClick: (e) => { d.kind = v; e.target.parentNode.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b === e.target)); },
    }, v === 'lost' ? 'Tôi làm mất' : 'Tôi nhặt được'));
    const cat = h('select', { 'aria-label': 'Loại đồ', onChange: (e) => { d.category = e.target.value; } },
      this.host.categories.map((c) => h('option', { value: c.id, selected: c.id === d.category }, c.name)));
    const title = h('input', { type: 'text', maxLength: 80, value: d.title, placeholder: 'Ví dụ: Ví da màu nâu', onInput: (e) => { d.title = e.target.value; } });
    const desc = h('textarea', { rows: 3, maxLength: 500, value: d.description, placeholder: 'Đặc điểm nhận dạng, nơi để lại… (không ghi số điện thoại, link)', onInput: (e) => { d.description = e.target.value; } });
    const date = h('input', { type: 'date', value: d.happenedOn, min: dayVN(-30), max: dayVN(), onChange: (e) => { d.happenedOn = e.target.value; } });
    const name = h('input', { type: 'checkbox', checked: d.showName, onChange: (e) => { d.showName = e.target.checked; } });
    this.placeText = h('p', { class: 'lost-hint' });
    this.pickBtn = this.pill('', () => this.togglePick());
    this.syncPlace();
    const submit = this.pill('Đăng tin', async () => {
      const err = this.check(d);
      if (err) return this.say(err);
      if (!this.begin(submit)) return;
      const res = await this.host.api.createLostItem({
        buildingId: this.host.buildingId, interiorId: this.place.interiorId, kind: d.kind, category: d.category,
        title: d.title.trim(), description: d.description.trim() || undefined, position: this.place.position,
        happenedOn: d.happenedOn, showName: d.showName,
      });
      this.end(submit);
      if (!res.ok) return this.say(explain(res));
      this.draft = null;
      this.place = null;
      await this.host.refresh({ bypassCache: true });
      this.show('detail', res.data.item);
      this.say('Đã đăng tin. Ghim đã xuất hiện trên model.', false);
    }, true);

    return h('div', { class: 'lost-form' },
      h('div', { class: 'lost-filter' }, kindBtns),
      this.field('Loại đồ', cat), this.field('Tiêu đề', title), this.field('Mô tả (không bắt buộc)', desc),
      this.field('Ngày xảy ra', date),
      h('div', { class: 'lost-place' }, h('strong', null, 'Vị trí trên model'), this.placeText,
        h('div', { class: 'lost-actions lost-actions--row' }, this.pickBtn, this.pill('Chỗ tôi đang đứng', () => this.stand()))),
      h('label', { class: 'lost-check' }, name, 'Hiện tên hiển thị của tôi trên tin'),
      h('div', { class: 'lost-actions' }, submit, this.pill('Hủy', () => this.show('list'))));
  }

  field(label, control) { return h('label', { class: 'lost-field' }, h('span', null, label), control); }

  check(d) {
    if (!this.place) return 'Chọn vị trí của món đồ trên model.';
    const t = d.title.trim().length;
    if (t < 3 || t > 80) return 'Tiêu đề từ 3 đến 80 ký tự.';
    if (!d.happenedOn || d.happenedOn > dayVN() || d.happenedOn < dayVN(-30)) return 'Ngày xảy ra phải trong 30 ngày gần đây.';
    return null;
  }

  syncPlace() {
    const p = this.place;
    this.placeText.textContent = this.picking ? 'Bấm vào chỗ để đồ trên model (kéo chuột vẫn xoay được).'
      : p ? `Đã chọn: ${p.interiorId ? this.host.interiorName(p.interiorId) : 'bên ngoài'} (${p.position.map((n) => n.toFixed(1)).join('; ')})`
        : 'Chưa chọn. Bấm "Chọn trên model", hoặc đi bộ tới chỗ đó rồi bấm "Chỗ tôi đang đứng".';
    this.pickBtn.textContent = this.picking ? 'Đang chọn… (bấm để hủy)' : 'Chọn trên model';
    this.pickBtn.disabled = this.host.navMode === 'walk';          // đi bộ khóa chuột vào màn hình, không bấm chọn điểm được
    this.pickBtn.title = this.pickBtn.disabled ? 'Đang ở chế độ Đi dạo: dùng "Chỗ tôi đang đứng"' : '';
  }

  togglePick() {
    if (this.picking) return this.stopPicking();
    this.picking = true;
    this.host.startPick((place) => { this.place = place; this.picking = false; this.syncPlace(); });
    this.syncPlace();
  }

  stopPicking() {
    if (!this.picking) return;
    this.picking = false;
    this.host.cancelPick();
    if (this.placeText?.isConnected) this.syncPlace();
  }

  stand() {
    this.stopPicking();
    const p = this.host.standHere();
    if (!p) return this.say('Chuyển sang chế độ Đi dạo (bảng "Xem model B1"), đứng đúng chỗ để đồ rồi bấm lại.');
    this.place = p;
    this.syncPlace();
  }

  // ---------- tin của tôi ----------
  mineView() {
    const blocked = this.gate('xem tin của bạn');
    if (blocked) return blocked;
    const mine = this.host.myItems;
    if (!mine.length) return h('p', { class: 'lost-empty' }, 'Bạn chưa đăng tin nào.');
    return h('ul', { class: 'lost-list' }, mine.map((i) => h('li', { class: 'lost-mine' },
      this.card(i, () => this.show('detail', i, 'mine')),
      h('div', { class: 'lost-mine__row' }, h('span', { class: 'lost-hint' }, `${STATUS[i.status] ?? i.status}${i.extended ? ' · đã gia hạn' : ''} · hết hạn ${showDate(i.expiresAt)}`),
        i.status === 'open' ? this.act(i, 'Đã tìm được', { resolve: true }) : null,
        i.status === 'open' && !i.extended ? this.act(i, 'Gia hạn 14 ngày', { extend: true }) : null,
        h('button', { type: 'button', class: 'lost-link lost-link--quiet', onClick: () => this.remove(i) }, 'Xóa')))));
  }

  act(item, text, patch) {
    return h('button', { type: 'button', class: 'lost-link', onClick: async (e) => {
      if (!this.begin(e.target)) return;
      const res = await this.host.api.updateLostItem(item.id, patch);
      this.end(e.target);
      if (!res.ok) return this.say(explain(res));
      await this.host.refresh({ bypassCache: true });
    } }, text);
  }

  async remove(item) {
    if (!confirm(`Xóa tin "${item.title}"? Không khôi phục được.`)) return;
    const res = await this.host.api.deleteLostItem(item.id);
    if (!res.ok) return this.say(explain(res));
    await this.host.refresh({ bypassCache: true });
  }
}
