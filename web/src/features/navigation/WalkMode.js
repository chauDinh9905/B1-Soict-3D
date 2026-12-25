import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { damp } from '../../shared/math.js';
import { stepAround } from '../../shared/bodies.js';
import { outOfSeats } from '../../world/hallSeats.js';
import { safeFloor } from '../../shared/floorSafety.js';
import { characterClips } from '../../shared/waveClip.js';
import { TouchControls } from './TouchControls.js';
import './walk.css';

// Đồ nội thất / chi tiết nhỏ: không chặn đường, không đứng lên được (tránh kẹt giữa dãy ghế).
const SKIP_NAME = /Chair|Desk|Plant|Bench|Downlight|Joint|Pattern|Sign|ACUnit|Mast|WaterTank/i;
const RADIUS = 0.35;     // bán kính "thân người"
const STEP_UP = 0.5;     // bước lên được bậc cao tối đa
const RUN_STEP = 0.12;   // chạy: mỗi lần di chuyển ngắn hơn chiều sâu bậc thang (0.28 m)
const LOOK_KEYS = 1.8;   // rad/s khi xoay bằng phím mũi tên
const CROWD_RANGE = 2;   // m: chỉ xét va chạm với bot trong khoảng này
const WAVE_SECONDS = 2;  // đúng một lượt động tác Wave
const THIRD_DISTANCE = 3.6;
const THIRD_HEIGHT = 0.1;

const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _down = new THREE.Vector3(0, -1, 0);
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _cameraOffset = new THREE.Vector3();

/**
 * Đi bộ góc nhìn thứ nhất.
 *  - Giữ chuột và kéo để nhìn; hoặc click để khóa chuột rồi rê để nhìn, Esc để thả chuột.
 *  - W/A/S/D (hoặc di chuyển), Shift chạy, mũi tên ←/→/↑/↓ để xoay khi chưa khóa chuột.
 *  - Điện thoại: cần điều khiển để đi, vuốt cảnh để nhìn, nút chạy (TouchControls.js).
 *  - C: vẫy tay chào (bước đi thì thôi vẫy).
 *  - Va chạm: tia ngang vào mesh tòa nhà; đứng trên sàn bằng tia hướng xuống (lên được bậc ≤ 0.5 m).
 *  - Bàn ghế giảng đường: chặn theo khối (world/hallSeats.js), đi theo lối đi.
 *  - Bot: không đi xuyên qua, chạm vào thì trượt vòng (shared/bodies.js); lỡ đứng chồng lên thì vẫn bước ra được.
 *  - Vật liệu trong suốt (kính) không chặn, để không bị kẹt ở cửa kính. Bật "xuyên tường" để bỏ va chạm.
 */
export class WalkMode {
  constructor(ctx) {
    this.ctx = ctx;
    this.enabled = false;
    this.noclip = false;
    this.runSpeed = ctx.config.WALK.runSpeed;
    this.keys = new Set();
    this.raycaster = new THREE.Raycaster();
    this.raycaster.firstHitOnly = true;
    this.solids = [];
    this.floorY = 0;   // độ cao sàn đang đứng (mượt)
    this.feetY = 0;
    this.position = ctx.engine.camera.position.clone(); // vị trí mắt, độc lập với camera góc nhìn thứ ba
    this.facing = 0; // model Blender quay mặt theo +Z sau khi xuất glTF
    this.view = 'third';
    this.waveLeft = 0; // giây còn lại của lượt vẫy tay
    this.motion = 'Idle'; // động tác đang làm, để máy người khác vẽ theo (PeopleFeature)
    this.avatar = null;
    this.mixer = null;
    this.actions = {};
    this.action = null;
    this.avatarPromise = null;
    this.controls = new PointerLockControls(ctx.engine.camera, ctx.engine.renderer.domElement);
    this.canvas = ctx.engine.renderer.domElement;
    this._onKey = (e) => this.onKey(e, true);
    this._onKeyUp = (e) => this.onKey(e, false);
    this.touch = new TouchControls({ canvas: this.canvas, uiRoot: ctx.uiRoot, onLook: (yaw, pitch) => this.look(yaw, pitch) });
    this._onClick = () => { if (this.enabled && !this.touch.usingTouch && !this.touch.dragged && !this.controls.isLocked) this.controls.lock(); };
    this._onBlur = () => this.keys.clear();
    const reset = () => { this.solids = null; };                       // dựng lại khi có model mới
    this.offs = [ctx.bus.on('building:loaded', reset), ctx.bus.on('interior:loaded', reset), ctx.bus.on('area:unloaded', reset),
      ctx.bus.on('ui:panel', () => this.touch.release()),
      ctx.bus.on('area:failed', ({ buildingId, id }) => { this.failedArea = { buildingId, id }; if (this.floorNotice) this.showFloorNotice(true); }),
      ctx.bus.on('area:groupReady', () => { this.failedArea = null; if (this.floorNotice) this.showFloorNotice(true); })];
  }

