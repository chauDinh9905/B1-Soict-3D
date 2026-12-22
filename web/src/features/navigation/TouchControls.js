import { icon } from '../../ui/icons.js';
import { MultiTap } from '../../shared/multiTap.js';
import { readStick } from '../../shared/stick.js';

const REACH = 42;         // px: núm lệch tối đa khỏi tâm (vòng 132, núm 54)
const LOOK = 0.0055;      // rad mỗi px vuốt
const DRAG_SLOP = 4;      // px: chuột nhích quá mức này là kéo để nhìn, không phải bấm để khóa chuột
const HINT_KEY = 'b1-walk-hint';
const HINT_TIMES = 3;     // dòng gợi ý chỉ hiện vài lần đầu (docs/UI.md 5.8)
const HINT_MS = 8000;

/**
 * Điều khiển đi bộ bằng ngón tay (docs/UI.md 5.8): cần bên trái để đi, nút chạy bật/tắt, vuốt cảnh 3D để nhìn.
 * Mỗi ngón theo pointerId riêng nên vừa đi vừa nhìn được; ngón khác vẫn bấm được nút (shared/multiTap.js).
 * Chuột: giữ và kéo trên cảnh cũng để nhìn, con trỏ không bị khóa nên vẫn bấm được nút trong lúc giữ phím đi. Màn cảm ứng thì hiện ngay; máy tính có thêm màn cảm ứng
 * thì hiện từ lần chạm đầu tiên.
 */
export class TouchControls {
  /** onLook(yaw, pitch): góc cần xoay thêm (rad). */
  constructor({ canvas, uiRoot, onLook }) {
    this.canvas = canvas;
    this.onLook = onLook;
    this.move = { x: 0, y: 0 };
    this.running = false;
    this.active = false;
    this.usingTouch = false;     // lần nhấn gần nhất lên cảnh 3D là ngón tay (không khóa chuột)
    this.dragged = false;        // lần nhấn chuột gần nhất là kéo để nhìn
    this.stickId = null;
    this.lookId = null;
    this.multiTap = new MultiTap();

    this.el = document.createElement('div');
    this.el.className = 'walk-touch';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="walk-touch__stick" role="group" aria-label="Cần điều khiển: kéo để đi" data-keep-clear>
        ${['up', 'right', 'down', 'left'].map((d) => `<span class="walk-touch__arrow is-${d}">${icon('chevron', { size: 20 })}</span>`).join('')}
        <span class="walk-touch__knob"></span>
      </div>
      <button type="button" class="walk-touch__run ui-round ui-round--lg ui-glass" aria-label="Chạy" aria-pressed="false" data-keep-clear>${icon('run')}</button>
      <p class="walk-touch__hint ui-hint" hidden>Kéo cần để đi · vuốt để nhìn</p>`;
    this.stick = this.el.querySelector('.walk-touch__stick');
    this.knob = this.el.querySelector('.walk-touch__knob');
    this.runBtn = this.el.querySelector('.walk-touch__run');
    this.hint = this.el.querySelector('.walk-touch__hint');
    uiRoot.append(this.el);

    this.stick.addEventListener('pointerdown', (e) => {
      if (this.stickId !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      this.stickId = e.pointerId;
      this.stick.setPointerCapture(e.pointerId);
      this.stick.classList.add('is-held');
      this.moveStick(e);
    });
    this.stick.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickId) this.moveStick(e); });
    // lostpointercapture đến sau cả pointerup lẫn pointercancel: nhấc tay, cuộc gọi đến, vuốt về màn hình chính… đều dừng
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      this.stick.addEventListener(type, (e) => { if (e.pointerId === this.stickId) this.releaseStick(); });
    }
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());   // nhấn giữ không bật menu
    this.runBtn.addEventListener('click', () => this.setRunning(!this.running));

    this._down = (e) => {
      this.usingTouch = e.pointerType === 'touch';
      if (this.usingTouch) this.show();
      else {
        this.dragged = false;
        if (e.button !== 0 || document.pointerLockElement) return;
        this.canvas.setPointerCapture(e.pointerId);          // kéo ra ngoài cửa sổ rồi mới thả vẫn nhận được
      }
      if (this.lookId !== null) return;
      this.lookId = e.pointerId;
      this.lookMouse = !this.usingTouch;
      this.startX = e.clientX;
      this.startY = e.clientY;
      this.lookX = e.clientX;
      this.lookY = e.clientY;
    };
    this._move = (e) => {
      if (e.pointerId !== this.lookId) return;
      if (this.lookMouse && !this.dragged) {
        if (Math.hypot(e.clientX - this.startX, e.clientY - this.startY) <= DRAG_SLOP) return;
        this.dragged = true;
      }
      this.onLook((this.lookX - e.clientX) * LOOK, (this.lookY - e.clientY) * LOOK);
      this.lookX = e.clientX;
      this.lookY = e.clientY;
    };
    this._up = (e) => { if (e.pointerId === this.lookId) this.lookId = null; };
    this._hidden = () => { if (document.hidden) this.release(); };
  }

  enable() {
    if (this.active) return;
    this.active = true;
    this.multiTap.enable();
    this.canvas.addEventListener('pointerdown', this._down);
    window.addEventListener('pointermove', this._move);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
    document.addEventListener('visibilitychange', this._hidden);
    if (matchMedia('(pointer: coarse)').matches) this.show();
  }

  disable() {
    if (!this.active) return;
    this.active = false;
    this.multiTap.disable();
    this.release();
    this.setRunning(false);
    this.usingTouch = false;
    this.el.hidden = true;
    this.hideHint();
    this.canvas.removeEventListener('pointerdown', this._down);
    window.removeEventListener('pointermove', this._move);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
    document.removeEventListener('visibilitychange', this._hidden);
  }

  show() {
    if (!this.el.hidden) return;
    this.el.hidden = false;
    let seen = 0;
    try { seen = Number(localStorage.getItem(HINT_KEY)) || 0; } catch { /* trình duyệt chặn bộ nhớ: cứ hiện */ }
    if (seen >= HINT_TIMES) return;
    try { localStorage.setItem(HINT_KEY, String(seen + 1)); } catch { /* như trên */ }
    this.hint.hidden = false;
    this.hintTimer = setTimeout(() => this.hideHint(), HINT_MS);
  }

  hideHint() {
    clearTimeout(this.hintTimer);
    this.hint.hidden = true;
  }

  moveStick(e) {
    const r = this.stick.getBoundingClientRect();
    const s = readStick(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, REACH);
    this.move.x = s.x;
    this.move.y = s.y;
    this.knob.style.translate = `${s.knobX}px ${s.knobY}px`;
  }

  releaseStick() {
    this.stickId = null;
    this.move.x = this.move.y = 0;
    this.knob.style.translate = '';
    this.stick.classList.remove('is-held');
  }

  setRunning(on) {
    this.running = on;
    this.runBtn.setAttribute('aria-pressed', String(on));
  }

  /** Bỏ mọi ngón đang giữ (mở bảng, ẩn trang, sang khu vực khác). */
  release() {
    this.releaseStick();
    this.lookId = null;
  }

  dispose() {
    this.disable();
    this.el.remove();
  }
}
