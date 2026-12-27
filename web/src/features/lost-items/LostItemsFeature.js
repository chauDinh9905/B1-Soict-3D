import * as THREE from 'three';
import { Anchor3D, createPin } from '../../ui/components/Anchor3D.js';
import { addFunc } from '../../ui/components/FuncBar.js';
import { LostPanel } from './LostPanel.js';
import { LiveList } from './liveList.js';
import './lost-items.css';

const KIND = { lost: 'Mất', found: 'Nhặt được' };
const REFRESH_MS = 90_000;       // dự phòng khi mất websocket; bình thường tin tới ngay qua kênh lost:<tòa nhà>
const PIN_RANGE_OUTSIDE = 120;   // ghim ngoài trời hiện trong bán kính này (m)
const PIN_RANGE_INSIDE = 40;     // ghim trong phòng chỉ hiện khi camera đang ở trong phòng đó

const _a = new THREE.Vector3();
const _ray = new THREE.Raycaster();

/**
 * Đồ thất lạc (docs/API.md – /lost-items): nút "Thất lạc" mở bảng danh sách / đăng tin, mỗi tin có ghim 3D (Anchor3D).
 * Tin mới, sửa, đóng, bị ẩn tới ngay qua websocket (kênh lost:<tòa nhà>).
 * Nghe: 'world:ready', 'auth:changed', 'nav:modeChanged', 'realtime:status', 'ui:panel' (đóng khi bảng khác mở).
 * Phát: 'ui:panel' {id:'lost'}, 'camera:flyTo' {position,target}, 'auth:open' (xin mở form đăng nhập).
 * Link trong email `#lost=<id>`: mở bảng tới tin đó rồi xóa hash.
 */
export class LostItemsFeature {
  init(ctx) {
    this.ctx = ctx;
    this.building = null;
    this.items = [];
    this.live = new LiveList();
    this.myItems = [];
    this.categories = [];
    this.user = null;
    this.navMode = 'orbit';
    this.pins = new Map();
    this.boxes = new Map();          // hộp bao từng phòng dựng riêng (tính một lần khi cần)
    this.pick = null;

    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.panel = new LostPanel(ctx.uiRoot, this);
    this.funcButton = addFunc(ctx.uiRoot, {icon: 'lost', label: 'Thất lạc', order: 30, onClick: () => this.open()});
    this.fab = this.funcButton.el;
    this.fab.classList.add('lost-fab');
    this.fab.hidden = true;

    this.onKey = (e) => { if (e.key === 'Escape' && this.panel.isOpen) this.panel.close(); };
    this.onHash = () => this.openFromHash();
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('hashchange', this.onHash);
    this.off = [
      ctx.bus.on('world:ready', (world) => this.start(world)),
      ctx.bus.on('auth:changed', (u) => { this.user = u; this.loadMine(); }),
      ctx.bus.on('home:openLost', () => { if (this.building) this.open(); }),
      ctx.bus.on('nav:modeChanged', (m) => { this.navMode = m; }),
      // Vừa nối (lại): lấy những thay đổi đã lỡ, bỏ qua cache
      ctx.bus.on('realtime:status', ({ state }) => { if (state === 'ready' && this.building) this.refresh({ bypassCache: true }); }),
      ctx.bus.on('area:unloaded', ({ buildingId, id }) => {
        if (buildingId === this.building?.id) this.boxes.delete(id);
      }),
      ctx.bus.on('ui:panel', ({ id }) => { if (id !== 'lost' && this.panel.isOpen) this.panel.close(); }),
    ];
  }

  // ---- giao cho LostPanel (host) ----
  get api() { return this.ctx.api; }
  get buildingId() { return this.building.id; }
  requestLogin() { this.ctx.bus.emit('auth:open'); }
  onClose() { this.syncFab(); }
  interiorName(id) { return this.building?.data.interiors?.find((i) => i.id === id)?.name ?? id; }

  async start(world) {
    this.building = [...world.buildings.values()][0];
    if (!this.building) return;
    this.loadCategories();
    this.offRealtime = this.ctx.realtime.subscribe(`lost:${this.building.id}`, (events) => this.receive(events));
    await this.refresh({ bypassCache: this.ctx.realtime.status === 'connected' });
    this.openFromHash();
    this.timer = setInterval(() => { if (!document.hidden) this.refresh(); }, REFRESH_MS);
  }

  syncFab() { this.fab.hidden = !this.building || !this.api.online || this.panel.isOpen; }

  async loadCategories() {
    const res = await this.api.lostCategories();
    if (res.ok) { this.categories = res.data.items; this.panel.refresh(); }
  }

  async loadMine() {
    const res = this.user ? await this.api.myLostItems() : null;
    this.myItems = res?.ok ? res.data.items : [];
    this.panel.refresh();
  }

  /** Sự kiện websocket: tin mới / vừa sửa, hoặc vừa đóng, bị ẩn, bị xóa. */
  receive(events) {
    for (const event of events) this.live.receive(event);
    this.setItems(this.items);
    const ids = events.map((event) => event.item?.id ?? event.id);
    if (this.user && this.myItems.some((i) => ids.includes(i.id))) this.loadMine();   // vd. tin của mình vừa bị ẩn
  }

  /** Ghép với các thay đổi vừa nhận; có khác mới dựng lại ghim và vẽ lại bảng. */
  setItems(items) {
    const next = this.live.merge(items);
    if (JSON.stringify(next) === JSON.stringify(this.items)) return;
    this.items = next;
    this.rebuildPins();
    this.panel.refresh();
  }