  /** Object (hoặc node cha, vì mesh nhiều vật liệu thành Group) có cờ noCollide từ Blender (glTF extras). */
  static passable(o) {
    for (let p = o; p; p = p.parent) {
      if (p.userData?.noCollide) return true;
      if (p.name.startsWith('Building_')) break;
    }
    return false;
  }

  /**
   * Mesh dùng để va chạm / đứng lên, chọn RIÊNG TỪNG MODEL (glb vỏ ngoài, mỗi phòng một glb): model nào có mesh
   * COL_* thì chỉ dùng COL_*; model chưa có thì lấy mọi mesh trừ đồ nội thất và vật liệu trong suốt.
   * (Chọn chung cả tòa nhà thì một model có COL_* làm các model còn lại mất va chạm.)
   */
  collectSolids() {
    const solids = [];
    for (const b of this.ctx.world.buildings.values()) {
      b.root.updateMatrixWorld(true);
      for (const part of b.root.children) {   // glb vỏ ngoài (hoặc khối tạm) và Interior_<id>
        const col = [];
        const list = [];
        part.traverse((o) => {
          if (!o.isMesh) return;
          if (o.name.startsWith('COL_')) { col.push(o); return; }
          if (SKIP_NAME.test(o.name) || SKIP_NAME.test(o.parent?.name ?? '') || WalkMode.passable(o)) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          if (mats.every((m) => m.transparent || m.opacity < 1 || m.transmission > 0)) return;
          list.push(o);
        });
        solids.push(...(col.length ? col : list));
      }
    }
    this.materials = [...new Set(solids.flatMap((o) => (Array.isArray(o.material) ? o.material : [o.material])))];
    return solids;
  }

  get solidList() {
    if (!this.solids) this.solids = this.collectSolids();
    return this.solids;
  }

  enable() {
    this.enabled = true;
    const cam = this.ctx.engine.camera;
    // Giữ hướng nhìn đang có, bỏ nghiêng (roll); đang nhìn từ trên cao xuống thì ngẩng lên, khỏi chỉ thấy mặt đất
    _euler.setFromQuaternion(cam.quaternion);
    _euler.x = THREE.MathUtils.clamp(_euler.x, -0.3, 0.3);
    _euler.z = 0;
    cam.quaternion.setFromEuler(_euler);
    this.placeAt(cam.position.x, cam.position.z);
    this.loadAvatar();
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.canvas.addEventListener('click', this._onClick);
    this.touch.enable();
    this.ctx.bus.emit('walk:state', { active: true });
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.showFloorNotice(false);
    this.waveLeft = 0;
    this.motion = 'Idle';
    this.keys.clear();
    if (this.controls.isLocked) this.controls.unlock();
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.canvas.removeEventListener('click', this._onClick);
    this.touch.disable();
    if (this.avatar) this.avatar.visible = false;
    this.ctx.engine.camera.position.copy(this.position);
    this.ctx.bus.emit('walk:state', { active: false });
  }

