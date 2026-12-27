import { h } from '../../ui/dom.js';
import { verifyGate } from '../../ui/components/VerifyGate.js';
import { icon } from '../../ui/icons.js';

const MAX_TEXT = 140;
const DAY = 86_400_000;
const REASONS = [
  ['spam', 'Spam, quảng cáo'], ['xuc_pham', 'Lời lẽ xúc phạm'], ['thong_tin_ca_nhan', 'Lộ thông tin cá nhân'],
  ['lua_dao', 'Có dấu hiệu lừa đảo'], ['khac', 'Lý do khác'],
];
const num = (n) => n.toLocaleString('vi-VN');
/** Ngày theo giờ Việt Nam, dạng YYYY-MM-DD (backend tính ngày theo giờ này). */
const dayVN = (offset = 0) => new Date(Date.now() + 7 * 3_600_000 + offset * DAY).toISOString().slice(0, 10);
const showDate = (iso) => iso.slice(0, 10).split('-').reverse().join('/');

/** Câu báo lỗi từ { ok, status, data, offline } của ApiClient. Backend đã viết sẵn tiếng Việt. */
function explain(res) {
  if (res.offline) return 'Không kết nối được máy chủ. Thử lại sau ít phút.';
  if (res.status === 429) return res.data?.error ?? 'Bạn thử quá nhiều lần, chờ một lúc rồi thử lại.';
  return res.data?.fields?.[0]?.message ?? res.data?.error ?? `Có lỗi xảy ra (mã ${res.status}).`;
}

/** Vài ngôi sao vàng bay lên từ nút vừa bấm. Không chạy khi người dùng tắt chuyển động. */
function burst(btn) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = btn.getBoundingClientRect();
  for (let i = 0; i < 7; i++) {
    const s = h('span', { class: 'via-star', 'aria-hidden': 'true' });
    s.innerHTML = icon('luck', { size: 18 });              // icon là hằng trong ui/icons.js
    s.style.left = `${r.left + r.width / 2}px`;
    s.style.top = `${r.top}px`;
    document.body.appendChild(s);
    const dx = (i - 3) * 16 + (Math.random() - 0.5) * 12;
    const dy = -50 - Math.random() * 50;
    s.animate([
      { transform: 'translate(-50%, 0) scale(.4)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(1.1) rotate(${dx * 2}deg)`, opacity: 0 },
    ], { duration: 800 + Math.random() * 300, easing: 'ease-out', fill: 'forwards' }).onfinish = () => s.remove();
  }
}

/**
 * Bảng "Xin vía": danh sách môn, một môn (lượt xin + lời chúc), lượt xin của tôi. Chỉ lo giao diện.
 * host (ViaFeature): { api, user, presets, courses, mine, details, given, load(), search(q), loadMine(), loadCourse(code), receive(code, events),
 *                      wish(body), unwish(wish), gift(body, wish, onChange), myWish(code), isMine(wish), requestLogin(), onClose() }
 */
