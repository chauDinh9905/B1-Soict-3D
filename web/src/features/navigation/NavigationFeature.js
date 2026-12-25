import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WalkMode } from './WalkMode.js';
import { fitPosition } from '../../shared/fitView.js';

const FLY_SECONDS = 1.1;
const PORTRAIT_ASPECT = 0.8;        // hẹp hơn: màn dọc, góc nhìn mở đầu phải lùi ra mới thấy hết tòa nhà
const MAX_POLAR = Math.PI * 0.49;   // khi tự xoay: không chui xuống dưới mặt đất
const _dir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const ease = (t) => t * t * (3 - 2 * t);

/**
 * Điều hướng: 2 chế độ.
 *  - orbit: xoay quanh, nhìn tổng thể
 *  - walk : đi bộ góc nhìn người, WASD + chuột (xem WalkMode.js)
 * Sự kiện nghe: 'nav:mode' ('orbit'|'walk'), 'nav:noclip' (bool), 'walk:wave',
 *               'camera:flyTo' {position, target} – bay mượt (orbit) hoặc dịch chuyển (walk).
 */
export class NavigationFeature {
  init(ctx) {
    const { engine, bus, config } = ctx;
    this.ctx = ctx;
    this.engine = engine;
    this.bus = bus;
    this.orbit = new OrbitControls(engine.camera, engine.renderer.domElement);
    this.orbit.target.set(...config.CAMERA.target);
    this.orbit.enableDamping = true;
    this.orbit.minDistance = 0.5;              // cho phép đứng sát khi xem trong phòng
    this.orbit.maxDistance = 400;

    // Math.PI * 0.49 = không cho camera xuống dưới mặt đất.
    // Đặt Math.PI nếu muốn nhìn từ dưới lên như Blender (khi làm việc).
    this.orbit.maxPolarAngle = MAX_POLAR;

    // Nút chuột kiểu Blender: giữa = xoay, phải = kéo dời; chuột trái vẫn xoay cho người quen web.
    this.orbit.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.orbit.screenSpacePanning = true; // kéo dời theo mặt phẳng màn hình, giống Blender

    this.walk = new WalkMode(ctx);
    this.mode = 'orbit';
    this.fly = null;
    this.overview = null;               // hộp bao tòa nhà; còn giữ = người xem chưa tự chỉnh góc nhìn mở đầu
    this.orbit.addEventListener('start', () => { this.overview = null; });
    this.onResize = () => this.frameOverview();   // xoay máy (Engine đăng ký resize trước nên aspect đã mới)
    window.addEventListener('resize', this.onResize);

    // Mọi bus.on đều cất hàm hủy vào this.off để dispose() dọn được
    this.off = [
      bus.on('nav:mode', (m) => this.setMode(m)),
      bus.on('nav:noclip', (on) => { this.walk.noclip = !!on; }),
      bus.on('walk:view', (view) => this.walk.setView(view)),
      bus.on('walk:wave', () => this.walk.wave()),
      bus.on('walk:runSpeed', (value) => { this.walk.runSpeed = value; }),
      bus.on('walk:locate', (reply) => reply(this.walk.position, this.walk.feetY, this.walk)),   // cho feature hỏi chỗ đứng (ghim đồ thất lạc, người thật)
      bus.on('camera:flyTo', ({ position, target }) => this.flyTo(position, target)),
      // Xoay quanh tâm thật của tòa nhà thay vì điểm cố định
      bus.on('building:loaded', (b) => {
        const box = new THREE.Box3().setFromObject(b.root);
        this.orbit.target.copy(box.getCenter(new THREE.Vector3()));
        if (this.mode === 'orbit' && !this.fly) { this.overview = box; this.frameOverview(); }
      }),
    ];
  }

  /** Góc nhìn mở đầu: màn dọc thì lùi ra cho thấy hết tòa nhà, màn ngang dùng vị trí trong config. */
  frameOverview() {
    if (!this.overview) return;
    const cam = this.engine.camera;
    cam.position.set(...this.ctx.config.CAMERA.start);
    if (cam.aspect < PORTRAIT_ASPECT) {
      cam.position.copy(fitPosition(cam.position, this.orbit.target, this.overview, cam.fov, cam.aspect));
    }
    this.orbit.update();
  }

  setMode(m) {
    if (m === this.mode) return;
    this.overview = null;
    const cam = this.engine.camera;
    this.fly = null;
    this.mode = m;
    if (m === 'walk') {
      this.orbit.enabled = false;
      this.walk.enable();
    } else {
      this.walk.disable();
      // Đặt tâm xoay ngay trước mặt để chuyển chế độ không bị giật khung hình
      cam.getWorldDirection(_dir);
      this.orbit.target.copy(cam.position).addScaledVector(_dir, 8);
      this.allowPolar(cam.position, this.orbit.target);
      this.orbit.enabled = true;
      this.orbit.update();
    }
    this.bus.emit('nav:modeChanged', m);
  }

  /**
   * Camera dựng sẵn trong nhà nhìn ngang hoặc hơi ngước lên, vượt giới hạn góc của OrbitControls: để nguyên giới hạn thì
   * camera bị đẩy lên khỏi vị trí đặt sẵn, chui vào trong trần. Nới giới hạn vừa đủ cho góc nhìn đó.
   */
  allowPolar(...points) {
    let polar = MAX_POLAR;
    for (let i = 0; i < points.length; i += 2) {
      _dir.subVectors(points[i], points[i + 1]);
      if (_dir.lengthSq() > 0) polar = Math.max(polar, Math.acos(THREE.MathUtils.clamp(_dir.y / _dir.length(), -1, 1)) + 1e-3);
    }
    this.orbit.maxPolarAngle = Math.min(Math.PI, polar);
  }

  flyTo(position, target) {
    this.overview = null;
    const cam = this.engine.camera;
    if (this.mode === 'walk') {
      // Đi bộ: dịch chuyển tức thì, đứng trên sàn tại đó, nhìn về target
      _dir.subVectors(target, position);
      _euler.set(0, Math.atan2(-_dir.x, -_dir.z), 0, 'YXZ');
      const horiz = Math.hypot(_dir.x, _dir.z);
      _euler.x = THREE.MathUtils.clamp(Math.atan2(_dir.y, horiz), -1.2, 1.2);
      this.walk.placeAt(position.x, position.z, _euler.y, _euler.x, position.y, true);
      return;
    }
    this.allowPolar(cam.position, this.orbit.target, position, target);
    this.fly = {
      t: 0,
      fromPos: cam.position.clone(),
      toPos: position.clone(),
      fromTarget: this.orbit.target.clone(),
      toTarget: target.clone(),
    };
  }

  update(dt) {
    if (this.mode === 'walk') { this.walk.update(dt); return; }
    if (this.fly) {
      const f = this.fly;
      f.t = Math.min(1, f.t + dt / FLY_SECONDS);
      const k = ease(f.t);
      this.engine.camera.position.lerpVectors(f.fromPos, f.toPos, k);
      this.orbit.target.lerpVectors(f.fromTarget, f.toTarget, k);
      if (f.t >= 1) {
        this.fly = null;
        this.allowPolar(f.toPos, f.toTarget);
      }
    }
    this.orbit.update();
  }

  dispose() { window.removeEventListener('resize', this.onResize); this.off.forEach((f) => f()); this.orbit.dispose(); this.walk.dispose(); }
}