  async loadAvatar() {
    if (this.avatarPromise) return this.avatarPromise;
    this.avatarPromise = this.ctx.assets.loadGLTF('/models/characters/HUST_Character.glb').then((gltf) => {
      this.avatar = gltf.scene;
      this.avatar.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      this.ctx.engine.scene.add(this.avatar);
      this.mixer = new THREE.AnimationMixer(this.avatar);
      for (const clip of characterClips(gltf)) this.actions[clip.name] = this.mixer.clipAction(clip);
      this.playAction('Idle');
      this.syncAvatar();
    }).catch((error) => {
      this.avatarPromise = null;
      console.error('Không tải được model nhân vật:', error);
    });
    return this.avatarPromise;
  }

  playAction(name) {
    const next = this.actions[name] ?? this.actions.Idle;
    if (!next || next === this.action) return;
    next.reset().fadeIn(0.18).play();
    this.action?.fadeOut(0.18);
    this.action = next;
  }

  /** Vẫy tay một lượt. Góc nhìn thứ nhất không thấy tay mình, nhưng người gần đó vẫn chào lại. */
  wave() {
    if (!this.enabled || this.waveLeft > 0) return;
    this.waveLeft = WAVE_SECONDS;
    this.ctx.bus.emit('walk:waved');
  }

  setView(view) {
    if (view !== 'first' && view !== 'third') return;
    this.view = view;
    if (this.enabled) this.updateCamera();
    this.syncAvatar();
    this.ctx.bus.emit('walk:viewChanged', view);
  }

  updateCamera() {
    const cam = this.ctx.engine.camera;
    if (this.view === 'first') {
      cam.position.copy(this.position);
      return;
    }
    cam.getWorldDirection(_cameraOffset);
    _cameraOffset.y = 0;
    _cameraOffset.normalize().multiplyScalar(-THIRD_DISTANCE);
    _cameraOffset.y = THIRD_HEIGHT;
    if (!this.noclip && this.solidList.length) {
      const distance = _cameraOffset.length();
      const sides = this.materials.map((m) => m.side);
      this.materials.forEach((m) => { m.side = THREE.DoubleSide; });
      this.raycaster.set(this.position, _cameraOffset.clone().normalize());
      this.raycaster.far = distance;
      const hit = this.raycaster.intersectObjects(this.solidList, false)[0];
      this.materials.forEach((m, i) => { m.side = sides[i]; });
      if (hit) _cameraOffset.multiplyScalar(Math.max(0.05, hit.distance - 0.2) / distance);
    }
    cam.position.copy(this.position).add(_cameraOffset);
  }

  syncAvatar() {
    if (!this.avatar) return;
    this.avatar.visible = this.enabled && this.view === 'third';
    this.avatar.position.set(this.position.x, this.feetY, this.position.z);
    this.avatar.rotation.y = this.facing;
  }

