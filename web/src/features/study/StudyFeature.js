import * as THREE from 'three';
import { addFunc } from '../../ui/components/FuncBar.js';
import { Anchor3D, createPin } from '../../ui/components/Anchor3D.js';
import { Ambient } from './ambient.js';
import { StudyPanel } from './StudyPanel.js';
import './study.css';

const POLL_MS = 60_000;               // số người: GET /study/live (docs/API.md – dự phòng khi chưa có websocket)
const BREAK_MIN = 5;
const PIN_RANGE_OUTSIDE = 120;
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Raycaster();

/**
 * Cùng học (docs/API.md – /study): chọn góc học, đồng hồ Pomodoro, âm thanh nền, số người đang học ở mỗi góc.
 * Đồng hồ chạy ở trình duyệt; backend chỉ đếm người và ghi số phút (đã đăng nhập).
 * Nghe: 'world:ready', 'interior:loaded', 'auth:changed', 'ui:panel', 'home:openStudy'.
 * Phát: 'ui:panel' {id:'study'}, 'camera:flyTo', 'auth:open'.
 * Lớp này giữ trạng thái phiên (vẫn chạy khi đóng bảng); StudyPanel chỉ vẽ.
 */
export class StudyFeature {
  init(ctx) {
    this.ctx = ctx;
    this.user = null;
    this.building = null;
    this.spots = [];
    this.spotsRes = null;
    this.counts = {};
    this.stats = null;                     // GET /users/me/study (đã đăng nhập)
    this.session = null;                   // { phase: 'focus'|'break'|'done', spot, minutes, endsAt, sessionId, result }
    this.sound = 'off';
    this.title = document.title;
    this.ambient = new Ambient();
    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.pins = new Map();
    this.rooms = new Map();                // interiorId -> Box3 (camera trong phòng thì mới hiện ghim của phòng đó)

    this.panel = new StudyPanel(ctx.uiRoot, this);
    this.btn = addFunc(ctx.uiRoot, { icon: 'study', label: 'Cùng học', order: 10, onClick: () => this.toggle() });

    this.onHide = () => this.beacon();
    this.onVisible = () => { if (!document.hidden) this.poll(); };
    window.addEventListener('pagehide', this.onHide);
    document.addEventListener('visibilitychange', this.onVisible);
    this.off = [
      ctx.bus.on('rt:status', (status) => { if (status === 'disconnected') this.poll(); }),
      ctx.bus.on('world:ready', (world) => this.start(world)),
      ctx.bus.on('interior:loaded', () => this.buildPins()),
      ctx.bus.on('area:unloaded', ({ buildingId, id }) => {
        if (buildingId !== this.building?.id) return;
        this.rooms.delete(id);
        for (const spot of this.spots) if (spot.interiorId === id) {
          this.pins.get(spot.id)?.remove();
          this.pins.delete(spot.id);
        }
      }),
      ctx.bus.on('auth:changed', (u) => {
        this.user = u;
        this.loadStats(true);
      }),
      ctx.bus.on('home:openStudy', () => this.open()),
      ctx.bus.on('ui:panel', ({ id }) => {
        if (id !== 'study' && this.panel.isOpen) this.panel.close();
      }),
    ];
  }

  get api() { return this.ctx.api; }

  async start(world) {
    this.building = world.buildings.get('b1') ?? [...world.buildings.values()][0];
    if (!this.building) return;
    await this.loadSpots();
    this.offRealtime = this.ctx.realtime.subscribe(`study:${this.building.id}`, (events) => {
      for (const event of events) if (event.type === 'counts') {
        this.counts = event.counts ?? {};
        this.syncCounts();
      }
    });
    this.poll();
    this.timer = setInterval(() => { if (!document.hidden && this.ctx.realtime.status !== 'connected') this.poll(); }, POLL_MS);
  }

  async loadSpots() {
    if (!this.building) return null;
    const res = await this.api.studySpots(this.building.id);
    this.spotsRes = res;
    if (res.ok) this.spots = res.data.items;
    this.resume();                          // thông tin tài khoản có thể về trước danh sách góc
    this.buildPins();
    this.panel.refresh();
    return res;
  }

  async poll() {
    if (!this.building || this.ctx.realtime.status === 'connected') return;
    const res = await this.api.studyLive(this.building.id);
    if (!res.ok) return;
    this.counts = res.data.counts ?? {};
    this.syncCounts();
  }

