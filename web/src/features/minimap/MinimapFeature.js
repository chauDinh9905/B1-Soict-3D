import * as THREE from 'three';
import { h } from '../../ui/dom.js';
import { makeFrame, worldToMap, mapToWorld, headingDeg } from './mapMath.js';
import './minimap.css';

const MAP_PX = 256;          // độ phân giải ảnh nền bản đồ
const MARGIN = 25;           // nới khung quanh tòa nhà (m)
const FLY_DISTANCE = 22;     // bấm bản đồ: camera lùi cách điểm này (m)… – đủ gần để chấm trên bản đồ
const FLY_HEIGHT = 32;       // …và cao hơn điểm này (m)                     nằm sát chỗ vừa bấm

const _dir = new THREE.Vector3();
const _box = new THREE.Box3();

/**
 * Bản đồ nhỏ: máy tính ở góc phải dưới; điện thoại là nút "Bản đồ" dưới logo, thu gọn sẵn, chạm để mở.
 *  - Ảnh nền: chụp cảnh từ trên xuống bằng camera trực giao NGAY LÚC CHẠY (không cần Cam_Top từ Blender),
 *    chụp trong update() – tức trong vòng lặp vẽ, trước khung hình chính – nên không bị nháy hình.
 *  - Chấm vàng có mũi tên = vị trí và hướng nhìn của camera. Bắc ở trên.
 *  - Chấm đỏ = người thật đang đi dạo (PeopleFeature); huy hiệu trên nút "Bản đồ" = số người đó, thấy cả khi thu gọn.
 *  - Chế độ Xoay quanh: bấm lên bản đồ để bay tới chỗ đó. Chế độ Đi bộ: chỉ xem (tránh dịch chuyển lên mái nhà).
 * Nghe: 'building:loaded', 'nav:modeChanged', 'theme:changed'. Phát: 'camera:flyTo', 'people:list'.
 */
export class MinimapFeature {
  init(ctx) {
    this.ctx = ctx;
    this.frame = null;
    this.groundY = 0;
    this.needShot = false;
    this.mode = 'orbit';
    this.collapsed = false;

    this.canvas = h('canvas', { class: 'minimap__map', width: MAP_PX, height: MAP_PX, 'aria-hidden': 'true' });
    this.dot = h('span', { class: 'minimap__dot' }, h('span', { class: 'minimap__arrow' }));
    this.others = h('div', { class: 'minimap__others', 'aria-hidden': 'true' });
    this.stage = h('div', { class: 'minimap__stage', title: 'Bấm để bay tới chỗ này', onClick: (e) => this.click(e) },
      this.canvas, this.others, this.dot, h('span', { class: 'minimap__north', 'aria-hidden': 'true' }, 'B'));
    this.toggleBtn = h('button', { type: 'button', class: 'minimap__toggle', 'aria-expanded': 'true', onClick: () => this.toggle() }, 'Bản đồ',
      this.badge = h('span', { class: 'ui-badge', hidden: true }));
    this.el = h('section', { class: 'minimap', 'data-keep-clear': '', hidden: true, 'aria-label': 'Bản đồ nhỏ' }, this.toggleBtn, this.stage);
    ctx.uiRoot.appendChild(this.el);
    this.narrow = matchMedia('(max-width: 700px), (max-height: 500px)');
    this.onNarrow = () => this.setCollapsed(this.narrow.matches);
    this.narrow.addEventListener('change', this.onNarrow);
    this.onNarrow();

    this.off = [
      ctx.bus.on('building:loaded', (b) => this.setBuilding(b)),
      ctx.bus.on('nav:modeChanged', (m) => { this.mode = m; this.el.classList.toggle('is-walk', m === 'walk'); }),
      ctx.bus.on('theme:changed', () => this.refresh()),      // màu trời đổi → chụp lại ảnh nền
    ];
  }

  setBuilding(building) {
    if (this.frame) return;                       // giai đoạn 1: một tòa nhà; tòa đầu tiên làm khung
    _box.setFromObject(building.root);
    if (_box.isEmpty()) return;
    this.frame = makeFrame(_box, MARGIN);
    this.groundY = Math.max(0, _box.min.y);
    this.top = _box.max.y;
    this.needShot = true;                         // chụp ở update() kế tiếp
    this.el.hidden = false;
  }