  /**
   * Đặt người đứng tại (x,z) trên sàn gần nhất bên dưới độ cao fromY (mặc định: tầm mắt hiện tại).
   * fromY là độ cao một camera dựng sẵn: nếu ngay dưới nó (≤ 3 m) có sàn thì đứng ở đó, nên camera trong nhà
   * ở tầng trên (tầng 2–3, giảng đường) đưa người lên đúng tầng. Không thì tìm từ 3.5 m xuống, để góc nhìn
   * trên cao không đáp lên mái/trần.
   * scatter: xê dịch một chút, vì nhiều người cùng bấm một góc nhìn thì đứng chồng khít lên nhau.
   */
  placeAt(x, z, yaw, pitch, fromY, scatter = false) {
    const cam = this.ctx.engine.camera;
    if (yaw !== undefined) {
      _euler.set(pitch ?? 0, yaw, 0, 'YXZ');
      cam.quaternion.setFromEuler(_euler);
    }
    let y = fromY === undefined ? null : this.sampleFloor(x, z, fromY + 0.3);
    if (y === null || fromY - y > 3) y = this.sampleFloor(x, z, Math.min((fromY ?? this.position.y) + 0.3, 3.5));
    // Ngoài sân không có collider: nhảy tới đó thì đứng trên mặt đất, không giữ độ cao của tầng vừa rời đi
    if (y === null) y = fromY === undefined && this.floorY > 0.5 ? this.floorY : 0;
    this.floorY = y;
    this.feetY = y;
    this.position.set(x, y + this.ctx.config.WALK.eyeHeight, z);
    if (scatter) this.stepAside();
    if (this.leaveSeats()) {                 // góc nhìn dựng sẵn nằm giữa dãy ghế: đứng ra chỗ trống gần nhất
      this.floorY = this.feetY = this.sampleFloor(this.position.x, this.position.z, y + STEP_UP) ?? y;
      this.position.y = this.feetY + this.ctx.config.WALK.eyeHeight;
    }
    cam.getWorldDirection(_fwd);
    this.facing = Math.atan2(_fwd.x, _fwd.z);
    this.updateCamera();
    this.syncAvatar();
  }

  /** Bước sang một chỗ ngẫu nhiên ngay cạnh, cùng mặt sàn; vướng tường hay gặp bậc thì đứng yên. */
  stepAside() {
    const angle = Math.random() * Math.PI * 2;
    const distance = 0.6 + Math.random() * 0.9;
    _dir.set(Math.sin(angle), 0, Math.cos(angle));
    if (this.blocked(this.position, _dir, distance)) return;
    const x = this.position.x + _dir.x * distance, z = this.position.z + _dir.z * distance;
    const next = safeFloor(this.sampleFloor(x, z, this.feetY + STEP_UP), this.feetY);
    if (next.blocked || Math.abs(next.floor - this.feetY) > 0.05) return;
    this.position.x = x;
    this.position.z = z;
  }

  /** Độ cao sàn tại (x,z), trả null nếu không có collider bên dưới. */
  sampleFloor(x, z, fromY) {
    const solids = this.solidList;
    if (!solids.length) return null;
    _origin.set(x, fromY, z);
    this.raycaster.set(_origin, _down);
    this.raycaster.far = fromY + 50;
    const hit = this.raycaster.intersectObjects(solids, false)[0];
    return hit ? Math.max(0, hit.point.y) : null;
  }

  onKey(e, down) {
    const k = e.code;
    // Đang gõ chữ thì không đi. Nhả phím thì luôn nhận, không thì bấm sang ô nhập lúc đang giữ phím là đi mãi.
    // Thanh trượt, ô đánh dấu vẫn giữ tiêu điểm sau khi bấm: chỉ chừa phím mũi tên cho chúng.
    if (down && e.target instanceof HTMLTextAreaElement) return;
    if (down && e.target instanceof HTMLInputElement && (!/^(range|checkbox)$/.test(e.target.type) || k.startsWith('Arrow'))) return;
    if (k === 'KeyV') {
      if (down && !e.repeat) this.setView(this.view === 'first' ? 'third' : 'first');
      return;
    }
    if (k === 'KeyC' && !e.ctrlKey && !e.metaKey) {
      if (down && !e.repeat) this.wave();
      return;
    }
    if (!/^(KeyW|KeyA|KeyS|KeyD|ShiftLeft|ShiftRight|Arrow(Up|Down|Left|Right))$/.test(k)) return;
    if (k.startsWith('Arrow')) e.preventDefault();
    if (down) this.keys.add(k); else this.keys.delete(k);
  }

  /** Xoay hướng nhìn thêm (yaw, pitch) rad, không ngửa/cúi quá đỉnh đầu. */
  look(yaw, pitch) {
    const cam = this.ctx.engine.camera;
    _euler.setFromQuaternion(cam.quaternion);
    _euler.y += yaw;
    _euler.x = THREE.MathUtils.clamp(_euler.x + pitch, -1.45, 1.45);
    cam.quaternion.setFromEuler(_euler);
  }

