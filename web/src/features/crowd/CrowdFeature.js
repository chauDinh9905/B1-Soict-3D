import { h } from '../../ui/dom.js';
import { Anchor3D } from '../../ui/components/Anchor3D.js';
import { FLOOR2, FLOOR3, Walker } from './routes.js';
import { CAST, Performer, inHall } from './activities.js';
import { Character, OUTFITS, buildTemplate } from './character.js';
import './crowd.css';

const MODELS = ['/models/characters/HUST_Character.glb', '/models/characters/HUST_Female_Character.glb'];
const DETAIL_RANGE = 20;      // m: gần hơn thì vẽ chi tiết mặt, tay, chữ trên áo
const INDOOR_DETAIL_RANGE = 10;
const SHADOW_RANGE = 45;
const LABEL_RANGE = 12;       // nhãn "Bot": không để người xem tưởng là người thật
const SEATED_LABEL_RANGE = 5; // giảng đường đông người: chỉ hiện nhãn của người ngồi gần
const DRESS_PER_FRAME = 2;    // tạo model rải ra nhiều khung hình cho khỏi khựng
const STOREY = 3.5;           // cao hơn sàn từng này là đã sang tầng trên
const HALL_DOORS = [{ x: 1.06, z: 10.1 }, { x: -6.3, z: 9.7 }], DOOR_RANGE = 7;   // đứng gần cửa giảng đường thì thấy người bên trong
const WALK_CLIP_SPEED = 1.7;  // tốc độ (m/s) mà động tác Walk khớp bước chân, bằng CONFIG.WALK.speed

/**
 * Sinh viên mô phỏng (bot) ở sân, sảnh, tầng 2–3 và giảng đường, chạy hoàn toàn trên trình duyệt: mỗi máy thấy một nhóm khác nhau.
 * Người đi lại: routes.js; người có việc riêng (giảng bài, tự học...): activities.js; động tác: poses.js; model: character.js.
 * Bot đi xuyên qua nhau và qua người chơi (không va chạm), nhưng dừng lại
 * vẫy tay khi người chơi tới gần hoặc vẫy tay trước. Số lượng: CONFIG.CROWD.
 * Nghe: 'world:ready', 'walk:state', 'walk:waved'. Phát: 'walk:locate'.
 */
export class CrowdFeature {
  init(ctx) {
    this.ctx = ctx;
    this.bots = [];
    this.templates = new Map();
    this.frame = 0;
    this.walking = false;
    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.off = [
      ctx.bus.on('world:ready', () => this.load().catch((error) => console.warn('Không tạo được bot:', error))),
      ctx.bus.on('walk:state', ({ active }) => { this.walking = active; }),
      ctx.bus.on('walk:waved', () => {
        const player = this.player();
        if (player) this.bots.forEach(({ person, character }) => { if (character?.root.visible) person.answer(player); });
      }),
    ];
  }

