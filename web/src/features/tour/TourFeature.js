import * as THREE from 'three';
import { h } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { addFunc } from '../../ui/components/FuncBar.js';
import { TOUR_STOPS, nextStop } from './stops.js';
import './tour.css';

const DWELL = 8;          // giây dừng ở mỗi điểm (tính cả lúc bay tới, bay mất khoảng 1 giây)

const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Raycaster();

/**
 * Tour tự động: bay lần lượt qua các camera Cam_* trong TOUR_STOPS (stops.js), mỗi điểm có chú thích.
 * Khối bên trong (sảnh, tầng 2–3, giảng đường) được nạp trước qua AreaLoader; nạp lỗi thì bỏ qua điểm đó.
 * Người xem tự kéo/cuộn cảnh hoặc mở bảng khác → tạm dừng; chuyển sang Đi bộ hoặc Esc → kết thúc.
 * Nghe: 'world:ready', 'nav:modeChanged', 'ui:panel'. Phát: 'ui:panel' {id:'tour'}, 'nav:mode', 'camera:flyTo'.
 */
export class TourFeature {
  init(ctx) {
    this.ctx = ctx;
    this.building = null;
    this.active = false;
    this.paused = false;
    this.loading = false;
    this.i = -1;
    this.t = 0;
    this.token = 0;          // chặn kết quả nạp khối của bước cũ khi người xem đã bấm sang bước khác
    this.failed = new Set();

    this.btn = addFunc(ctx.uiRoot, { icon: 'orbit', label: 'Tour', order: 5, onClick: () => (this.active ? this.stop() : this.start()) });
    this.btn.el.hidden = true;

    this.stepEl = h('span', { class: 'tour__step' });
    this.titleEl = h('h2', { class: 'tour__title' });
    this.textEl = h('p', { class: 'tour__text' });
    this.bar = h('span', { class: 'tour__bar' });
    this.pauseBtn = h('button', { type: 'button', class: 'tour__btn', onClick: () => this.setPaused(!this.paused) });
    const close = h('button', { type: 'button', class: 'tour__btn', 'aria-label': 'Kết thúc tour', onClick: () => this.stop() });
    close.innerHTML = icon('close');
    this.el = h('section', { class: 'tour', 'data-keep-clear': '', hidden: true, 'aria-live': 'polite', 'aria-label': 'Tour tự động' },
      h('div', { class: 'tour__head' }, this.stepEl, close),
      this.titleEl, this.textEl,
      h('div', { class: 'tour__progress' }, this.bar),
      h('div', { class: 'tour__controls' },
        h('button', { type: 'button', class: 'tour__btn', onClick: () => this.advance(-1) }, '‹ Trước'),
        this.pauseBtn,
        h('button', { type: 'button', class: 'tour__btn', onClick: () => this.advance(1) }, 'Sau ›')));
    ctx.uiRoot.appendChild(this.el);

    // Người xem tự điều khiển cảnh → tạm dừng (không kết thúc, bấm Tiếp để đi tiếp)
    const dom = ctx.engine.renderer.domElement;
    this.onUser = () => { if (this.active && !this.paused) this.setPaused(true, 'Đã tạm dừng vì bạn đang tự xem. Bấm Tiếp để đi tiếp.'); };
    dom.addEventListener('pointerdown', this.onUser);
    dom.addEventListener('wheel', this.onUser, { passive: true });
    this.onKey = (e) => { if (e.key === 'Escape' && this.active) this.stop(); };
    window.addEventListener('keydown', this.onKey);

    this.off = [
      ctx.bus.on('world:ready', (world) => {
        this.building = [...world.buildings.values()][0] ?? null;
        this.btn.el.hidden = !this.building;
      }),
      ctx.bus.on('nav:modeChanged', (m) => { if (m === 'walk' && this.active) this.stop(); }),
      ctx.bus.on('ui:panel', ({ id }) => { if (id !== 'tour' && this.active && !this.paused) this.setPaused(true); }),
    ];
  }

  get loader() { return this.ctx.world.areaLoaders?.get(this.building?.id); }

