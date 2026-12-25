import * as THREE from 'three';
import { icon } from '../../ui/icons.js';
import { addFunc } from '../../ui/components/FuncBar.js';
import { setShowsName, showsName } from '../../shared/nameChoice.js';
import './viewer.css';

// Nhãn tiếng Việt cho camera Cam_* xuất từ Blender; tên lạ vẫn hiện, bằng tên gốc.
const LABELS = {
  Cam_Ref: 'Mặt trước',
  Cam_Aerial: 'Toàn cảnh từ trên cao',
  Cam_Lobby: 'Vành sảnh',
  Cam_Porch: 'Dưới mái đón xe',
  Cam_SanhEntry: 'Cửa vào sảnh',
  Cam_SanhHust: 'Nhìn vào lễ tân',
  Cam_SanhGlass: 'Mặt kính sảnh',
  Cam_SanhPortal: 'Cổng ra hành lang',
  Cam_SanhHall: 'Sảnh sau nhìn ra cửa',
  Cam_SanhLifts34: 'Thang máy 3–4, cầu thang',
  Cam_SanhLifts12: 'Thang máy 1–2',
  Cam_SanhCorrW: 'Hành lang tây cạnh thang 1–2',  Cam_SanhBack: 'Lối ra cửa sau',
  Cam_SanhPlan: 'Sảnh – nhìn từ trên',
  Cam_LopHoc2Lifts34: 'Tầng 2 – thang máy 3–4',
  Cam_LopHoc2Lifts12: 'Tầng 2 – thang máy 1–2, hành lang tây',
  Cam_LopHoc2Stair: 'Tầng 2 – đầu cầu thang',
  Cam_LopHoc2Pass: 'Tầng 2 – lối đi cầu thang',
  Cam_LopHoc2West: 'Tầng 2 – góc tây nam',
  Cam_LopHoc2Corr: 'Tầng 2 – hành lang đông',
  Cam_LopHoc2Plan: 'Tầng 2 – nhìn từ trên',
  Cam_LopHoc3Lifts12: 'Tầng 3 – thang máy 1–2',
  Cam_LopHoc3Hall: 'Tầng 3 – sảnh thang máy',
  Cam_LopHoc3Door: 'Tầng 3 – cửa giảng đường',
  Cam_LopHoc3Plan: 'Tầng 3 – nhìn từ trên',
  Cam_AudStage: 'Giảng đường – sân khấu',
  Cam_AudBoard: 'Giảng đường – bảng',
  Cam_AudRear: 'Giảng đường – cuối phòng',
  Cam_AudBalcony: 'Giảng đường – ban công',
  Cam_AudPlan: 'Giảng đường – nhìn từ trên',
};
const GROUPS = [
  { title: 'Bên ngoài', test: /^Cam_(Ref|Aerial|Lobby|Porch)$/ },
  { title: 'Sảnh B1', test: /^Cam_Sanh/ },
  { title: 'Tầng 2–3 B1', test: /^Cam_LopHoc/ },
  { title: 'Giảng đường B1', test: /^Cam_Aud/ },
];

// Camera "nhìn từ trên" đặt cao ~70 m, không đứng được. Khi đang đi bộ thì đứng ở góc này của cùng khu vực
// (nếu không, người bị đặt xuống sàn tầng 1 ngay bên dưới camera).
const WALK_INSTEAD = {
  Cam_SanhPlan: 'Cam_SanhEntry',
  Cam_LopHoc2Plan: 'Cam_LopHoc2Lifts34',
  Cam_LopHoc3Plan: 'Cam_LopHoc3Hall',
  Cam_AudPlan: 'Cam_AudRear',
};

// Hướng dẫn đi bộ: bàn phím + chuột, và ngón tay (điện thoại, máy tính bảng).
const KEY_GUIDE = `
          <p><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> để đi, giữ <kbd>Shift</kbd> để chạy.</p>
          <p>Giữ chuột và kéo để nhìn quanh, hoặc bấm một cái để khóa chuột rồi rê. Nhấn <kbd>V</kbd> để đổi góc nhìn thứ nhất / thứ ba, hoặc nhấn <kbd>Esc</kbd> rồi chọn nút góc nhìn phía trên.</p>
          <p>Nhấn <kbd>C</kbd> để vẫy tay chào người đang đi gần bạn; bot cũng sẽ chào lại.</p>
          <p>Nhấn <kbd>Esc</kbd> để thả chuột trước khi bấm các nút.</p>`;
const TOUCH_GUIDE = `
          <p>Kéo cần tròn bên trái để đi: đẩy nhẹ đi chậm, đẩy hết cỡ đi nhanh.</p>
          <p>Vuốt lên cảnh để nhìn quanh. Chạm nút tia chớp để chạy, chạm lần nữa để đi bộ.</p>`;

