import * as THREE from 'three';
import { covers } from '../../shared/math.js';
import './anchor3d.css';

const _v = new THREE.Vector3();
const _inv = new THREE.Matrix4();

// Ghim không được nằm đè lên nút và bảng (che chữ, bấm nhầm). Phần giao diện nào cần chừa chỗ thì gắn data-keep-clear.
const KEEP_CLEAR = '.ui-panel, [data-keep-clear]';
const REFRESH = 200;            // ms: đo lại vị trí các nút, không đo mỗi khung hình
let clearRects = [], measuredAt = -Infinity;

function keepClear() {
  const now = performance.now();
  if (now - measuredAt > REFRESH) {
    measuredAt = now;
    clearRects = [...document.querySelectorAll(KEEP_CLEAR)]
      .filter((el) => el.checkVisibility?.({ visibilityProperty: true }) ?? true)
      .map((el) => el.getBoundingClientRect()).filter((r) => r.width);
  }
  return clearRects;
}

/**
 * Gắn phần tử HTML vào một điểm 3D (pin "gắn vật" của lễ tân, bảng môn, góc học, tin thất lạc – docs/UI.md 5.7).
 *
 *   const anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
 *   const a = anchors.add({ el: createPin({ label: 'Ví da', onClick }), position: [x, y, z], object: building.root });
 *   update(dt) { anchors.update(); }        // mỗi khung hình, SAU khi camera đã di chuyển
 *   a.remove();  anchors.dispose();
 *
 * `position` là toạ độ cục bộ của `object` (tòa nhà); không truyền `object` thì là toạ độ thế giới.
 * Phần tử tự ẩn khi đè lên nút hoặc bảng (KEEP_CLEAR), khi ở sau camera, ngoài màn hình, xa hơn `maxDistance`, hoặc khi `visible(distance)` trả false.
 */
export class Anchor3D {
  constructor(camera, container) {
    this.camera = camera;
    this.container = container;
    this.items = new Set();
  }

  add({ el, position, object = null, maxDistance = Infinity, visible = null }) {
    const item = { el, position: new THREE.Vector3(...position), object, maxDistance, visible, shown: null, box: null };
    el.classList.add('anchor3d');
    el.style.display = 'none';
    this.container.appendChild(el);
    this.items.add(item);
    return {
      /** Đổi vị trí (cùng hệ toạ độ với lúc add). */
      setPosition: (p) => item.position.set(...p),
      remove: () => { this.items.delete(item); el.remove(); },
    };
  }

  update() {
    if (!this.items.size) return;
    const cam = this.camera;
    cam.updateMatrixWorld();
    _inv.copy(cam.matrixWorld).invert();
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    for (const it of this.items) {
      _v.copy(it.position);
      if (it.object) { it.object.updateWorldMatrix(true, false); it.object.localToWorld(_v); }
      const dist = _v.distanceTo(cam.position);
      _v.applyMatrix4(_inv);                                  // sang toạ độ camera: điểm trước mặt có z < 0
      const inFront = _v.z < -cam.near;
      _v.applyMatrix4(cam.projectionMatrix);                  // sang NDC (-1..1)
      const x = ((_v.x + 1) / 2) * w, y = ((1 - _v.y) / 2) * h;
      const on = inFront && dist <= it.maxDistance && Math.abs(_v.x) <= 1.1 && Math.abs(_v.y) <= 1.1
        && (!it.visible || it.visible(dist)) && !(it.box && covers(it.box, x, y, keepClear()));
      if (on !== it.shown) { it.el.style.display = on ? '' : 'none'; it.shown = on; }
      if (!on) continue;
      it.el.style.transform = `translate(${x}px, ${y}px)`;
      if (!it.box) {                                          // lần hiện đầu: đo khung so với điểm neo
        const r = (it.el.firstElementChild ?? it.el).getBoundingClientRect(), own = it.el.getBoundingClientRect();
        it.box = { left: Math.min(r.left, own.left) - x, right: Math.max(r.right, own.right) - x,
          top: Math.min(r.top, own.top) - y, bottom: Math.max(r.bottom, own.bottom) - y };
      }
    }
  }

  dispose() {
    this.items.forEach((it) => it.el.remove());
    this.items.clear();
  }
}

/** Nút pin theo docs/UI.md 5.7. Chữ gán bằng textContent (có thể là chữ người dùng nhập). */
export function createPin({ label, onClick }) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'pin';
  const text = document.createElement('span');
  text.className = 'pin__label';
  text.textContent = label;
  el.append(text, Object.assign(document.createElement('span'), { className: 'pin__string' }),
    Object.assign(document.createElement('span'), { className: 'pin__dot' }));
  if (onClick) el.addEventListener('click', onClick);
  return el;
}