  /** Có vật cản theo hướng dir (đã chuẩn hóa) trong khoảng dist ở hai độ cao (đầu gối, ngực)? */
  blocked(pos, dir, dist) {
    const solids = this.solidList;
    if (this.noclip || !solids.length) return false;
    this.raycaster.far = dist + RADIUS;
    // Tường một lớp chỉ có mặt trước: tạm cho raycast tính cả mặt sau để không đi xuyên từ phía trong
    const sides = this.materials.map((m) => m.side);
    this.materials.forEach((m) => { m.side = THREE.DoubleSide; });
    let hit = false;
    for (const h of [0.35, 1.1]) {
      _origin.set(pos.x, this.feetY + h, pos.z);
      this.raycaster.set(_origin, dir);
      if (this.raycaster.intersectObjects(solids, false).length) { hit = true; break; }
    }
    this.materials.forEach((m, i) => { m.side = sides[i]; });
    return hit;
  }

  /** Đang lấn vào bàn ghế giảng đường thì đẩy ra mép; trả true nếu có đẩy. */
  leaveSeats() {
    if (this.noclip) return false;
    const building = this.ctx.world.buildings.get('b1');
    if (!building?.interiors.giangduong) return false;
    const o = building.root.position;
    const p = outOfSeats(this.position.x - o.x, this.feetY - o.y, this.position.z - o.z);
    if (!p) return false;
    this.position.x = p.x + o.x;
    this.position.z = p.z + o.z;
    return true;
  }

  /** Bot đứng gần, cùng tầng (CrowdFeature trả lời). Bật "xuyên tường" thì bỏ qua. */
  nearbyPeople() {
    let people = [];
    if (!this.noclip) {
      this.ctx.bus.emit('crowd:near', { x: this.position.x, y: this.feetY, z: this.position.z, range: CROWD_RANGE, reply: (list) => { people = list; } });
    }
    return people;
  }