  usable(stop) {
    return !this.failed.has(stop.cam) && (!!this.building?.cameras[stop.cam] || !!stop.area);
  }

  start() {
    if (!this.building) return;
    this.ctx.bus.emit('ui:panel', { id: 'tour' });
    this.ctx.bus.emit('nav:mode', 'orbit');
    this.active = true;
    this.failed.clear();
    this.el.hidden = false;
    this.btn.setActive(true);
    // Nạp sẵn các khối bên trong ở nền để tới lượt không phải chờ (một nhóm gồm sảnh, tầng 2–3, giảng đường)
    const first = TOUR_STOPS.find((s) => s.area);
    if (first) this.loader?.ensureGroup(first.area).catch(() => {});
    this.setPaused(false);
    const i = nextStop(TOUR_STOPS, -1, 1, (s) => this.usable(s));
    if (i < 0) { this.stop(); return; }
    this.go(i);
  }

  async go(i) {
    const stop = TOUR_STOPS[i];
    const token = ++this.token;
    this.i = i;
    this.t = 0;
    this.bar.style.width = '0%';
    this.stepEl.textContent = `Điểm ${i + 1}/${TOUR_STOPS.length}`;
    this.titleEl.textContent = stop.title;
    this.textEl.textContent = stop.text;

    if (!this.building.cameras[stop.cam] && stop.area) {
      this.loading = true;
      this.textEl.textContent = 'Đang tải khu vực này…';
      try { await this.loader?.ensureGroup(stop.area); } catch { /* bỏ qua điểm này bên dưới */ }
      if (token !== this.token) return;            // người xem đã chuyển bước / dừng tour trong lúc chờ
      this.loading = false;
      this.textEl.textContent = stop.text;
    }
    const pose = this.pose(stop.cam);
    if (!pose) { this.failed.add(stop.cam); this.advance(1); return; }
    this.ctx.bus.emit('camera:flyTo', pose);
  }

  /** Vị trí + điểm nhìn của một camera Blender (giống ViewerFeature.goTo; feature không import nhau). */
  pose(name) {
    const cam = this.building.cameras[name];
    if (!cam) return null;
    cam.updateWorldMatrix(true, false);
    cam.getWorldPosition(_pos);
    cam.getWorldDirection(_dir);
    _ray.set(_pos, _dir);
    const hit = _ray.intersectObject(this.building.root, true).find((x) => x.object.isMesh && x.object.visible);
    const dist = hit ? Math.max(2, hit.distance) : 30;
    return { position: _pos.clone(), target: _pos.clone().addScaledVector(_dir, dist) };
  }

  advance(step) {
    if (!this.active) return;
    const j = nextStop(TOUR_STOPS, this.i, step, (s) => this.usable(s));
    if (j >= 0) { this.go(j); return; }
    if (step > 0) this.stop();                     // hết tour
  }

  setPaused(paused, message) {
    this.paused = paused;
    this.el.classList.toggle('is-paused', paused);
    this.pauseBtn.textContent = paused ? 'Tiếp ▶' : 'Tạm dừng';
    if (message) this.textEl.textContent = message;
    else if (!paused && this.i >= 0 && !this.loading) this.textEl.textContent = TOUR_STOPS[this.i].text;
    if (!paused) this.ctx.bus.emit('nav:mode', 'orbit');
  }

  update(dt) {
    if (!this.active || this.paused || this.loading) return;
    this.t += dt;
    this.bar.style.width = `${Math.min(100, (this.t / DWELL) * 100)}%`;
    if (this.t >= DWELL) this.advance(1);
  }

  stop() {
    this.active = false;
    this.paused = false;
    this.loading = false;
    this.token++;
    this.i = -1;
    this.el.hidden = true;
    this.el.classList.remove('is-paused');
    this.btn.setActive(false);
  }

  dispose() {
    this.off.forEach((f) => f());
    const dom = this.ctx.engine.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onUser);
    dom.removeEventListener('wheel', this.onUser);
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
    this.btn.remove();
  }
}
