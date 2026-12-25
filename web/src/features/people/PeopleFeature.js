import * as THREE from 'three';
import { h } from '../../ui/dom.js';
import { Anchor3D } from '../../ui/components/Anchor3D.js';
import { CrowdModel, OUTFITS, loadSimplifier } from '../../world/characters/character.js';
import { showsName } from '../../shared/nameChoice.js';
import { Track, guestName } from './track.js';
import './people.css';

const MODEL = '/models/characters/HUST_Character.glb';   // cùng nhân vật với người chơi (WalkMode.js)
const MAX_PEOPLE = 60;        // bằng giới hạn mỗi tòa nhà của server (server/src/infra/presence.js)
const SEND_MS = 200;
const CLIPS = { idle: 'Idle', walk: 'Walk', run: 'Run', wave: 'Wave' };
const WALK_CLIP_SPEED = 1.7;  // m/s mà động tác Walk khớp bước chân
const DETAIL_RANGE = 20;
const SHADOW_RANGE = 45;
const LABEL_WALK = 40;        // m: đang đi dạo thì chỉ hiện tên người cùng tầng, ở gần…
const LABEL_ORBIT = 200;      // …đang xem toàn cảnh thì hiện hết, để biết mọi người ở đâu
const MAX_LABELS = 12;
const HEAD_ROOM = 0.7;        // m: camera chui vào đầu người khác thì không vẽ người đó
const WAVE_RANGE = 15;
const TOAST_MS = 6000;
const GREET_AGAIN_MS = 10_000;   // một người vẫy liên tục thì chỉ báo một lần trong khoảng này
const _sphere = new THREE.Sphere(new THREE.Vector3(), 2.6);
const _head = new THREE.Vector3();
const _frustum = new THREE.Frustum();
const _view = new THREE.Matrix4();

/**
 * Người thật đang đi dạo cùng tòa nhà (docs/decisions/009). Đang đi bộ thì gửi chỗ đứng của mình 5 lần / giây; xem toàn cảnh
 * thì chỉ nhìn, không ai thấy mình. Khác bot: nhãn có tên, không có chữ "Bot"; đi xuyên qua được, để không ai chặn cửa của ai.
 * Nghe: 'world:ready', 'walk:state', 'walk:waved', 'realtime:status', 'people:list'. Phát: 'walk:locate', 'walk:wave'.
 */
export class PeopleFeature {
  init(ctx) {
    this.ctx = ctx;
    this.people = new Map();         // mã kết nối -> { id, name, track, figure, at }
    this.spare = [];                 // nhân vật của người đã rời đi, dành cho người tới sau
    this.you = null;                 // mã của mình; null = chưa nối được, hoặc server bản cũ không có kênh này
    this.walking = false;
    this.sent = null;
    this.sentAt = 0;
    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);

    this.toastText = h('span', null);
    const key = matchMedia('(pointer: coarse)').matches ? '' : ' (C)';
    this.toast = h('div', { class: 'people-toast ui-glass ui-glass--solid', 'data-keep-clear': '', hidden: true }, this.toastText,
      h('button', { type: 'button', class: 'ui-pill ui-pill--secondary ui-pill--sm', onClick: () => ctx.bus.emit('walk:wave') }, `Chào lại${key}`));
    this.live = h('div', { class: 'people-live', role: 'status' }, this.toast);
    ctx.uiRoot.append(this.live);