  async load() {
    const { CROWD } = this.ctx.config;
    const amount = matchMedia('(pointer: coarse)').matches ? CROWD.mobile : CROWD.desktop;
    this.building = this.ctx.world.buildings.get('b1');
    if (!this.building || !(amount.ground || amount.floor || amount.cast)) return;
    const loaded = await Promise.allSettled(MODELS.map((url) => this.ctx.assets.loadGLTF(url)));
    this.models = loaded.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!this.models.length) throw loaded[0].reason;
    if (this.disposed) return;
    const people = [];
    for (const [zone, count] of [['ground', amount.ground], ['floor2', amount.floor], ['floor3', amount.floor]]) {
      for (let i = 0; i < count; i++) people.push(new Walker(Math.random, zone));
    }
    for (const zone of ['ground', 'floor2', 'floor3', 'hall']) {
      const cast = CAST.filter((spec) => spec.zone === zone);
      people.push(...cast.slice(0, Math.ceil(cast.length * amount.cast)).map((spec) => new Performer(spec)));
    }
    this.bots = people.map((person, i) => ({ person, character: null, look: i }));
    this.zones = people.reduce((m, p) => m.set(p.zone, [...(m.get(p.zone) ?? []), p]), new Map());
  }

  /** Model chỉ được tạo khi người xem tới khu của bot lần đầu. */
  dress(bot) {
    const model = bot.look % this.models.length;
    const outfit = (Math.floor(bot.look / this.models.length) + model * 2) % OUTFITS.length;   // hai bot liền nhau khác màu áo
    const key = `${model}-${outfit}`;
    if (!this.templates.has(key)) this.templates.set(key, buildTemplate(this.models[model], OUTFITS[outfit]));
    const character = new Character(this.templates.get(key), bot.person.props);
    bot.character = character;
    this.ctx.engine.scene.add(character.root);
    const text = bot.person.label ? `Bot · ${bot.person.label}` : 'Bot';
    const el = h('div', { class: 'crowd-label' }, h('span', null, text));
    bot.label = this.anchors.add({
      el, position: [0, 0, 0], maxDistance: bot.person.seated ? SEATED_LABEL_RANGE : LABEL_RANGE, visible: () => character.root.visible && bot.sameRoom,
    });
  }

  /** Chỗ người chơi đứng, trong toạ độ tòa nhà như Walker. */
  player() {
    if (!this.walking) return null;
    let at = null;
    this.ctx.bus.emit('walk:locate', (eye, feetY) => { at = { x: eye.x, y: feetY, z: eye.z }; });
    if (at) { at.x -= this.building.root.position.x; at.z -= this.building.root.position.z; }
    return at;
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
    this.frame++;
    const player = this.player();
    const camera = this.ctx.engine.camera.position;
    const origin = this.building.root.position;
    const eye = { x: camera.x - origin.x, y: camera.y - origin.y, z: camera.z - origin.z };
    const seen = Object.fromEntries([...this.zones.keys()].map((zone) => [zone, this.zoneVisible(zone, eye)]));
    const hallLoaded = !!this.building.interiors.sanh;
    const eyeInHall = inHall(eye);
    let dressed = 0;
    this.bots.forEach((bot, i) => {
      const { person } = bot;
      person.update(dt, this.zones.get(person.zone), player);
      const visible = seen[person.zone] && (person.zone !== 'ground' || hallLoaded || !person.inside)
        && (person.zone !== 'floor3' || !eyeInHall || inHall(person));
      if (!bot.character) {
        if (!visible || dressed >= DRESS_PER_FRAME) return;
        dressed++;
        this.dress(bot);
      }
      const { character, label } = bot;
      const { root } = character;
      root.visible = visible;
      character.pending += dt;
      if (!visible) return;
      // Nhãn là chữ phủ lên màn hình nên hiện xuyên sàn, xuyên tường: chỉ bật cho bot cùng tầng, cùng phía cửa giảng đường
      bot.sameRoom = Math.abs(eye.y - person.y - 1.6) < 2.5 && inHall(person) === eyeInHall;
      root.position.set(origin.x + person.x, origin.y + person.y, origin.z + person.z);
      root.rotation.y = person.heading;
      label.setPosition([root.position.x, root.position.y + (person.seated ? 1.5 : 1.95), root.position.z]);
      character.play(person.clip, person.state === 'walk' ? person.speed / WALK_CLIP_SPEED : 1);
      const distance = camera.distanceTo(root.position);
      const indoors = person.zone !== 'ground';       // trên lầu không có nắng: khỏi đổ bóng
      character.setDetail(distance < (indoors ? INDOOR_DETAIL_RANGE : DETAIL_RANGE), !indoors && distance < SHADOW_RANGE);
      // Ở xa thì cập nhật khung xương thưa hơn: mắt không nhận ra, máy yếu đỡ việc
      const every = distance > 90 ? 4 : distance > 45 ? 2 : 1;
      if ((this.frame + i) % every) return;
      character.mixer.update(character.pending);
      character.pending = 0;
    });
    this.anchors.update();
  }

  dispose() {
    this.disposed = true;
    this.off.forEach((f) => f());
    this.bots.forEach((b) => b.character?.dispose());
    this.bots = [];
    this.anchors.dispose();
  }
}