export class ViaPanel {
  constructor(parent, host) {
    this.host = host;
    this.view = 'list';
    this.code = null;                        // môn đang xem
    this.query = '';
    this.form = null;                        // 'wish' | 'gift' | null: khung soạn đang mở
    this.showName = false;
    this.listState = null;                   // response lần tải danh sách gần nhất

    const close = h('button', { type: 'button', class: 'ui-round ui-panel__close', 'aria-label': 'Đóng', onClick: () => this.close() });
    close.innerHTML = icon('close');
    this.tabs = h('div', { class: 'via-tabs' }, this.tab('list', 'Các môn'), this.tab('mine', 'Của tôi'));
    this.note = h('p', { class: 'via-note', role: 'status', hidden: true });
    this.content = h('div');
    this.body = h('div', { class: 'ui-panel__body' }, this.note, this.content);
    this.el = h('aside', { class: 'ui-panel via', hidden: true, role: 'dialog', 'aria-label': 'Xin vía qua môn' },
      h('header', { class: 'ui-panel__head' }, h('h2', null, 'Xin vía qua môn'), close), this.tabs, this.body);
    // Gõ chữ trong bảng không được lọt xuống phím đi bộ (WASD, V…) của WalkMode.
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
      e.stopPropagation();
    });
    this.onKey = (e) => { if (e.key === 'Escape' && this.isOpen) this.close(); };
    window.addEventListener('keydown', this.onKey);
    parent.appendChild(this.el);
  }

  get isOpen() { return !this.el.hidden; }
  get detail() { return this.host.details.get(this.code); }

  tab(view, text) { return h('button', { type: 'button', 'data-view': view, onClick: () => this.show(view) }, text); }
  pill(text, onClick, kind = 'secondary') {
    return h('button', { type: 'button', class: `ui-pill ui-pill--${kind}`, onClick }, text);
  }
  link(text, onClick) { return h('button', { type: 'button', class: 'via-link', onClick }, text); }

  open() {
    this.el.hidden = false;
    this.show('list');
  }

  close() {
    this.offRealtime?.();
    this.offRealtime = null;
    this.el.hidden = true;
    this.host.onClose();
  }

  dispose() {
    this.offRealtime?.();
    window.removeEventListener('keydown', this.onKey);
    clearTimeout(this.typing);
    this.el.remove();
  }

  say(text, bad = true) {
    this.note.textContent = text;
    this.note.hidden = !text;
    this.note.classList.toggle('is-bad', bad);
    if (text) this.body.scrollTop = 0;
  }

  show(view, code = null) {
    this.offRealtime?.();
    this.offRealtime = null;
    this.view = view;
    this.code = code;
    if (view === 'course' && code) this.offRealtime = this.host.ctx.realtime.subscribe(`luck:${code}`, (events) => {
      this.host.receive(code, events);
      this.refresh();
    });
    this.form = null;
    this.say('');
    this.render();
    this.body.scrollTop = 0;
  }

  /** Dữ liệu ngoài đổi (đăng nhập / xuất, cho vía). Đang soạn thì không vẽ lại, kẻo mất chữ. */
  refresh() {
    if (!this.isOpen || this.form || this.content.querySelector('.via-box select')) return;   // select: đang chọn lý do báo cáo
    this.render();
  }

  /** Vừa nối lại websocket: tải lại môn đang xem để lấy các thay đổi đã lỡ. */
  async reload() {
    const { code } = this;
    if (!this.isOpen || this.view !== 'course') return;
    await this.host.loadCourse(code);
    if (this.view === 'course' && this.code === code) this.refresh();
  }

  render() {
    this.tabs.hidden = this.view === 'course';
    this.tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.view === this.view));
    const views = { list: () => this.listView(), mine: () => this.mineView(), course: () => this.courseView() };
    this.content.replaceChildren(views[this.view]());
  }

  /** Chặn xin / cho vía / báo cáo khi chưa đăng nhập hoặc chưa xác thực email; null = được phép. */
  gate(what) {
    const u = this.host.user;
    if (u?.emailVerified) return null;
    return h('div', { class: 'via-box' }, ...(u
      ? verifyGate({ what, api: this.host.api, auth: this.host.ctx.auth, button: (label, action) => this.pill(label, action) })
      : [h('p', null, `Đăng nhập để ${what}.`), this.pill('Đăng nhập', () => this.host.requestLogin())]));
  }

  // ---------- danh sách môn ----------
  listView() {
    this.results = h('div');
    this.fillResults();
    return h('div', null,
      h('input', {
        type: 'search', class: 'via-input', value: this.query, maxLength: 60, placeholder: 'Tìm mã hoặc tên môn', 'aria-label': 'Tìm môn',
        onInput: (e) => {
          this.query = e.target.value.trim();
          clearTimeout(this.typing);
          this.typing = setTimeout(() => this.host.search(this.query), 250);
        },
      }), this.results);
  }

  setList(res) {
    this.listState = res;
    if (this.isOpen && this.view === 'list') this.fillResults();     // chỉ thay kết quả, ô tìm giữ con trỏ
  }

  fillResults() {
    const res = this.listState;
    const { courses } = this.host;
    if (!res) return this.results.replaceChildren(h('p', { class: 'ui-note via-empty' }, 'Đang tải…'));
    if (!res.ok) {
      return this.results.replaceChildren(h('div', { class: 'via-box via-empty' }, h('p', null, explain(res)),
        this.pill('Thử lại', () => this.host.load())));
    }
    if (!courses.length) return this.results.replaceChildren(h('p', { class: 'ui-note via-empty' }, 'Không có môn nào khớp.'));
    this.results.replaceChildren(h('ul', { class: 'via-list' }, courses.map((c) => h('li', null, this.courseRow(c)))));
  }

  courseRow(c) {
    return h('button', { type: 'button', class: 'via-course', onClick: () => this.openCourse(c.code) },
      h('span', { class: 'via-course__name' }, h('strong', null, c.name),
        h('span', { class: 'ui-note' }, `${c.code} · ${num(c.luckCount)} vía đã cho`)),
      h('span', { class: 'via-course__count' }, h('span', { class: 'ui-count' }, num(c.wishCount)), h('span', { class: 'ui-note' }, 'đang xin')));
  }

  // ---------- một môn ----------
  async openCourse(code) {
    this.show('course', code);
    const res = await this.host.loadCourse(code);
    if (this.view !== 'course' || this.code !== code || this.form) return;
    if (!res.ok) this.say(explain(res));
    this.render();
  }

  courseView() {
    const d = this.detail;
    const back = this.link('‹ Các môn', () => this.show('list'));
    if (!d) return h('div', null, back, this.note.hidden ? h('p', { class: 'ui-note' }, 'Đang tải…') : null);
    const { course } = d;
    // Vừa xin xong rồi tải lại trang: cache HTTP chưa có lượt của mình, lấy từ danh sách "của tôi" (không cache) bù vào.
    const own = this.host.myWish(course.code);
    const missing = own && !own.hidden && !d.wishes.some((w) => w.id === own.id);
    const wishes = missing ? [own, ...d.wishes] : d.wishes;
    return h('div', { class: 'via-detail' }, back,
      h('div', null, h('h3', { class: 'via-title' }, course.name),
        h('p', { class: 'ui-note' }, `${course.code} · ${course.credits} tín chỉ · ${course.unit}`)),
      h('p', { class: 'via-sums' },
        h('span', null, h('span', { class: 'ui-count' }, num(Math.max(course.wishCount, wishes.length))), ' đang xin vía'),
        h('span', null, h('span', { class: 'ui-count' }, num(course.luckCount)), ' vía đã cho')),
      this.form ? this.composeBox(course) : this.actions(course),
      h('h4', { class: 'via-h' }, 'Đang xin vía'),
      wishes.length
        ? h('ul', { class: 'via-list' }, wishes.map((w) => this.wishItem(w)))
        : h('p', { class: 'ui-note' }, 'Chưa có ai xin vía môn này.'),
      d.gifts.length ? h('h4', { class: 'via-h' }, 'Lời chúc mới') : null,
      d.gifts.length ? h('ul', { class: 'via-list' }, d.gifts.map((g) => this.giftItem(g))) : null);
  }

  actions(course) {
    const mine = this.host.myWish(course.code);
    return h('div', { class: 'via-actions' },
      mine
        ? h('div', { class: 'via-box' },
          h('p', null, mine.hidden ? 'Lượt xin của bạn đang bị ẩn chờ duyệt.' : 'Bạn đã xin vía môn này.'), this.unwishBtn(mine))
        : this.pill('Xin vía môn này', () => this.compose('wish'), 'primary'),
      this.pill('Cho cả môn vía', () => this.compose('gift')));
  }

  compose(kind) {
    this.say('');
    this.form = kind;
    this.render();
  }

  endCompose() {
    this.form = null;
    this.say('');
    this.render();
  }

  /** Khung soạn lời xin vía / lời chúc cả môn: chọn một câu mẫu hoặc tự viết. */
  composeBox(course) {
    const kind = this.form;
    const cancel = this.pill('Hủy', () => this.endCompose());
    const blocked = this.gate(kind === 'wish' ? 'xin vía' : 'cho vía');
    if (blocked) return h('div', { class: 'via-actions' }, blocked, cancel);

    let preset = this.host.presets[kind][0]?.id ?? null;
    const text = h('input', { type: 'text', class: 'via-input', maxLength: MAX_TEXT, placeholder: 'Hoặc tự viết', 'aria-label': 'Tự viết' });
    const chips = this.host.presets[kind].map((p) => h('button', {
      type: 'button', class: 'via-chip', 'data-id': p.id,
      onClick: () => {
        preset = p.id;
        text.value = '';
        sync();
      },
    }, p.text));
    const sync = () => chips.forEach((c) => {
      const on = Number(c.dataset.id) === preset;
      c.classList.toggle('is-on', on);
      c.setAttribute('aria-pressed', String(on));
    });
    text.addEventListener('input', () => {
      if (text.value.trim()) preset = null;
      sync();
    });
    sync();
    const date = kind === 'wish' ? h('input', { type: 'date', class: 'via-input', min: dayVN(), max: dayVN(120) }) : null;
    const send = this.pill(kind === 'wish' ? 'Gửi lời xin' : 'Gửi lời chúc', async () => {
      const message = text.value.trim();
      if (!preset && [...message].length < 2) return this.say('Chọn một câu mẫu hoặc tự viết ít nhất 2 ký tự.');
      const body = { courseCode: course.code, showName: this.showName, ...(preset ? { presetId: preset } : { message }) };
      if (date?.value) body.examDate = date.value;
      send.disabled = true;
      this.say('');
      const res = kind === 'wish' ? await this.host.wish(body) : await this.host.gift(body, null, () => {});
      send.disabled = false;
      const here = send.isConnected;                                  // false: đã rời khung soạn trong lúc chờ
      if (!res.ok) {
        if (res.data?.code === 'ALREADY_WISHED') {                    // đã xin từ máy khác: tải lại để hiện nút Rút lại
          if (here) this.endCompose();
          this.host.loadMine();
        }
        if (here) this.say(explain(res));
        return;
      }
      if (!here) { this.refresh(); return; }
      burst(send);
      this.endCompose();
      this.say(kind === 'wish' ? 'Đã gửi lời xin vía.' : 'Đã gửi lời chúc cho cả môn.', false);
    }, 'primary');

    return h('div', { class: 'via-box' },
      h('div', { class: 'via-chips' }, chips), text,
      date ? h('label', { class: 'via-field' }, h('span', { class: 'ui-note' }, 'Ngày thi (không bắt buộc)'), date) : null,
      h('label', { class: 'via-check' },
        h('input', { type: 'checkbox', checked: this.showName, onChange: (e) => { this.showName = e.target.checked; } }),
        'Hiện tên của tôi'),
      h('p', { class: 'ui-note' }, 'Đừng ghi số điện thoại hay link: hệ thống sẽ từ chối.'),
      h('div', { class: 'via-actions' }, send, cancel));
  }

  wishItem(w) {
    const given = this.host.given.has(w.id);
    const meta = [w.author ?? 'Ẩn danh', w.examDate ? `thi ${showDate(w.examDate)}` : null, `${num(w.luckReceived)} vía`]
      .filter(Boolean).join(' · ');
    const give = h('button', { type: 'button', class: 'ui-pill ui-pill--secondary ui-pill--sm', disabled: given, onClick: () => this.quickGift(w, give) },
      given ? 'Đã cho' : 'Cho vía');
    const own = this.host.isMine(w);
    return h('li', { class: 'via-item' },
      h('div', { class: 'via-item__row' },
        h('div', null, h('p', { class: 'via-text' }, w.message), h('p', { class: 'ui-note' }, meta)),
        own ? h('span', { class: 'via-own' }, 'Của bạn') : give),
      own ? null : this.reportBox('luck_wish', w.id));
  }

  giftItem(g) {
    return h('li', { class: 'via-item' }, h('p', { class: 'via-text' }, g.message), h('p', { class: 'ui-note' }, g.author ?? 'Ẩn danh'),
      this.reportBox('luck_gift', g.id));
  }

  /** Một chạm: gửi câu chúc mẫu ngẫu nhiên, ẩn danh. Số nhảy ngay, server từ chối thì tự trả lại. */
  async quickGift(wish, btn) {
    const u = this.host.user;
    if (!u?.emailVerified) return this.say(u ? 'Cần xác thực email trước khi cho vía.' : 'Đăng nhập để cho vía.');
    const list = this.host.presets.gift;
    if (!list.length) return this.say('Chưa tải được câu chúc mẫu. Đóng bảng rồi mở lại.');
    const { code } = this;
    const here = () => this.view === 'course' && this.code === code;
    const presetId = list[Math.floor(Math.random() * list.length)].id;
    burst(btn);
    this.say('');
    const res = await this.host.gift({ courseCode: code, wishId: wish.id, presetId, showName: false }, wish, () => { if (here()) this.refresh(); });
    if (!res.ok && here()) this.say(explain(res));
  }

  unwishBtn(wish) {
    const b = this.link('Rút lại lượt xin', async () => {
      if (!confirm('Rút lại lượt xin vía này? Vía đã nhận cho lượt này sẽ mất.')) return;
      b.disabled = true;
      const res = await this.host.unwish(wish);
      b.disabled = false;
      if (!res.ok) return this.say(explain(res));
      this.refresh();
      this.say('Đã rút lại lượt xin.', false);
    });
    return b;
  }

  reportBox(targetType, targetId) {
    const slot = h('div');
    const toggle = h('button', { type: 'button', class: 'via-link via-link--quiet', onClick: () => {
      if (slot.childElementCount) return slot.replaceChildren();
      const blocked = this.gate('báo cáo');
      if (blocked) return slot.replaceChildren(blocked);
      const reason = h('select', { class: 'via-input', 'aria-label': 'Lý do' }, REASONS.map(([v, t]) => h('option', { value: v }, t)));
      const send = h('button', { type: 'button', class: 'ui-pill ui-pill--secondary ui-pill--sm', onClick: async () => {
        send.disabled = true;
        const res = await this.host.api.report({ targetType, targetId, reason: reason.value });
        slot.replaceChildren(h('p', { class: 'ui-note' }, res.ok ? 'Cảm ơn bạn, nội dung sẽ được xem xét.' : explain(res)));
      } }, 'Gửi báo cáo');
      slot.replaceChildren(h('div', { class: 'via-box' }, reason, send));
    } }, 'Báo cáo');
    return h('div', null, toggle, slot);
  }

  // ---------- của tôi ----------
  mineView() {
    const blocked = this.gate('xem lượt xin của bạn');
    if (blocked) return blocked;
    const { mine } = this.host;
    if (!mine.length) return h('p', { class: 'ui-note' }, 'Bạn chưa xin vía môn nào.');
    return h('ul', { class: 'via-list' }, mine.map((w) => {
      const state = w.hidden ? 'đang bị ẩn' : w.expired ? 'đã hết hạn' : `còn đến ${showDate(w.expiresAt)}`;
      return h('li', { class: 'via-item' },
        h('button', { type: 'button', class: 'via-open', onClick: () => this.openCourse(w.courseCode) },
          h('strong', null, w.courseName ?? w.courseCode), h('span', { class: 'via-text' }, w.message),
          h('span', { class: 'ui-note' }, `${num(w.luckReceived)} vía đã nhận · ${state}`)),
        this.unwishBtn(w));
    }));
  }
}