    this.off = [
      ctx.bus.on('world:ready', (world) => this.start(world)),
      ctx.bus.on('walk:state', ({ active }) => this.setWalking(active)),
      ctx.bus.on('walk:waved', () => this.hideToast()),
      ctx.bus.on('realtime:status', ({ state }) => { if (state !== 'ready') this.disconnect(); }),
      ctx.bus.on('people:list', (reply) => reply([...this.people.values()].filter((p) => p.at)
        .map((p) => ({ id: p.id, name: p.name, x: p.at.x, z: p.at.z })))),
    ];
  }

  start(world) {
    this.building = world.buildings.get('b1') ?? [...world.buildings.values()][0];
    if (!this.building) return;
    this.channel = `presence:${this.building.id}`;
    this.unsubscribe = this.ctx.realtime.subscribe(this.channel, (events) => {
      for (const event of events) if (event.type === 'people') this.receive(event);
    });
  }

  setWalking(active) {
    this.walking = active;
    this.sent = null;
    if (active) return;
    this.hideToast();
    if (this.you) this.ctx.realtime.publish(this.channel, { type: 'leave' });
  }

  // ---------- Nhận ----------

  receive({ full, you, names, moves, gone }) {
    const now = performance.now();
    if (full) {                                  // vừa nối (lại): mã của mình đã đổi, danh sách này là đầy đủ
      this.you = you;
      this.sent = null;
      const present = new Set(names.map(([id]) => id));
      for (const id of [...this.people.keys()]) if (!present.has(id)) this.remove(id);
    }
    for (const [id, name] of names) if (id !== this.you) this.rename(id, name);
    for (const [id, x, y, z, heading, action] of moves) {
      const person = this.people.get(id);
      if (!person) continue;
      if (action === 'wave' && person.action && person.action !== 'wave') this.greeted(person, now);
      person.action = action;
      person.track.push({ x, y, z, heading, action }, now);
    }
    for (const id of gone) this.remove(id);
  }

  rename(id, name) {
    let person = this.people.get(id);
    if (!person) {
      person = { id, track: new Track(), figure: null, at: null, action: null, labelled: false, distance: Infinity, greetedAt: -Infinity };
      person.text = h('span', null);
      person.label = this.anchors.add({ el: h('div', { class: 'people-label' }, person.text), position: [0, 0, 0], visible: () => person.labelled });
      this.people.set(id, person);
      this.loadModel();
    }
    person.name = name ?? guestName(id);
    person.text.textContent = person.name;
  }

  remove(id) {
    const person = this.people.get(id);
    if (!person) return;
    this.people.delete(id);
    person.label.remove();
    if (!person.figure) return;
    person.figure.drawn = null;
    person.figure.casts = false;
    this.spare.push(person.figure);
  }

  disconnect() {
    this.you = null;
    for (const id of [...this.people.keys()]) this.remove(id);
  }

  /** Dựng nhân vật khi có người đầu tiên: đi một mình thì không tốn gì thêm. */
  loadModel() {
    this.loading ??= Promise.all([this.ctx.assets.loadGLTF(MODEL), loadSimplifier()]).then(([gltf, simplifier]) => {
      if (this.disposed) return;
      this.model = new CrowdModel(gltf, MAX_PEOPLE, simplifier);
      this.ctx.engine.scene.add(...this.model.meshes);
    }).catch((error) => {
      this.loading = null;                       // người tới sau thì thử lại
      console.warn('Không tải được nhân vật của người khác:', error);
    });
  }

  figureFor(person) {
    if (!person.figure && this.model) {
      person.figure = this.spare.pop() ?? (this.model.figures.length < MAX_PEOPLE ? this.model.add(OUTFITS[0]) : null);
    }
    return person.figure;
  }

  // ---------- Vẫy tay ----------

  /** Có người vẫy: chỉ báo khi mình đang đi dạo, cùng tầng và đứng gần. */
  greeted(person, now) {
    const me = this.me();
    if (!me || !person.at || now - person.greetedAt < GREET_AGAIN_MS) return;
    if (Math.abs(person.at.y - me.y) > 2 || Math.hypot(person.at.x - me.x, person.at.z - me.z) > WAVE_RANGE) return;
    person.greetedAt = now;
    this.toastText.textContent = `${person.name} vẫy tay chào bạn`;
    this.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.hideToast(), TOAST_MS);
  }

  hideToast() {
    clearTimeout(this.toastTimer);
    this.toast.hidden = true;
  }

  // ---------- Gửi ----------

  /** Chỗ mình đứng (toạ độ thế giới), null khi không đi dạo. */
  me() {
    if (!this.walking) return null;
    let me = null;
    this.ctx.bus.emit('walk:locate', (eye, feetY, { facing, motion }) => { me = { x: eye.x, y: feetY, z: eye.z, facing, motion }; });
    return me;
  }

  report(now) {
    if (!this.you || !this.walking || now - this.sentAt < SEND_MS) return;
    const me = this.me();
    if (!me) return;
    const o = this.building.root.position;
    const at = [me.x - o.x, me.y - o.y, me.z - o.z, me.facing].map((v) => Math.round(v * 100) / 100);
    const message = { type: 'move', at, do: me.motion.toLowerCase(), showName: showsName() };
    const key = JSON.stringify(message);
    if (key === this.sent) return;               // đứng yên thì không gửi gì
    if (this.ctx.realtime.publish(this.channel, message)) { this.sent = key; this.sentAt = now; }
  }

  // ---------- Vẽ ----------

  update(dt) {
    const now = performance.now();
    this.report(now);
    if (!this.people.size) { this.model?.update(); return; }
    const { camera } = this.ctx.engine;
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const o = this.building.root.position;
    const labels = [];
    for (const person of this.people.values()) {
      person.labelled = false;
      const s = person.track.at(now);
      if (!s) continue;
      const at = person.at = { x: o.x + s.x, y: o.y + s.y, z: o.z + s.z };
      _sphere.center.set(at.x, at.y + 0.95, at.z);
      person.distance = camera.position.distanceTo(_sphere.center);
      const inView = _frustum.intersectsSphere(_sphere);
      const figure = this.figureFor(person);
      if (figure) {
        figure.play(CLIPS[s.action], s.action === 'walk' ? THREE.MathUtils.clamp(s.speed / WALK_CLIP_SPEED, 0.4, 1.6) : 1);
        figure.advance(dt);
        const inside = Math.hypot(camera.position.x - at.x, camera.position.z - at.z) < HEAD_ROOM && person.distance < 1.2;
        figure.drawn = !inView || inside ? null : person.distance < DETAIL_RANGE ? 'near' : 'far';
        figure.casts = inView && person.distance < SHADOW_RANGE;
        if (inView) { figure.place(at.x, at.y, at.z, s.heading); figure.pose(); }
      }
      const near = this.walking ? person.distance < LABEL_WALK && Math.abs(camera.position.y - at.y - 1.6) < 2.5 : person.distance < LABEL_ORBIT;
      _head.set(at.x, at.y + 1.98, at.z);
      if (near && _frustum.containsPoint(_head)) {           // người khuất ngoài mép màn hình không chiếm suất nhãn
        person.label.setPosition(_head);
        labels.push(person);
      }
    }
    labels.sort((a, b) => a.distance - b.distance).slice(0, MAX_LABELS).forEach((person) => { person.labelled = true; });
    this.model?.update();
    this.anchors.update();
  }

  dispose() {
    this.disposed = true;
    this.off.forEach((f) => f());
    this.unsubscribe?.();
    clearTimeout(this.toastTimer);
    this.disconnect();
    this.model?.dispose();
    this.anchors.dispose();
    this.live.remove();
  }
}
