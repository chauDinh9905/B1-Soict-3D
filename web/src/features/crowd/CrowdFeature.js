import * as THREE from 'three';
import { h } from '../../ui/dom.js';
import { Anchor3D } from '../../ui/components/Anchor3D.js';
import { BODY_GAP, FLOOR2, FLOOR3, SEATED_GAP, Walker } from './routes.js';
import { CAST, Performer, audience, inHall } from './activities.js';
import { CrowdModel, OUTFITS } from './character.js';
import './crowd.css';

const MODELS = ['/models/characters/HUST_Character.glb', '/models/characters/HUST_Female_Character.glb'];
const DETAIL_RANGE = 20;      // m: gần hơn thì vẽ chi tiết mặt, tay, chữ trên áo
const INDOOR_DETAIL_RANGE = 10;
const SHADOW_RANGE = 45;
const LABEL_RANGE = 12;       // nhãn "Bot": không để người xem tưởng là người thật
const SEATED_LABEL_RANGE = 5; // giảng đường đông người: chỉ hiện nhãn của người ngồi gần
const MAX_LABELS = 8;         // chỗ đông chỉ hiện nhãn của những người gần nhất
const BODY_RADIUS = 1.4, SHADOW_RADIUS = 2.6;   // quả cầu bao một người ở mọi động tác; tính cả bóng đổ
const STOREY = 3.5;           // cao hơn sàn từng này là đã sang tầng trên
const HALL_DOORS = [{ x: 1.06, z: 10.1 }, { x: -6.3, z: 9.7 }], DOOR_RANGE = 7;   // đứng gần cửa giảng đường thì thấy người bên trong
const _sphere = new THREE.Sphere();
const _frustum = new THREE.Frustum();
const _view = new THREE.Matrix4();
const WALK_CLIP_SPEED = 1.7;  // tốc độ (m/s) mà động tác Walk khớp bước chân, bằng CONFIG.WALK.speed

/** Bộ rút gọn lưới của meshoptimizer; trình duyệt không chạy được thì vẽ lưới gốc. */
async function loadSimplifier() {
  try {
    const { MeshoptSimplifier } = await import('three/addons/libs/meshopt_simplifier.module.js');
    await MeshoptSimplifier.ready;
    return MeshoptSimplifier;
  } catch (error) {
    console.warn('Không rút gọn được lưới bot:', error);
    return null;
  }
}

/**
 * Sinh viên mô phỏng (bot) ở sân, sảnh, tầng 2–3 và giảng đường, chạy hoàn toàn trên trình duyệt: mỗi máy thấy một nhóm khác nhau.
 * Người đi lại: routes.js; người có việc riêng (giảng bài, tự học...): activities.js; động tác: poses.js; model: character.js.
 * Cả đám đông vẽ bằng vài lệnh (character.js) nên thêm bot gần như không tốn thêm lệnh vẽ.
 * Người chơi và bot không đi xuyên qua nhau: người chơi hỏi chỗ đứng của bot gần đó qua 'crowd:near' (WalkMode.js), bot thì
 * dừng trước mặt người chơi rồi quay lại (routes.js). Bot với bot vẫn đi xuyên qua nhau.
 * Bot dừng lại vẫy tay khi người chơi tới gần hoặc vẫy tay trước. Số lượng: CONFIG.CROWD.
 * Nghe: 'world:ready', 'walk:state', 'walk:waved', 'crowd:near'. Phát: 'walk:locate'.
 */
export class CrowdFeature {
  init(ctx) {
    this.ctx = ctx;
    this.bots = [];
    this.models = [];
    this.walking = false;
    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.off = [
      ctx.bus.on('world:ready', () => this.load().catch((error) => console.warn('Không tạo được bot:', error))),
      ctx.bus.on('walk:state', ({ active }) => { this.walking = active; }),
      ctx.bus.on('crowd:near', ({ x, y, z, range, reply }) => reply(this.near(x, y, z, range))),
      ctx.bus.on('walk:waved', () => {
        const player = this.player();
        if (player) this.bots.forEach(({ person, visible }) => { if (visible) person.answer(player); });
      }),
    ];
  }

