import { icon } from '../icons.js';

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
    setLabel(t) { text.textContent = t; },
    remove() { el.remove(); if (!bar.childElementCount) bar.remove(); },
  };
}