  /** Số người ở một góc. Cache của /study/live có thể chưa tính mình: đang học ở đó thì ít nhất là 1. */
  count(spotId) {
    const n = this.counts[spotId] ?? 0;
    return this.session?.phase === 'focus' && this.session.spot.id === spotId ? Math.max(n, 1) : n;
  }

  syncCounts() {
    for (const s of this.spots) this.pins.get(s.id)?.setCount(this.count(s.id));
    this.panel.refresh();
  }

  async loadStats(resume = false) {
    const user = this.user;
    const res = user ? await this.api.myStudy() : null;
    if (user !== this.user) return;
    this.stats = res?.ok ? res.data : null;
    if (resume) this.resume();
    this.panel.refresh();
  }

  /** Đã đăng nhập và có phiên đang chạy (vd. vừa tải lại trang): chạy tiếp đồng hồ. */
  resume() {
    const a = this.stats?.active;
    if (!a || this.session) return;
    const endsAt = Date.parse(a.startedAt) + a.plannedMinutes * 60_000;
    const spot = this.spots.find((s) => s.id === a.spotId);
    if (!spot || endsAt <= Date.now()) return;
    this.session = { phase: 'focus', spot, minutes: a.plannedMinutes, endsAt, sessionId: a.sessionId, buildingId: a.buildingId };
    this.tickStart();
  }

  // ---------- bảng ----------
  toggle() {
    if (this.panel.isOpen) this.panel.close();
    else this.open();
  }

  open() {
    this.ctx.bus.emit('ui:panel', { id: 'study' });
    this.btn.setActive(true);
    this.panel.open();
    if (!this.spotsRes?.ok) this.loadSpots();
    this.poll();
  }

  onClose() { this.btn.setActive(false); }
  requestLogin() { this.ctx.bus.emit('auth:open'); }

  // ---------- phiên học ----------
  async begin(spot, minutes) {
    const res = await this.api.startStudy({ spotId: spot.id, plannedMinutes: minutes });
    if (!res.ok) return res;
    this.lastResult = null;
    this.session = {
      phase: 'focus', spot, minutes, endsAt: Date.parse(res.data.endsAt) || Date.now() + minutes * 60_000,
      sessionId: res.data.sessionId, buildingId: res.data.buildingId,
    };
    this.ambient.play(this.sound);
    this.tickStart();
    this.syncCounts();
    return res;
  }

  /** Dừng sớm, hoặc tự gọi khi hết giờ. Trả response để bảng báo lỗi. */
  async finish(early) {
    const s = this.session;
    if (s?.phase !== 'focus') return { ok: true };
    const res = await this.api.stopStudy({ buildingId: s.buildingId, sessionId: s.sessionId ?? undefined });
    if (this.session !== s) return res;
    this.ambient.stop();
    if (!early) this.ambient.chime();
    this.session = early ? null : { ...s, phase: 'done', result: res.ok ? res.data : null };
    if (early) this.lastResult = res.ok ? res.data : null;
    this.tickStop();
    this.counts[s.spot.id] = Math.max(0, (this.counts[s.spot.id] ?? 1) - 1);
    this.syncCounts();
    if (this.user) this.loadStats();
    return res;
  }

  takeBreak() {
    this.session = { ...this.session, phase: 'break', endsAt: Date.now() + BREAK_MIN * 60_000 };
    this.tickStart();
  }

  endBreak() {
    this.session = null;
    this.tickStop();
    this.panel.refresh();
  }

  /** Đóng tab giữa phiên: fetch bị hủy, sendBeacon thì vẫn gửi. */
  beacon() {
    const s = this.session;
    if (s?.phase === 'focus') this.api.stopStudyBeacon({ buildingId: s.buildingId, sessionId: s.sessionId ?? undefined });
  }

  tickStart() {
    clearInterval(this.ticker);
    this.ticker = setInterval(() => this.tick(), 1000);
    this.tick();
  }

  tickStop() {
    clearInterval(this.ticker);
    this.ticker = null;
    document.title = this.title;
    this.btn.setLabel('Cùng học');
    this.panel.refresh();
  }