  /**
   * Tải lại tin đang mở của tòa nhà, dựng lại ghim. Lỗi mạng thì giữ danh sách cũ.
   * bypassCache: sau khi chính mình vừa ghi, hoặc vừa nối lại websocket.
   */
  async refresh({ bypassCache = false } = {}) {
    const res = await this.api.listLostItems({ building: this.building.id }, { bypassCache });
    this.syncFab();
    if (!res.ok) return;
    if (this.disposed) return;
    this.setItems(res.data.items);
    if (this.user) await this.loadMine();
  }

  open(view = 'list', item = null) {
    this.ctx.bus.emit('ui:panel', { id: 'lost' });
    this.panel.open(view, item);
    this.syncFab();
    this.refresh();
  }

  openFromHash() {
    const m = location.hash.match(/^#lost=([0-9a-fA-F-]{36})$/);
    if (!m || !this.building) return;
    const item = this.items.find((i) => i.id === m[1].toLowerCase());
    history.replaceState(null, '', location.pathname + location.search);
    this.open('list');
    if (!item) { this.panel.say('Tin này đã hết hạn hoặc đã được đóng.'); return; }
    this.panel.show('detail', item, 'list');
    this.fly(item);
  }

  // ---- ghim 3D ----
  rebuildPins() {
    this.pins.forEach((p) => p.remove());
    this.pins.clear();
    for (const item of this.items) {
      const el = createPin({ label: `${KIND[item.kind]}: ${item.title}`, onClick: () => this.open('detail', item) });
      this.pins.set(item.id, this.anchors.add({
        el, position: item.position, object: this.building.root,
        maxDistance: item.interiorId ? PIN_RANGE_INSIDE : PIN_RANGE_OUTSIDE,
        visible: item.interiorId ? () => this.cameraInside(item.interiorId) : null,
      }));
    }
  }

  /** Camera đang nằm trong hộp bao của phòng dựng riêng (sảnh, tầng 2–3, giảng đường), nới 2 m. */
  cameraInside(interiorId, pos = this.ctx.engine.camera.position) {
    let box = this.boxes.get(interiorId);
    if (!box) {
      const root = this.building.interiors[interiorId]?.root;
      if (!root) return false;                                   // glb phòng chưa nạp xong
      box = new THREE.Box3().setFromObject(root).expandByScalar(2);
      this.boxes.set(interiorId, box);
    }
    return box.containsPoint(pos);
  }

  update() { this.anchors.update(); }

  /** Bay tới trước tin, nhìn vào món đồ. */
  fly(item) {
    const cam = this.ctx.engine.camera;
    const target = this.building.root.localToWorld(new THREE.Vector3(...item.position));
    _a.subVectors(cam.position, target).setY(0);
    const dir = _a.length() > 1 && _a.length() < 40 ? _a.normalize() : _a.set(0, 0, 1);
    const position = target.clone().addScaledVector(dir, 3.5);
    position.y = target.y + 1.6;
    this.ctx.bus.emit('camera:flyTo', { position, target });
  }

  // ---- chọn vị trí cho tin mới ----
  /** Phòng dựng riêng chứa object (theo tên gốc `Interior_<id>` do Building.loadInterior đặt), hoặc null nếu ở ngoài. */
  interiorOf(obj) {
    for (let o = obj; o && o !== this.building.root; o = o.parent) {
      if (o.name.startsWith('Interior_')) return o.name.slice('Interior_'.length);
    }
    return null;
  }

  placeFrom(local, interiorId) {
    return { position: local.toArray().map((n) => Math.round(n * 100) / 100), interiorId };
  }

  startPick(done) {
    this.cancelPick();
    const dom = this.ctx.engine.renderer.domElement;
    let down = null;
    const onDown = (e) => { down = { x: e.clientX, y: e.clientY }; };
    const onUp = (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;   // kéo để xoay thì không tính là chọn
      const r = dom.getBoundingClientRect();
      _ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 },
        this.ctx.engine.camera);
      const hit = _ray.intersectObject(this.building.root, true)
        .find((h) => h.object.isMesh && h.object.visible && !h.object.name.startsWith('COL_'));
      if (!hit) return;
      this.cancelPick();
      done(this.placeFrom(this.building.root.worldToLocal(hit.point.clone()), this.interiorOf(hit.object)));
    };
    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('pointerup', onUp);
    dom.classList.add('is-picking');
    this.pick = () => {
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('pointerup', onUp);
      dom.classList.remove('is-picking');
    };
  }

  cancelPick() { this.pick?.(); this.pick = null; }

  /**
   * Chỗ người chơi đang đứng (chân), hỏi NavigationFeature qua 'walk:locate' vì góc nhìn thứ ba đặt camera
   * sau lưng người chơi; orbit thì không có "chỗ đứng".
   */
  standHere() {
    if (this.navMode !== 'walk') return null;
    let feet = null;
    this.ctx.bus.emit('walk:locate', (eye, feetY) => { feet = new THREE.Vector3(eye.x, feetY, eye.z); });
    if (!feet) return null;
    const id = Object.keys(this.building.interiors).find((k) => this.cameraInside(k, feet)) ?? null;
    return this.placeFrom(this.building.root.worldToLocal(feet.clone()), id);
  }

  dispose() {
    this.disposed = true;
    this.offRealtime?.();
    clearInterval(this.timer);
    this.cancelPick();
    this.off.forEach((f) => f());
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('hashchange', this.onHash);
    this.anchors.dispose();
    this.panel.el.remove();
    this.funcButton.remove();
  }
}
