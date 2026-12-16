import * as THREE from 'three';
import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { poiImageSrc, poiParagraphs } from './format.js';
import './info-panel.css';

const _dir = new THREE.Vector3();

/**
 * Bảng thông tin bên phải (khung .ui-panel chung, docs/UI.md mục 6.4).
 * Nghe: 'poi:click' (từ HotspotFeature), 'ui:panel' (bảng khác mở thì tự đóng).
 * Phát: 'ui:panel' {id:'info'} khi mở, 'camera:flyTo' khi bấm "Xem gần", 'feedback:open' {poiId,title} khi bấm "Góp ý về điểm này".
 * Mọi chữ gán bằng textContent (h()), không dùng innerHTML cho dữ liệu POI.
 */
export class InfoPanelFeature {
  init(ctx) {
    this.ctx = ctx;
    this.poi = null;

    const close = h('button', { type: 'button', class: 'ui-round ui-panel__close', 'aria-label': 'Đóng', onClick: () => this.close() });
    close.innerHTML = icon('close');
    this.title = h('h2');
    this.body = h('div', { class: 'ui-panel__body info-panel__body' });
    this.el = h('aside', { class: 'ui-panel info-panel', hidden: true, role: 'dialog', 'aria-label': 'Thông tin' },
      h('header', { class: 'ui-panel__head' }, this.title, close), this.body);
    // Gõ phím trong bảng không lọt xuống phím đi bộ (WASD)
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); e.stopPropagation(); });
    ctx.uiRoot.appendChild(this.el);

    this.onKey = (e) => { if (e.key === 'Escape' && this.isOpen) this.close(); };
    window.addEventListener('keydown', this.onKey);
    this.off = [
      ctx.bus.on('poi:click', (poi) => this.open(poi)),
      ctx.bus.on('ui:panel', ({ id }) => { if (id !== 'info' && this.isOpen) this.close(); }),
    ];
  }

  get isOpen() { return !this.el.hidden; }

  open(poi) {
    this.poi = poi;
    this.ctx.bus.emit('ui:panel', { id: 'info' });
    this.title.textContent = poi.title;

    const src = poiImageSrc(poi.image);
    const img = src && h('img', { class: 'info-panel__img', src, alt: poi.title, loading: 'lazy' });
    img?.addEventListener('error', () => img.remove());   // ảnh hỏng thì bỏ, không để khung trống
    const paras = poiParagraphs(poi.text);

    // replaceChildren(null) sẽ in chữ "null" → lọc bỏ phần tử không có (ảnh, nút bay)
    this.body.replaceChildren(...[
      img,
      ...(paras.length ? paras.map((p) => h('p', { class: 'info-panel__text' }, p))
        : [h('p', { class: 'ui-note' }, 'Chưa có mô tả cho điểm này.')]),
      h('div', { class: 'info-panel__actions' },
        poi.worldPosition && h('button', { type: 'button', class: 'ui-pill ui-pill--secondary ui-pill--sm', onClick: () => this.fly() }, 'Xem gần'),
        h('button', { type: 'button', class: 'ui-pill ui-pill--secondary ui-pill--sm',
          onClick: () => this.ctx.bus.emit('feedback:open', { poiId: poi.id, title: poi.title }) }, 'Góp ý về điểm này')),
    ].filter(Boolean));
    this.el.hidden = false;
    this.body.scrollTop = 0;
  }

  close() { this.el.hidden = true; this.poi = null; }

  /** Bay tới trước điểm, cách 6 m theo hướng camera đang nhìn tới, cao hơn điểm 1,6 m. */
  fly() {
    const target = this.poi?.worldPosition;
    if (!target) return;
    const cam = this.ctx.engine.camera;
    _dir.subVectors(cam.position, target).setY(0);
    if (_dir.lengthSq() < 1e-6) _dir.set(0, 0, 1);
    const position = target.clone().addScaledVector(_dir.normalize(), 6);
    position.y = target.y + 1.6;
    this.ctx.bus.emit('camera:flyTo', { position, target: target.clone() });
  }

  dispose() {
    this.off.forEach((f) => f());
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