  tick() {
    const s = this.session;
    if (!s || s.phase === 'done') return;
    const left = Math.max(0, s.endsAt - Date.now());
    const text = clock(left);
    this.btn.setLabel(text);
    document.title = `${text} · ${s.phase === 'focus' ? 'Đang học' : 'Nghỉ'} – ${this.title}`;
    this.panel.tick(left);
    if (left > 0) return;
    if (s.phase === 'focus') this.finish(false);
    else {
      this.ambient.chime();
      this.endBreak();
    }
  }

  setSound(kind) {
    this.sound = kind;
    if (this.session?.phase === 'focus') this.ambient.play(kind);
  }

  // ---------- camera và ghim ----------
  /** Camera dựng sẵn của góc học (glb phòng có thể chưa nạp xong). */
  view(spot) { return this.building?.cameras[spot.view] ?? null; }

  /** Vị trí, hướng của camera góc học và điểm nó nhìn trúng trên model (giống ViewerFeature.goTo). */
  aim(spot) {
    const cam = this.view(spot);
    if (!cam) return null;
    cam.updateWorldMatrix(true, false);
    cam.getWorldPosition(_pos);
    cam.getWorldDirection(_dir);
    _ray.set(_pos, _dir);
    const hit = _ray.intersectObject(this.building.root, true)
      .find((h) => h.object.isMesh && h.object.visible && !h.object.name.startsWith('COL_'));
    return { position: _pos.clone(), target: _pos.clone().addScaledVector(_dir, hit ? Math.max(2, hit.distance) : 6) };
  }

  fly(spot) {
    const a = this.aim(spot);
    if (a) this.ctx.bus.emit('camera:flyTo', a);
    else if (spot.interiorId && this.building) this.ctx.world.areaLoaders.get(this.building.id)?.need(spot.interiorId)
      .then(() => { const ready = this.aim(spot); if (ready) this.ctx.bus.emit('camera:flyTo', ready); })
      .catch(() => this.panel.say('Không tải được phòng. Hãy thử lại.', true));
    return !!a;
  }

  /** Ghim mỗi góc học tại chỗ camera của nó nhìn tới. Gọi lại khi một phòng nạp xong. */
  buildPins() {
    if (!this.building) return;
    for (const spot of this.spots) {
      if (this.pins.has(spot.id)) continue;
      const a = this.aim(spot);
      if (!a) continue;                                         // camera nằm trong glb phòng chưa nạp
      const el = createPin({ label: spot.name, onClick: () => this.pick(spot) });
      el.classList.add('study-pin');
      const label = el.querySelector('.pin__label');
      const handle = this.anchors.add({
        el,
        position: this.building.root.worldToLocal(a.target.clone()).toArray(),
        object: this.building.root,
        maxDistance: spot.interiorId ? Infinity : PIN_RANGE_OUTSIDE,
        visible: () => this.cameraIn(spot.interiorId),
      });
      handle.setCount = (n) => { label.textContent = n ? `${spot.name} · ${n} người` : spot.name; };
      handle.setCount(this.count(spot.id));
      this.pins.set(spot.id, handle);
    }
  }

  /** Camera ở trong phòng `interiorId` (null: ở ngoài mọi phòng dựng riêng). */
  cameraIn(interiorId) {
    const cam = this.ctx.engine.camera.position;
    const inside = (id) => {
      let box = this.rooms.get(id);
      if (!box) {
        const root = this.building.interiors[id]?.root;
        if (!root) return false;
        box = new THREE.Box3().setFromObject(root).expandByScalar(2);
        this.rooms.set(id, box);
      }
      return box.containsPoint(cam);
    };
    if (interiorId) return inside(interiorId);
    return !Object.keys(this.building.interiors).some(inside);
  }

  /** Bấm ghim hoặc chọn góc trong bảng: mở bảng ở góc đó và bay tới. */
  pick(spot) {
    if (!this.panel.isOpen) this.open();
    this.panel.choose(spot);
  }

  update() { this.anchors.update(); }

  dispose() {
    this.offRealtime?.();
    this.beacon();
    clearInterval(this.timer);
    clearInterval(this.ticker);
    document.title = this.title;
    window.removeEventListener('pagehide', this.onHide);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.off.forEach((f) => f());
    this.ambient.dispose();
    this.anchors.dispose();
    this.panel.dispose();
    this.btn.remove();
  }
}

/** mm:ss */
export function clock(ms) {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