  update(dt) {
    if (!this.enabled) return;
    if (this.portalBusy) return;
    const cam = this.ctx.engine.camera;
    const { speed, eyeHeight } = this.ctx.config.WALK;
    const k = this.keys;

    // Xoay bằng phím mũi tên (khi chưa khóa chuột, hoặc máy không hỗ trợ khóa chuột)
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    const tilt = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
    if (turn || tilt) this.look(turn * LOOK_KEYS * dt, tilt * LOOK_KEYS * dt);

    // Hướng đi: theo hướng nhìn, chiếu xuống mặt phẳng ngang
    cam.getWorldDirection(_fwd);
    _fwd.y = 0;
    _fwd.normalize();
    _right.crossVectors(_fwd, cam.up).normalize();
    const f = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + this.touch.move.y;
    const r = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.touch.move.x;
    const push = Math.min(1, Math.hypot(f, r));   // phím: 1; cần điều khiển: đẩy nhẹ thì đi chậm
    const startX = this.position.x;
    const startZ = this.position.z;
    let waitingForFloor = false;
    const running = k.has('ShiftLeft') || k.has('ShiftRight') || this.touch.running;
    if (f || r) {
      _move.set(0, 0, 0).addScaledVector(_fwd, f).addScaledVector(_right, r).normalize();
      const v = (running ? this.runSpeed : speed) * push;
      const steps = running ? Math.max(1, Math.ceil(v * dt / RUN_STEP)) : 1;
      const step = v * dt / steps;
      const people = this.nearbyPeople();
      for (let i = 0; i < steps; i++) {
        const bodyStep = stepAround(this.position, _move.x * step, _move.z * step, people);
        const beforeX = this.position.x, beforeZ = this.position.z;
        // Thử từng trục để trượt dọc tường; khi chạy, kiểm tra từng đoạn để không bỏ qua bậc.
        for (const axis of ['x', 'z']) {
          const comp = bodyStep[axis];
          if (Math.abs(comp) < 1e-6) continue;
          _dir.set(0, 0, 0);
          _dir[axis] = Math.sign(comp);
          const nextX = axis === 'x' ? this.position.x + comp : this.position.x;
          const nextZ = axis === 'z' ? this.position.z + comp : this.position.z;
          const nextFloor = safeFloor(this.sampleFloor(nextX, nextZ, this.feetY + STEP_UP), this.feetY);
          if (nextFloor.blocked) { waitingForFloor = true; continue; }
          if (!this.blocked(this.position, _dir, Math.abs(comp))) {
            this.position[axis] += comp;
          }
        }
        // Tường chặn mất một trục thì phần còn lại có thể đâm vào bot: bỏ bước này
        const dxStep = this.position.x - beforeX, dzStep = this.position.z - beforeZ;
        if (people.length && (dxStep !== bodyStep.x || dzStep !== bodyStep.z)) {
          const ok = stepAround({ x: beforeX, z: beforeZ }, dxStep, dzStep, people);
          if (Math.hypot(ok.x - dxStep, ok.z - dzStep) > 1e-6) { this.position.x = beforeX; this.position.z = beforeZ; }
        }
        this.leaveSeats();
        if (running) {
          // Chân bám đúng mặt bậc trước khi kiểm tra va chạm ở đoạn chạy tiếp theo.
          const stepFloor = safeFloor(this.sampleFloor(this.position.x, this.position.z, this.feetY + STEP_UP), this.feetY);
          this.feetY = stepFloor.floor;
          waitingForFloor ||= stepFloor.blocked;
        }
      }
    }
    const dx = this.position.x - startX;
    const dz = this.position.z - startZ;
    const moved = dx * dx + dz * dz > 1e-10;
    if (moved) this.facing = Math.atan2(dx, dz);

    // Bám sàn: đi bộ chuyển độ cao mượt; chạy bám ngay mặt bậc sau các bước nhỏ.
    const target = safeFloor(this.sampleFloor(this.position.x, this.position.z, this.feetY + STEP_UP), this.floorY);
    waitingForFloor ||= target.blocked;
    this.floorY = target.blocked ? target.floor : running && (f || r) ? target.floor
      : damp(this.floorY, target.floor, target.floor > this.floorY ? 18 : 10, dt);
    this.feetY = this.floorY;
    this.position.y = this.feetY + eyeHeight;
    this.showFloorNotice(waitingForFloor);
    this.checkPortal();
    this.updateCamera();
    this.syncAvatar();
    this.waveLeft = moved ? 0 : Math.max(0, this.waveLeft - dt);
    this.motion = moved ? (running ? 'Run' : 'Walk') : this.waveLeft > 0 ? 'Wave' : 'Idle';
    this.playAction(this.motion);
    this.mixer?.update(moved ? dt * push : dt);   // chân bước đúng nhịp khi đi chậm
  }