const WALK_NEAR = 40;   // m: đứng xa tòa nhà hơn mức này mà bấm Đi dạo thì bắt đầu ở trước sảnh, khỏi đi bộ cả quãng dài

const _box = new THREE.Box3();
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _ray = new THREE.Raycaster();

/**
 * Bảng xem model: chuyển Xoay / Đi bộ, nhảy tới các camera dựng sẵn, bật xuyên tường.
 * Máy tính: bảng gập được ở cạnh trái. Điện thoại: không chiếm chỗ trên cảnh; mở từ nút "Địa điểm" trong cột chức năng,
 * hiện thành bảng trượt từ đáy như các bảng khác (docs/UI.md 6.4).
 * Điện thoại còn có nút "Đi dạo" / "Toàn cảnh" luôn hiện dưới logo, để không phải mở bảng mới đổi được chế độ.
 * Chỉ phát/nghe sự kiện điều hướng và camera qua bus.
 */
export class ViewerFeature {
  init(ctx) {
    this.ctx = ctx;
    this.narrow = matchMedia('(max-width: 700px), (max-height: 500px)');   // điện thoại (dọc, ngang): bảng che gần hết cảnh nên mặc định gập
    this.touch = matchMedia('(pointer: coarse)').matches;   // không có chuột, bàn phím: hướng dẫn khác
    const { bus, uiRoot } = ctx;

    this.el = document.createElement('aside');
    this.el.className = 'viewer';
    this.el.dataset.keepClear = '';      // ghim 3D tránh chỗ này (Anchor3D)
    this.el.innerHTML = `
      <button type="button" class="viewer__fold"><strong class="viewer__title">Xem model B1</strong><strong class="viewer__title viewer__title--sheet">Địa điểm</strong>${icon('chevron', { size: 20 })}</button>
      <div class="viewer__body">
        <div class="viewer__modes" role="group" aria-label="Chế độ">
          <button type="button" data-mode="orbit" class="is-on">Xoay quanh</button>
          <button type="button" data-mode="walk">Đi dạo</button>
        </div>
        <div class="viewer__perspective" role="group" aria-label="Góc nhìn khi đi bộ" hidden>
          <button type="button" data-view="first">Góc nhìn thứ nhất</button>
          <button type="button" data-view="third" class="is-on">Góc nhìn thứ ba</button>
        </div>
        <label class="viewer__run-speed" hidden>
          <span>Tốc độ chạy: <output></output></span>
          <input type="range" min="2" max="8" step="0.2" />
        </label>
        <div class="viewer__walk-guide" hidden>
          <div class="viewer__guide-head">
            <strong>Điều khiển đi bộ</strong>
            <button type="button" class="viewer__guide-close" aria-label="Tắt hướng dẫn đi bộ">×</button>
          </div>
          ${this.touch ? TOUCH_GUIDE : KEY_GUIDE}
          <button type="button" class="viewer__wave">Vẫy tay</button>
          <button type="button" class="viewer__exit-walk">Thoát đi bộ</button>
        </div>
        <p class="viewer__hint"></p>
        <label class="viewer__noclip"><input type="checkbox" /> Xuyên tường (khi đi bộ bị kẹt)</label>
        <label class="viewer__noclip viewer__name" hidden><input type="checkbox" /> Hiện tên tôi với người đang đi dạo</label>
        <div class="viewer__rooms"></div>
        <div class="viewer__views"><em>Đang tải model…</em></div>
      </div>`;
    uiRoot.appendChild(this.el);

    this.hint = this.el.querySelector('.viewer__hint');
    this.views = this.el.querySelector('.viewer__views');
    this.rooms = this.el.querySelector('.viewer__rooms');
    this.perspective = this.el.querySelector('.viewer__perspective');
    this.runSpeed = this.el.querySelector('.viewer__run-speed');
    const runSpeedInput = this.runSpeed.querySelector('input');
    const runSpeedOutput = this.runSpeed.querySelector('output');
    runSpeedInput.value = String(ctx.config.WALK.runSpeed);
    runSpeedOutput.value = `${runSpeedInput.value} m/s`;
    runSpeedInput.addEventListener('input', () => {
      runSpeedOutput.value = `${runSpeedInput.value} m/s`;
      bus.emit('walk:runSpeed', Number(runSpeedInput.value));
    });
    this.walkGuide = this.el.querySelector('.viewer__walk-guide');
    this.roomBtns = {};
    this.setHint('orbit');

    this.foldBtn = this.el.querySelector('.viewer__fold');
    this.foldBtn.addEventListener('click', () => this.fold(!this.el.classList.contains('is-folded')));
    this.btn = addFunc(uiRoot, { icon: 'map', label: 'Địa điểm', order: 1, onClick: () => this.fold(false) });
    this.btn.el.classList.add('viewer-open');
    this.modeBtn = document.createElement('button');
    this.modeBtn.type = 'button';
    this.modeBtn.className = 'viewer-mode ui-pill ui-pill--sm';
    this.modeBtn.dataset.keepClear = '';
    this.modeBtn.addEventListener('click', () => {
      bus.emit('ui:panel', { id: 'viewer-mode' });        // đang mở bảng (Cùng học, Xin vía…) thì đóng để thấy cảnh
      this.setMode(this.mode === 'walk' ? 'orbit' : 'walk');
    });
    uiRoot.appendChild(this.modeBtn);
    this.syncModeBtn();
    this.fold(this.narrow.matches);
    this._narrowChanged = () => this.fold(this.narrow.matches);   // xoay máy
    this.narrow.addEventListener('change', this._narrowChanged);
    this.el.querySelectorAll('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => { this.setMode(b.dataset.mode); if (this.narrow.matches) this.fold(true); }));
    this.el.querySelectorAll('[data-view]').forEach((b) =>
      b.addEventListener('click', () => bus.emit('walk:view', b.dataset.view)));
    this.el.querySelector('.viewer__guide-close').addEventListener('click', () => { this.walkGuide.hidden = true; });
    this.el.querySelector('.viewer__wave').addEventListener('click', () => bus.emit('walk:wave'));
    this.el.querySelector('.viewer__exit-walk').addEventListener('click', () => bus.emit('nav:mode', 'orbit'));
    this.el.querySelector('.viewer__noclip input').addEventListener('change', (e) => bus.emit('nav:noclip', e.target.checked));

    this.nameChoice = this.el.querySelector('.viewer__name');
    const nameInput = this.nameChoice.querySelector('input');
    nameInput.checked = showsName();
    nameInput.addEventListener('change', () => setShowsName(nameInput.checked));
    // Khách và tài khoản chưa xác thực email luôn hiện là "Khách …" (server quyết định), không có gì để bật tắt
    const syncName = (user) => { this.nameChoice.hidden = !(user?.emailVerified && user.displayName); };
    syncName(ctx.auth?.user);

    this.off = [
      bus.on('auth:changed', syncName),
      bus.on('ui:panel', ({ id }) => { if (id !== 'viewer' && this.narrow.matches) this.fold(true); }),
      bus.on('nav:modeChanged', (m) => {
        this.mode = m;
        this.el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-on', b.dataset.mode === m));
        this.perspective.hidden = m !== 'walk';
        this.runSpeed.hidden = m !== 'walk';
        this.walkGuide.hidden = m !== 'walk';
        this.setHint(m);
        this.syncModeBtn();
      }),
      bus.on('walk:viewChanged', (view) => {
        this.el.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('is-on', b.dataset.view === view));
      }),
      bus.on('building:loaded', (b) => { this.buildRooms(b); this.buildViews(b); }),
      bus.on('interior:loaded', ({ building, id }) => {
        const btn = this.roomBtns[id];
        if (btn && !this.ctx.world.areaLoaders.has(building.id)) { btn.disabled = false; btn.textContent = btn.dataset.label; }
        this.buildViews(building);
      }),
      bus.on('area:loading', ({ buildingId, id }) => {
        const loader = this.ctx.world.areaLoaders.get(buildingId);
        for (const part of loader?.groupIds(id) || []) {
          const btn = this.roomBtns[part];
          if (btn) { btn.disabled = true; btn.textContent = `${btn.dataset.label} (đang tải…)`; }
        }
      }),
      bus.on('area:groupReady', ({ ids }) => {
        for (const id of ids) {
          const btn = this.roomBtns[id];
          if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; }
        }
      }),
      bus.on('area:failed', ({ buildingId, id }) => {
        const loader = this.ctx.world.areaLoaders.get(buildingId);
        for (const part of loader?.groupIds(id) || []) {
          const btn = this.roomBtns[part];
          if (btn) { btn.disabled = false; btn.textContent = `${btn.dataset.label} (lỗi, thử lại)`; }
        }
      }),
      bus.on('area:unloaded', ({ buildingId, id }) => {
        const btn = this.roomBtns[id];
        if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; }
        const building = this.ctx.world.buildings.get(buildingId);
        if (building) this.buildViews(building);
      }),
    ];
  }

  /** Nút "Vào <phòng>" cho mỗi phòng dựng riêng; bật khi glb phòng nạp xong. */
  buildRooms(building) {
    for (const def of building.data.interiors ?? []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'viewer__room';
      btn.dataset.label = `Vào ${def.name}`;
      btn.textContent = btn.dataset.label;
      btn.disabled = !building.interiors[def.id] && !this.ctx.world.areaLoaders.has(building.id);
      btn.addEventListener('click', async () => {
        const loader = this.ctx.world.areaLoaders.get(building.id);
        if (loader || !building.interiors[def.id]) {
          btn.disabled = true;
          btn.textContent = `${btn.dataset.label} (đang tải…)`;
          try { await loader?.ensureGroup(def.id); }
          catch { btn.textContent = `${btn.dataset.label} (lỗi, thử lại)`; btn.disabled = false; return; }
          btn.disabled = false;
          btn.textContent = btn.dataset.label;
        }
        this.ctx.bus.emit('nav:mode', 'walk');
        this.goTo(building, def.entry);
      });
      this.roomBtns[def.id] = btn;
      this.rooms.appendChild(btn);
    }
  }

  setMode(mode) {
    this.ctx.bus.emit('nav:mode', mode);
    if (mode !== 'walk') return;
    const building = this.ctx.world.buildings.values().next().value;
    if (!building?.cameras.Cam_Lobby) return;
    _box.setFromObject(building.root).expandByScalar(WALK_NEAR);
    if (!_box.containsPoint(this.ctx.engine.camera.position)) this.goTo(building, 'Cam_Lobby');
  }

  syncModeBtn() {
    const walking = this.mode === 'walk';
    this.modeBtn.innerHTML = `${icon(walking ? 'orbit' : 'walk')}<span>${walking ? 'Toàn cảnh' : 'Đi dạo'}</span>`;   // chuỗi cố định
    this.modeBtn.classList.toggle('ui-pill--primary', !walking);
    this.modeBtn.classList.toggle('is-walking', walking);
  }

  fold(folded) {
    this.el.classList.toggle('is-folded', folded);
    this.foldBtn.setAttribute('aria-expanded', String(!folded));
    if (!folded && this.narrow.matches) this.ctx.bus.emit('ui:panel', { id: 'viewer' });
  }

  setHint(mode) {
    if (this.touch) {
      this.hint.textContent = mode === 'walk'
        ? 'Kéo cần để đi, vuốt để nhìn.'
        : 'Vuốt để xoay, chụm hai ngón để thu phóng, kéo hai ngón để di chuyển.';
      return;
    }
    this.hint.textContent = mode === 'walk'
      ? 'Giữ chuột và kéo để nhìn, hoặc bấm một cái để khóa chuột (Esc để thả). Phím mũi tên cũng xoay được.'
      : 'Kéo chuột trái xoay, chuột phải di chuyển, lăn chuột để zoom.';
  }

  buildViews(building) {
    const names = Object.keys(building.cameras);
    this.views.replaceChildren();
    if (!names.length) { this.views.textContent = 'Model không có camera Cam_*.'; return; }
    const rest = new Set(names);
    for (const g of GROUPS) {
      const list = names.filter((n) => g.test.test(n));
      list.forEach((n) => rest.delete(n));
      this.addGroup(g.title, list, building);
    }
    this.addGroup('Khác', [...rest], building);
  }

  addGroup(title, names, building) {
    if (!names.length) return;
    const h = document.createElement('h3');
    h.textContent = title;
    this.views.appendChild(h);
    for (const name of names) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = LABELS[name] ?? name;
      btn.addEventListener('click', () => this.goTo(building, name));
      this.views.appendChild(btn);
    }
  }

  /** Bay tới camera Blender; tâm xoay = điểm camera đang nhìn trúng trên model (không có thì 30 m phía trước). */
  goTo(building, name) {
    const cam = building.cameras[(this.mode === 'walk' && WALK_INSTEAD[name]) || name];
    if (!cam) return;
    cam.updateWorldMatrix(true, false);
    cam.getWorldPosition(_pos);
    cam.getWorldDirection(_dir);
    _ray.set(_pos, _dir);
    const hit = _ray.intersectObject(building.root, true).find((h) => h.object.isMesh && h.object.visible);
    const dist = hit ? Math.max(2, hit.distance) : 30;
    const target = _pos.clone().addScaledVector(_dir, dist);
    if (this.narrow.matches) this.fold(true);           // chọn xong thì trả màn hình cho cảnh 3D
    this.ctx.bus.emit('camera:flyTo', { position: _pos.clone(), target });
  }

  dispose() { this.off.forEach((f) => f()); this.narrow.removeEventListener('change', this._narrowChanged); this.btn.remove(); this.modeBtn.remove(); this.el.remove(); }
}