  /** Chụp ảnh nền: vẽ cảnh bằng camera trực giao lên canvas chính rồi copy phần vuông giữa sang canvas bản đồ. */
  shoot() {
    const { renderer, scene } = this.ctx.engine;
    const src = renderer.domElement;
    const W = src.width, H = src.height;
    if (!W || !H) return false;
    const half = this.frame.size / 2;
    const aspect = W / H;
    // Khung trực giao rộng hơn theo chiều dài màn hình để phần vuông ở giữa đúng bằng khung bản đồ
    const hx = aspect >= 1 ? half * aspect : half;
    const hz = aspect >= 1 ? half : half / aspect;
    const cam = new THREE.OrthographicCamera(-hx, hx, hz, -hz, 1, this.top + 200);
    const cx = this.frame.minX + half, cz = this.frame.minZ + half;
    cam.position.set(cx, this.top + 100, cz);
    cam.up.set(0, 0, -1);                          // bắc (−z) ở phía trên ảnh
    cam.lookAt(cx, 0, cz);
    cam.updateMatrixWorld();

    const fog = scene.fog;
    scene.fog = null;                              // sương mù làm ảnh từ trên cao bị mờ xám
    renderer.render(scene, cam);
    scene.fog = fog;

    const s = Math.min(W, H);
    const g = this.canvas.getContext('2d');
    g.drawImage(src, (W - s) / 2, (H - s) / 2, s, s, 0, 0, MAP_PX, MAP_PX);
    return true;
  }

  update() {
    if (!this.frame || this.el.hidden) return;
    if (this.needShot && this.shoot()) this.needShot = false;
    this.showPeople();
    if (this.collapsed) return;
    const cam = this.ctx.engine.camera;
    const p = worldToMap(this.frame, cam.position.x, cam.position.z);
    cam.getWorldDirection(_dir);
    this.dot.style.left = `${p.u * 100}%`;
    this.dot.style.top = `${p.v * 100}%`;
    this.dot.style.transform = `translate(-50%, -50%) rotate(${headingDeg(_dir.x, _dir.z)}deg)`;
    this.dot.classList.toggle('is-out', !p.inside);
  }

  /** Người thật đang đi dạo: số người trên nút, và mỗi người một chấm khi bản đồ đang mở. */
  showPeople() {
    let people = [];
    this.ctx.bus.emit('people:list', (list) => { people = list; });
    if (people.length !== this.count) {
      this.count = people.length;
      this.badge.hidden = !this.count;
      this.badge.textContent = this.count;
      this.toggleBtn.setAttribute('aria-label', this.count ? `Bản đồ, ${this.count} người khác đang đi dạo` : 'Bản đồ');
      this.toggleBtn.title = this.count ? `${this.count} người khác đang đi dạo` : '';
    }
    if (this.collapsed) return;
    while (this.others.childElementCount < people.length) this.others.append(h('span', { class: 'minimap__person' }));
    while (this.others.childElementCount > people.length) this.others.lastChild.remove();
    people.forEach(({ x, z }, i) => {
      const p = worldToMap(this.frame, x, z);
      const { style, classList } = this.others.children[i];
      style.left = `${p.u * 100}%`;
      style.top = `${p.v * 100}%`;
      classList.toggle('is-out', !p.inside);
    });
  }

  click(e) {
    if (!this.frame || this.mode !== 'orbit') return;
    const r = this.stage.getBoundingClientRect();
    const w = mapToWorld(this.frame, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    const target = new THREE.Vector3(w.x, this.groundY + 1, w.z);
    const cam = this.ctx.engine.camera.position;
    _dir.set(cam.x - target.x, 0, cam.z - target.z);
    if (_dir.lengthSq() < 1) _dir.set(0, 0, 1);    // đang đứng ngay trên điểm: lùi về phía nam
    const position = target.clone().addScaledVector(_dir.normalize(), FLY_DISTANCE);
    position.y = target.y + FLY_HEIGHT;
    this.ctx.bus.emit('camera:flyTo', { position, target });
  }

  toggle() { this.setCollapsed(!this.collapsed); }

  setCollapsed(collapsed) {
    this.collapsed = collapsed;
    this.el.classList.toggle('is-collapsed', this.collapsed);
    this.toggleBtn.setAttribute('aria-expanded', String(!this.collapsed));
  }

  /** Vẽ lại ảnh nền (vd. sau khi đổi sáng/tối). */
  refresh() { if (this.frame) this.needShot = true; }

  dispose() {
    this.off.forEach((f) => f());
    this.narrow.removeEventListener('change', this.onNarrow);
    this.el.remove();
  }
}