  async checkPortal() {
    if (Date.now() < (this.portalCooldown || 0) || this.portalBusy) return;
    let insidePortal = false;
    for (const [buildingId, loader] of this.ctx.world.areaLoaders) {
      const building = this.ctx.world.buildings.get(buildingId);
      if (!building) continue;
      const local = building.root.worldToLocal(this.position.clone());
      for (const area of loader.areas.values()) {
        if (!building.interiors[area.id]) continue;
        for (const portal of area.portals) {
          if (Math.hypot(local.x - portal.position[0], local.z - portal.position[2]) > portal.radius) continue;
          if (Math.abs(this.feetY - portal.position[1] - building.root.position.y) > 2) continue;
          insidePortal = true;
          if (this.portalLocked) continue;
          this.portalBusy = true;
          this.keys.clear();
          this.touch.release();
          const loadingTimer = setTimeout(() => this.showPortalLoading(true), 120);
          try {
            await loader.ensureGroup(portal.targetArea);
            const destination = loader.areas.get(portal.targetArea)?.spawns.find((spawn) => spawn.name === portal.target);
            if (!destination) throw new Error('Không tìm thấy điểm đến');
            const world = building.root.localToWorld(new THREE.Vector3().fromArray(destination.position));
            const rotation = building.root.getWorldQuaternion(new THREE.Quaternion())
              .multiply(new THREE.Quaternion().fromArray(destination.quaternion));
            const floor = this.sampleFloor(world.x, world.z, world.y + this.ctx.config.WALK.eyeHeight + 0.3);
            this.floorY = floor ?? world.y;
            this.feetY = this.floorY;
            this.position.set(world.x, this.floorY + this.ctx.config.WALK.eyeHeight, world.z);
            this.ctx.engine.camera.quaternion.copy(rotation);
            _fwd.set(0, 0, -1).applyQuaternion(rotation);
            this.facing = Math.atan2(_fwd.x, _fwd.z);
            this.updateCamera();
            this.syncAvatar();
            this.portalLocked = true;
            this.portalError?.remove();
            this.portalError = null;
          } catch (error) {
            if (this.controls.isLocked) this.controls.unlock();
            if (!this.portalError) {
              const message = document.createElement('div');
              message.className = 'walk-portal-error';
              message.setAttribute('role', 'alert');
              const retry = document.createElement('button');
              retry.type = 'button';
              retry.textContent = 'Thử lại';
              retry.addEventListener('click', () => { this.portalCooldown = 0; this.checkPortal(); });
              message.append(document.createTextNode('Không tải được khu vực tiếp theo. '), retry);
              this.ctx.uiRoot.append(message);
              this.portalError = message;
            }
            this.portalCooldown = Date.now() + 1500;
          } finally {
            clearTimeout(loadingTimer);
            this.showPortalLoading(false);
            this.portalBusy = false;
          }
          return;
        }
      }
    }
    if (!insidePortal) this.portalLocked = false;
  }

  showPortalLoading(waiting) {
    if (!waiting) { this.portalLoading?.remove(); this.portalLoading = null; return; }
    if (this.portalLoading) return;
    const message = document.createElement('div');
    message.className = 'walk-portal-error';
    message.setAttribute('role', 'status');
    message.textContent = 'Đang tải khu vực tiếp theo…';
    this.ctx.uiRoot.append(message);
    this.portalLoading = message;
  }

  showFloorNotice(waiting) {
    if (!waiting) { this.floorNotice?.remove(); this.floorNotice = null; this.floorNoticeState = null; return; }
    const loading = [...this.ctx.world.areaLoaders.values()].some((loader) =>
      [...loader.areas.keys()].some((id) => !loader.building.interiors[id]));
    const state = this.failedArea ? 'failed' : loading ? 'loading' : 'no-floor';
    if (this.floorNoticeState === state) return;
    this.floorNotice ??= document.createElement('div');
    this.floorNotice.className = 'walk-portal-error';
    this.floorNotice.setAttribute('role', state === 'failed' ? 'alert' : 'status');
    this.floorNotice.replaceChildren(document.createTextNode(state === 'failed' ? 'Không tải được khu vực. '
      : state === 'loading' ? 'Đang tải khu vực…' : 'Không có sàn phía trước.'));
    if (state === 'failed') {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Thử lại';
      retry.addEventListener('click', () => {
        const { buildingId, id } = this.failedArea;
        this.failedArea = null;
        this.showFloorNotice(true);
        this.ctx.world.areaLoaders.get(buildingId)?.ensureGroup(id).catch(() => {});
      });
      this.floorNotice.append(retry);
    }
    this.ctx.uiRoot.append(this.floorNotice);
    this.floorNoticeState = state;
  }

  dispose() {
    this.portalError?.remove();
    this.portalLoading?.remove();
    this.floorNotice?.remove();
    this.offs.forEach((f) => f());
    this.disable();
    this.touch.dispose();
    this.controls.dispose();
    if (this.avatar) {
      this.mixer?.stopAllAction();
      this.ctx.engine.scene.remove(this.avatar);
    }
  }
}
