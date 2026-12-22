import { icon } from '../icons.js';

/**
 * Nút gom "Chức năng": chỉ hiện khi đi dạo ở màn ngang thấp (điều kiện nằm trong features/navigation/walk.css), để hàng nút
 * không che chân nhân vật. Chạm thì bung hàng nút; chọn một chức năng hoặc chạm ra ngoài thì gom lại.
 */
const MORE = 'Chức năng';

function createMore(bar) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'ui-nav__item ui-funcs__more';
  el.dataset.keepClear = '';
  const ring = document.createElement('span');
  ring.className = 'ui-nav__ring';
  const text = document.createElement('span');
  el.append(ring, text);
  let status = null;                       // vd. đồng hồ Cùng học đang chạy: vẫn thấy khi hàng nút đã gom
  const setOpen = (open) => {
    bar.classList.toggle('is-open', open);
    el.setAttribute('aria-expanded', String(open));
    ring.innerHTML = icon(open ? 'close' : 'grid');
    text.textContent = open ? 'Đóng' : status ?? MORE;
  };
  const isOpen = () => bar.classList.contains('is-open');
  bar.addEventListener('click', (e) => {
    const item = e.target.closest('.ui-nav__item');
    if (item) setOpen(item === el && !isOpen());
  });
  const outside = (e) => { if (isOpen() && !bar.contains(e.target) && !e.target.closest?.('.walk-touch')) setOpen(false); };
  document.addEventListener('pointerdown', outside);
  setOpen(false);
  bar.appendChild(el);
  return {
    setStatus(t) { status = t; setOpen(isOpen()); },
    dispose() { document.removeEventListener('pointerdown', outside); },
  };
}
const mores = new WeakMap();               // hàng nút -> nút gom của nó

/**
 * Hàng icon mở chức năng (Xin vía, Cùng học, Thất lạc…). Máy tính: hàng ngang ở đáy (docs/UI.md 5.3);
 * điện thoại: cột bên phải (5.6). Mọi feature dùng chung MỘT hàng: ai gọi trước thì tạo, `order` quyết định thứ tự.
 *
 *   this.btn = addFunc(ctx.uiRoot, { icon: 'luck', label: 'Xin vía', order: 20, onClick: () => this.open() });
 *   this.btn.setActive(true);  this.btn.setLabel('24:59');  this.btn.remove();
 */
export function addFunc(uiRoot, { icon: name, label, onClick, order = 0 }) {
  let bar = uiRoot.querySelector(':scope > .ui-funcs');
  if (!bar) {
    bar = document.createElement('nav');
    bar.className = 'ui-nav ui-funcs';
    bar.setAttribute('aria-label', 'Chức năng');
    uiRoot.appendChild(bar);
    mores.set(bar, createMore(bar));
  }
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'ui-nav__item';
  el.dataset.keepClear = '';
  el.style.order = order;
  el.setAttribute('aria-pressed', 'false');
  el.innerHTML = `<span class="ui-nav__ring">${icon(name)}</span>`;   // icon là hằng trong ui/icons.js
  const text = document.createElement('span');
  text.textContent = label;
  el.append(text);
  el.addEventListener('click', onClick);
  bar.appendChild(el);
  return {
    el,
    setActive(on) { el.classList.toggle('is-active', on); el.setAttribute('aria-pressed', String(on)); },
    setLabel(t) { text.textContent = t; mores.get(bar)?.setStatus(t === label ? null : t); },
    remove() { el.remove(); if (bar.childElementCount === 1) { mores.get(bar)?.dispose(); bar.remove(); } }   // chỉ còn nút gom,
  };
}
