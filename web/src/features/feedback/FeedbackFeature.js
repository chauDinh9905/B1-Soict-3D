import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { addFunc } from '../../ui/components/FuncBar.js';
import { feedbackOutcome, FEEDBACK_MAX, NAME_MAX } from './outcome.js';
import './feedback.css';

/**
 * Góp ý (docs/API.md – POST /feedback): nút "Góp ý" ở hàng chức năng mở bảng form nhỏ.
 * Ai cũng gửi được, không cần đăng nhập; đã đăng nhập thì backend tự gắn với tài khoản và form điền sẵn tên.
 * Nghe: 'feedback:open' {poiId, title} (bảng thông tin: "Góp ý về điểm này"), 'auth:changed', 'ui:panel'.
 * Phát: 'ui:panel' {id:'feedback'} khi mở.
 */
export class FeedbackFeature {
  init(ctx) {
    this.ctx = ctx;
    this.user = null;
    this.poi = null;        // { poiId, title } khi góp ý về một điểm
    this.sending = false;

    this.btn = addFunc(ctx.uiRoot, { icon: 'message', label: 'Góp ý', order: 40, onClick: () => this.toggle() });

    const close = h('button', { type: 'button', class: 'ui-round ui-panel__close', 'aria-label': 'Đóng', onClick: () => this.close() });
    close.innerHTML = icon('close');
    this.note = h('p', { class: 'feedback-note', role: 'status', hidden: true });
    this.about = h('div', { class: 'feedback-about', hidden: true });
    this.name = h('input', { type: 'text', name: 'name', maxLength: NAME_MAX, autocomplete: 'nickname', placeholder: 'Để trống nếu muốn ẩn danh' });
    this.message = h('textarea', { name: 'message', maxLength: FEEDBACK_MAX, rows: 6, required: true,
      placeholder: 'Bạn thấy chỗ nào chưa đúng, khó dùng, hay muốn thêm gì?', onInput: () => this.count() });
    this.counter = h('span', { class: 'feedback-count' });
    this.submit = h('button', { type: 'submit', class: 'ui-pill ui-pill--primary' }, 'Gửi góp ý');
    this.form = h('form', { class: 'feedback-form', onSubmit: (e) => this.send(e) },
      this.about,
      h('label', { class: 'feedback-field' }, 'Tên của bạn (không bắt buộc)', this.name),
      h('label', { class: 'feedback-field' }, h('span', { class: 'feedback-label' }, 'Nội dung', this.counter), this.message),
      this.submit);
    this.again = h('button', { type: 'button', class: 'ui-pill ui-pill--secondary ui-pill--sm', hidden: true,
      onClick: () => this.reset() }, 'Gửi góp ý khác');

    this.el = h('aside', { class: 'ui-panel feedback', hidden: true, role: 'dialog', 'aria-label': 'Góp ý' },
      h('header', { class: 'ui-panel__head' }, h('h2', null, 'Góp ý'), close),
      h('div', { class: 'ui-panel__body' }, this.note, this.form, this.again));
    // Gõ phím trong form không lọt xuống phím đi bộ (WASD)
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); e.stopPropagation(); });
    ctx.uiRoot.appendChild(this.el);
    this.count();

    this.onKey = (e) => { if (e.key === 'Escape' && this.isOpen) this.close(); };
    window.addEventListener('keydown', this.onKey);
    this.off = [
      ctx.bus.on('feedback:open', (poi) => this.open(poi)),
      ctx.bus.on('auth:changed', (user) => {
        this.user = user;
        if (user?.displayName && !this.name.value) this.name.value = user.displayName;
      }),
      ctx.bus.on('ui:panel', ({ id }) => { if (id !== 'feedback' && this.isOpen) this.close(); }),
    ];
  }

  get isOpen() { return !this.el.hidden; }

  toggle() { if (this.isOpen) this.close(); else this.open(); }

  open(poi = null) {
    this.ctx.bus.emit('ui:panel', { id: 'feedback' });
    if (poi?.poiId) this.setAbout(poi);
    if (!this.form.hidden) this.say('', null);    // bỏ thông báo cũ của lần gửi trước
    if (!this.ctx.api.online) this.say('Máy chủ đang tạm nghỉ: bạn vẫn viết được, khi gửi hệ thống sẽ thử kết nối lại.', false);
    this.el.hidden = false;
    this.btn.setActive(true);
    if (!this.form.hidden) this.message.focus({ preventScroll: true });
  }

  close() {
    this.el.hidden = true;
    this.btn.setActive(false);
  }

  setAbout(poi) {
    this.poi = poi?.poiId ? poi : null;
    if (!this.poi) { this.about.hidden = true; this.about.replaceChildren(); return; }
    this.about.replaceChildren(
      h('span', null, 'Về điểm: ', h('strong', null, poi.title || poi.poiId)),
      h('button', { type: 'button', class: 'feedback-about__clear', onClick: () => this.setAbout(null) }, 'Bỏ chọn'));
    this.about.hidden = false;
  }

  count() { this.counter.textContent = `${this.message.value.length}/${FEEDBACK_MAX}`; }

  say(text, ok) {
    this.note.textContent = text;
    this.note.classList.toggle('is-ok', ok === true);
    this.note.classList.toggle('is-bad', ok === false);
    this.note.hidden = !text;
  }

  async send(e) {
    e.preventDefault();
    if (this.sending) return;
    const message = this.message.value.trim();
    if (!message) { this.say('Bạn chưa viết nội dung góp ý.', false); this.message.focus(); return; }
    this.sending = true;
    this.submit.disabled = true;
    this.submit.textContent = 'Đang gửi…';
    const result = await this.ctx.api.sendFeedback({
      name: this.name.value.trim() || undefined,
      message,
      poiId: this.poi?.poiId || undefined,
    });
    this.sending = false;
    this.submit.disabled = false;
    this.submit.textContent = 'Gửi góp ý';
    const out = feedbackOutcome(result);
    this.say(out.text, out.ok);
    if (out.ok) {                     // thành công: ẩn form, giữ tên cho lần sau, xóa nội dung
      this.form.hidden = true;
      this.again.hidden = false;
      this.message.value = '';
      this.setAbout(null);
      this.count();
    }
  }

  reset() {
    this.say('', null);
    this.form.hidden = false;
    this.again.hidden = true;
    this.message.focus({ preventScroll: true });
  }

  dispose() {
    this.off.forEach((f) => f());
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
    this.btn.remove();
  }
}
