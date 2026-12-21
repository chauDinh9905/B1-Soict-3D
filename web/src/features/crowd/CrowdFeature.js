import { h } from '../../ui/dom.js';
import { Anchor3D } from '../../ui/components/Anchor3D.js';
import { Walker } from './routes.js';
import { Character, OUTFITS, buildTemplate } from './character.js';
import './crowd.css';

const MODELS = ['/models/characters/HUST_Character.glb', '/models/characters/HUST_Female_Character.glb'];
const DETAIL_RANGE = 20;      // m: gần hơn thì vẽ chi tiết mặt, tay, chữ trên áo
const SHADOW_RANGE = 45;
const LABEL_RANGE = 12;       // nhãn "Bot": không để người xem tưởng là người thật
const WALK_CLIP_SPEED = 1.7;  // tốc độ (m/s) mà động tác Walk khớp bước chân, bằng CONFIG.WALK.speed

/**
 * Sinh viên mô phỏng (bot) đi lại quanh B1 và trong sảnh, chạy hoàn toàn trên trình duyệt: mỗi máy thấy một nhóm khác nhau.
 * Đường đi ở routes.js, model ở character.js. Bot đi xuyên qua nhau và qua người chơi (không va chạm), nhưng dừng lại
 * vẫy tay khi người chơi tới gần hoặc vẫy tay trước. Số lượng: CONFIG.CROWD.
 * Nghe: 'world:ready', 'walk:state', 'walk:waved'. Phát: 'walk:locate'.
 */
export class CrowdFeature {
  init(ctx) {
    this.ctx = ctx;
    this.bots = [];
    this.walkers = [];
    this.frame = 0;
    this.walking = false;
    this.anchors = new Anchor3D(ctx.engine.camera, ctx.uiRoot);
    this.off = [
      ctx.bus.on('world:ready', () => this.load().catch((error) => console.warn('Không tạo được bot:', error))),
      ctx.bus.on('walk:state', ({ active }) => { this.walking = active; }),
      ctx.bus.on('walk:waved', () => {
        const player = this.player();
        if (player) this.bots.forEach(({ walker, character }) => { if (character.root.visible) walker.answer(player); });
      }),
    ];
  }

  async load() {
    const { CROWD } = this.ctx.config;
    const count = matchMedia('(pointer: coarse)').matches ? CROWD.mobile : CROWD.desktop;
    this.building = this.ctx.world.buildings.get('b1');
    if (!count || !this.building) return;
    const loaded = await Promise.allSettled(MODELS.map((url) => this.ctx.assets.loadGLTF(url)));
    const models = loaded.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!models.length) throw loaded[0].reason;
    if (this.disposed) return;
    const templates = new Map();
    for (let i = 0; i < count; i++) {
      const model = i % models.length;
      const outfit = Math.floor(i / models.length) % OUTFITS.length;
      const key = `${model}-${outfit}`;
      if (!templates.has(key)) templates.set(key, buildTemplate(models[model], OUTFITS[outfit]));
      this.addBot(new Character(templates.get(key)));
    }
  }

  addBot(character) {
    const walker = new Walker();
    const bot = { walker, character, distance: 0 };
    this.walkers.push(walker);
    this.ctx.engine.scene.add(character.root);
    const el = h('div', { class: 'crowd-label' }, h('span', null, 'Bot'));
    bot.label = this.anchors.add({ el, position: [0, 0, 0], maxDistance: LABEL_RANGE, visible: () => character.root.visible });
    this.bots.push(bot);
  }

  /** Chỗ người chơi đứng, trong toạ độ tòa nhà như Walker. */
  player() {
    if (!this.walking) return null;
    let at = null;
    this.ctx.bus.emit('walk:locate', (eye, feetY) => { at = { x: eye.x, y: feetY, z: eye.z }; });
    if (at) { at.x -= this.building.root.position.x; at.z -= this.building.root.position.z; }
    return at;
  }

  update(dt) {
    if (!this.bots.length) return;
    this.frame++;
    const player = this.player();
    const camera = this.ctx.engine.camera.position;
    const origin = this.building.root.position;
    const hallLoaded = !!this.building.interiors.sanh;
    this.bots.forEach(({ walker, character, label }, i) => {
      walker.update(dt, this.walkers, player);
      const { root } = character;
      root.position.set(origin.x + walker.x, origin.y + walker.y, origin.z + walker.z);
      root.rotation.y = walker.heading;
      root.visible = hallLoaded || !walker.inside;
      label.setPosition([root.position.x, root.position.y + 1.95, root.position.z]);
      character.pending += dt;
      if (!root.visible) return;
      if (walker.state === 'walk') character.play('Walk', walker.speed / WALK_CLIP_SPEED);
      else character.play(walker.state === 'greet' ? 'Wave' : 'Idle');
      const distance = camera.distanceTo(root.position);
      character.setDetail(distance < DETAIL_RANGE, distance < SHADOW_RANGE);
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
    this.bots.forEach((b) => b.character.dispose());
    this.bots = [];
    this.anchors.dispose();
  }
}
