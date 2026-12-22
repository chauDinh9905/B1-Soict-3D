/**
 * Trình duyệt điện thoại không tạo `click` khi đang có ngón khác trên màn hình: giữ cần để đi thì mọi nút đều không ăn.
 * Lớp này nghe pointer events và tự bấm nút cho những lần chạm đó. Chạm một ngón vẫn để trình duyệt lo như thường.
 * Gọi enable() khi vào chế độ dùng nhiều ngón, disable() khi ra.
 */
const SLOP = 14;          // px: ngón nhích quá mức này là vuốt, không phải bấm
const DEDUPE_MS = 600;    // trình duyệt nào vẫn tạo click thì bỏ click đó, khỏi bấm hai lần

export class MultiTap {
  constructor(doc = document) {
    this.doc = doc;
    this.touches = new Map();       // pointerId -> { button, x, y, multi }
    this.last = null;
    this._down = (e) => {
      if (e.pointerType !== 'touch') return;
      if (e.isPrimary) this.touches.clear();        // ngón đầu tiên của lượt chạm mới: bỏ dữ liệu sót lại
      this.touches.set(e.pointerId, { button: e.target.closest?.('button') ?? null, x: e.clientX, y: e.clientY, multi: false });
      if (this.touches.size > 1) for (const t of this.touches.values()) t.multi = true;
    };
    this._up = (e) => {
      const t = this.touches.get(e.pointerId);
      this.touches.delete(e.pointerId);
      if (!t?.multi || !t.button || t.button.disabled || Math.hypot(e.clientX - t.x, e.clientY - t.y) > SLOP) return;
      this.last = { button: t.button, at: e.timeStamp };
      t.button.click();
    };
    this._cancel = (e) => this.touches.delete(e.pointerId);
    this._click = (e) => {
      if (!e.isTrusted || !this.last || e.timeStamp - this.last.at > DEDUPE_MS || !this.last.button.contains(e.target)) return;
      this.last = null;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
  }

  enable() {
    this.doc.addEventListener('pointerdown', this._down, true);
    this.doc.addEventListener('pointerup', this._up, true);
    this.doc.addEventListener('pointercancel', this._cancel, true);
    this.doc.addEventListener('click', this._click, true);
  }

  disable() {
    this.doc.removeEventListener('pointerdown', this._down, true);
    this.doc.removeEventListener('pointerup', this._up, true);
    this.doc.removeEventListener('pointercancel', this._cancel, true);
    this.doc.removeEventListener('click', this._click, true);
    this.touches.clear();
    this.last = null;
  }
}