  async load() {
    const { CROWD } = this.ctx.config;
    const amount = matchMedia('(pointer: coarse)').matches ? CROWD.mobile : CROWD.desktop;
    this.building = this.ctx.world.buildings.get('b1');
    if (!this.building || !(amount.ground || amount.floor || amount.hall || amount.cast)) return;
    const loaded = await Promise.allSettled(MODELS.map((url) => this.ctx.assets.loadGLTF(url)));
    const gltfs = loaded.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!gltfs.length) throw loaded[0].reason;
    const simplifier = await loadSimplifier();
    if (this.disposed) return;
    const people = [];
    for (const [zone, count] of [['ground', amount.ground], ['floor2', amount.floor], ['floor3', amount.floor]]) {
      for (let i = 0; i < count; i++) people.push(new Walker(Math.random, zone));
    }
    for (const zone of ['ground', 'floor2', 'floor3', 'hall']) {
      const cast = CAST.filter((spec) => spec.zone === zone);
      people.push(...cast.slice(0, Math.ceil(cast.length * amount.cast)).map((spec) => new Performer(spec)));
    }
    people.push(...audience(amount.hall).map((spec) => new Performer(spec)));
    this.models = gltfs.map((gltf) => new CrowdModel(gltf, Math.ceil(people.length / gltfs.length), simplifier));
    this.models.forEach((model) => this.ctx.engine.scene.add(...model.meshes));
    this.bots = people.map((person, i) => this.dress(person, i));
    this.zones = people.reduce((m, p) => m.set(p.zone, [...(m.get(p.zone) ?? []), p]), new Map());
  }

  dress(person, i) {
    const model = i % this.models.length;
    const outfit = OUTFITS[(Math.floor(i / this.models.length) + model * 2) % OUTFITS.length];   // hai bot liền nhau khác màu áo
    const bot = { person, figure: this.models[model].add(outfit, person.props), distance: Infinity, visible: false, labelled: false };
    const el = h('div', { class: 'crowd-label' }, h('span', null, person.label ? `Bot · ${person.label}` : 'Bot'));
    bot.label = this.anchors.add({ el, position: [0, 0, 0], visible: () => bot.labelled });
    return bot;
  }

  /** Chỗ người chơi đứng, trong toạ độ tòa nhà như Walker. */
  player() {
    if (!this.walking) return null;
    let at = null;
    this.ctx.bus.emit('walk:locate', (eye, feetY) => { at = { x: eye.x, y: feetY, z: eye.z }; });
    if (at) { at.x -= this.building.root.position.x; at.z -= this.building.root.position.z; }
    return at;
  }

  /** Bot đang hiện, cùng tầng, trong khoảng range (m) quanh điểm (x, z) của thế giới; y = độ cao chân. */
  near(x, y, z, range) {
    if (!this.bots.length) return [];
    const o = this.building.root.position;
    return this.bots.filter(({ person: p, visible }) => visible && Math.abs(o.y + p.y - y) < 1 && Math.hypot(o.x + p.x - x, o.z + p.z - z) < range)
      .map(({ person: p }) => ({ x: o.x + p.x, z: o.z + p.z, gap: p.seated ? SEATED_GAP : BODY_GAP }));
  }

  /** Khu nào đang có thể nhìn thấy (camera đã đổi về toạ độ tòa nhà). */
  zoneVisible(zone, eye) {
    const { interiors } = this.building;
    const inside = !!interiors.giangduong && inHall(eye);
    if (zone === 'ground') return !inside;             // giảng đường không có cửa sổ nhìn ra ngoài
    const y = zone === 'floor2' ? FLOOR2 : FLOOR3;
    const sameFloor = eye.y > y - 0.3 && eye.y < y + STOREY;
    if (zone === 'hall') return inside || (!!interiors.giangduong && sameFloor && HALL_DOORS.some((d) => Math.hypot(eye.x - d.x, eye.z - d.z) < DOOR_RANGE));
    return !!interiors.lophoc && (sameFloor || (inside && zone === 'floor3'));
  }

  update(dt) {
    if (!this.bots.length) return;
    const player = this.player();
    const { camera } = this.ctx.engine;
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const origin = this.building.root.position;
    const eye = { x: camera.position.x - origin.x, y: camera.position.y - origin.y, z: camera.position.z - origin.z };
    const seen = Object.fromEntries([...this.zones.keys()].map((zone) => [zone, this.zoneVisible(zone, eye)]));
    const hallLoaded = !!this.building.interiors.sanh;
    const eyeInHall = inHall(eye);
    const labels = [];
    for (const bot of this.bots) {
      const { person, figure } = bot;
      person.update(dt, this.zones.get(person.zone), player);
      figure.play(person.clip, person.state === 'walk' ? person.speed / WALK_CLIP_SPEED : 1);
      figure.advance(dt);
      figure.drawn = null;
      figure.casts = bot.labelled = false;
      const visible = seen[person.zone] && (person.zone !== 'ground' || hallLoaded || !person.inside)
        && (person.zone !== 'floor3' || !eyeInHall || inHall(person));
      bot.visible = visible;
      if (!visible) continue;
      const x = origin.x + person.x, y = origin.y + person.y, z = origin.z + person.z;
      _sphere.center.set(x, y + 0.95, z);
      bot.distance = camera.position.distanceTo(_sphere.center);
      const indoors = person.zone !== 'ground';       // trên lầu không có nắng: khỏi đổ bóng
      _sphere.radius = SHADOW_RADIUS;
      figure.casts = !indoors && bot.distance < SHADOW_RANGE && _frustum.intersectsSphere(_sphere);
      _sphere.radius = BODY_RADIUS;
      if (_frustum.intersectsSphere(_sphere)) figure.drawn = bot.distance < (indoors ? INDOOR_DETAIL_RANGE : DETAIL_RANGE) ? 'near' : 'far';
      if (!figure.drawn && !figure.casts) continue;
      figure.place(x, y, z, person.heading);
      figure.pose();
      // Nhãn là chữ phủ lên màn hình nên hiện xuyên sàn, xuyên tường: chỉ bật cho bot cùng tầng, cùng phía cửa giảng đường
      if (figure.drawn && bot.distance < (person.seated ? SEATED_LABEL_RANGE : LABEL_RANGE)
        && Math.abs(eye.y - person.y - 1.6) < 2.5 && inHall(person) === eyeInHall) {
        bot.label.setPosition([x, y + (person.seated ? 1.5 : 1.95), z]);
        labels.push(bot);
      }
    }
    labels.sort((a, b) => a.distance - b.distance).slice(0, MAX_LABELS).forEach((bot) => { bot.labelled = true; });
    this.models.forEach((model) => model.update());
    this.anchors.update();
  }

  dispose() {
    this.disposed = true;
    this.off.forEach((f) => f());
    this.models.forEach((model) => model.dispose());
    this.bots = [];
    this.anchors.dispose();
  }
}
