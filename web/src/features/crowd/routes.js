// Đường đi của bot quanh B1 – thuần toán, không đụng Three.js để test được bằng node.
//
// Toạ độ tiện dùng: d = mét ra phía trước tính từ góc trong chữ V, a = mét sang đông của trục đối xứng.
// CORNER và AXIS chép từ blender/buildings/b1/b1/layout.py (y bắc của Blender = −z của Three.js).
// Đổi footprint hay cửa sảnh bên Blender thì sửa lại các điểm dưới đây rồi đi thử trên web.
const CORNER = { x: -2.9, z: 14.1 };
const LEN = Math.hypot(0.057, 0.998);
const AXIS = { x: 0.057 / LEN, z: -0.998 / LEN };
const H = Math.SQRT1_2;

/** (d, a) → toạ độ cục bộ của tòa nhà (Three.js). */
export const toLocal = (d, a) => ({ x: CORNER.x + AXIS.x * d - AXIS.z * a, z: CORNER.z + AXIS.z * d + AXIS.x * a });

/** Điểm theo cánh nhà: s = dọc cánh tính từ góc V, t = về phía sau tính từ mặt trước (âm = ngoài sân trước). */
const arm = (side, s, t) => ({ d: (s - t) * H, a: side * (s + t) * H });

const HALL = 0.75;                                                  // cao độ sàn sảnh = 5 bậc × 0.15 m
const node = (d, a, y = 0, extra = {}) => ({ d, a, y, ...extra });  // inside: trong sảnh; stop: có thể đứng lại

export const NODES = {
  // Sân trước
  yard: node(34, 0, 0, { stop: true }),
  yardFar: node(48, 4, 0, { stop: true }),
  yardW: node(42, -17, 0, { stop: true }),
  yardE: node(42, 17, 0, { stop: true }),
  // Bậc thềm, hiên, cửa chính
  stepLow: node(27.6, 0),
  stepTop: node(25.5, 0, HALL),
  porchW: node(21.5, -2.5, HALL),
  porchE: node(21.5, 2.5, HALL),
  // Trong sảnh
  inW: node(16.5, -2.5, HALL, { inside: true }),
  inE: node(16.5, 2.5, HALL, { inside: true }),
  hallW: node(12, -6, HALL, { inside: true, stop: true }),
  hallE: node(12, 6, HALL, { inside: true, stop: true }),
  hallMid: node(9, 0, HALL, { inside: true, stop: true }),
  gate: node(3, 0, HALL, { inside: true }),
  backW: node(1.8, -3.9, HALL, { inside: true, stop: true }),
  backE: node(1.8, 3.9, HALL, { inside: true, stop: true }),
};
// Vòng quanh tòa nhà, hai cánh đối xứng: dọc mặt trước, đầu hồi, mặt sau
for (const [k, side] of [['W', -1], ['E', 1]]) {
  for (const [name, s, t] of [['front1', 33, -6], ['front2', 47, -6], ['end1', 55, 0], ['end2', 55, 14], ['back1', 47, 19], ['back2', 18, 19]]) {
    const p = arm(side, s, t);
    NODES[name + k] = node(p.d, p.a, 0, { stop: name === 'front2' });
  }
}
NODES.rear = node(-27, 0, 0, { stop: true });

// [từ, đến, độ hay đi]: chỗ người xem hay nhìn (sân trước, cửa, sảnh) đông hơn phía sau
export const EDGES = [
  ['yard', 'yardFar', 2], ['yard', 'yardW', 2], ['yard', 'yardE', 2], ['yardFar', 'yardW', 1], ['yardFar', 'yardE', 1],
  ['yard', 'stepLow', 4], ['stepLow', 'stepTop', 4], ['stepTop', 'porchW', 2], ['stepTop', 'porchE', 2],
  ['porchW', 'inW', 2], ['porchE', 'inE', 2],
  ['inW', 'hallW', 2], ['inE', 'hallE', 2], ['inW', 'hallMid', 2], ['inE', 'hallMid', 2], ['hallW', 'hallMid', 1], ['hallE', 'hallMid', 1],
  ['hallMid', 'gate', 2], ['gate', 'backW', 2], ['gate', 'backE', 2],
  ...['W', 'E'].flatMap((k) => [
    ['yard' + k, 'front1' + k, 1.5], ['yard' + k, 'front2' + k, 1.5], ['front1' + k, 'front2' + k, 1.5],
    ['front2' + k, 'end1' + k, 0.7], ['end1' + k, 'end2' + k, 0.7], ['end2' + k, 'back1' + k, 0.7],
    ['back1' + k, 'back2' + k, 0.7], ['back2' + k, 'rear', 0.7],
  ]),
];

const NEXT = new Map(Object.keys(NODES).map((id) => [id, []]));
for (const [a, b, weight] of EDGES) { NEXT.get(a).push({ to: b, weight }); NEXT.get(b).push({ to: a, weight }); }

function pickWeighted(list, random) {
  let r = random() * list.reduce((sum, e) => sum + e.weight, 0);
  for (const e of list) { r -= e.weight; if (r <= 0) return e; }
  return list[list.length - 1];
}

/** Điểm kế tiếp: không quay lại ngay chỗ vừa rời, trừ ngõ cụt. */
export function nextNode(from, previous, random = Math.random) {
  const all = NEXT.get(from);
  const forward = all.filter((e) => e.to !== previous);
  return pickWeighted(forward.length ? forward : all, random).to;
}

export const LANE = 0.35;         // đi lệch về bên phải để hai người ngược chiều không đâm nhau
const ARRIVE = 0.4;
const PERSONAL = 1.1;             // giữ khoảng cách với người phía trước
const ANSWER_RANGE = 6;     // m: người chơi vẫy tay thì bot trong khoảng này chào lại

const aim = (from, to) => {
  const p = toLocal(NODES[from].d, NODES[from].a), q = toLocal(NODES[to].d, NODES[to].a);
  const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  const ux = (q.x - p.x) / len, uz = (q.z - p.z) / len;
  return { p, x: q.x - uz * LANE, z: q.z + ux * LANE, startX: p.x - uz * LANE, startZ: p.z + ux * LANE, ux, uz, len };
};

/** Một người đi theo mạng đường. state: 'walk' | 'idle' (đứng nghỉ) | 'greet' (dừng chào người chơi). */
export class Walker {
  constructor(random = Math.random) {
    this.random = random;
    const start = pickWeighted(EDGES.map(([from, to, w]) => ({ from, to, weight: w * aim(from, to).len })), random);
    const [from, to] = random() < 0.5 ? [start.from, start.to] : [start.to, start.from];
    this.speed = 1.1 + random() * 0.4;
    this.state = 'walk';
    this.wait = 0;
    this.greetAgain = 0;
    this.head(from, to);
    const t = random();
    this.x = this.leg.startX + (this.leg.x - this.leg.startX) * t;
    this.z = this.leg.startZ + (this.leg.z - this.leg.startZ) * t;
    this.heading = Math.atan2(this.leg.ux, this.leg.uz);
    this.y = this.floor();
  }

  head(from, to) { this.from = from; this.to = to; this.leg = aim(from, to); }

  /** Đang ở trong sảnh (chỉ vẽ khi khối sảnh đã nạp). */
  get inside() { return !!(NODES[this.from].inside || NODES[this.to].inside); }

  floor() {
    const { p, ux, uz, len } = this.leg;
    const t = Math.min(1, Math.max(0, ((this.x - p.x) * ux + (this.z - p.z) * uz) / len));
    return NODES[this.from].y + (NODES[this.to].y - NODES[this.from].y) * t;
  }

  /**
   * others: các Walker khác. player: {x, y, z} trong toạ độ tòa nhà, hoặc null khi không ở chế độ đi bộ.
   */
  update(dt, others = [], player = null) {
    this.greetAgain -= dt;
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.state === 'greet' && player) this.turn(player.x - this.x, player.z - this.z, dt);
      if (this.wait <= 0) this.state = 'walk';
      return;
    }
    if (player && this.greetAgain <= 0 && Math.abs(player.y - this.y) < 1
      && Math.hypot(player.x - this.x, player.z - this.z) < 1.8) {
      this.greet();
      return;
    }
    const dx = this.leg.x - this.x, dz = this.leg.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < ARRIVE) {
      const here = this.to;
      this.head(here, nextNode(here, this.from, this.random));
      const taken = others.some((o) => o !== this && o.state !== 'walk' && Math.hypot(o.x - this.x, o.z - this.z) < 3);
      if (NODES[here].stop && !taken && this.random() < 0.3) { this.state = 'idle'; this.wait = 3 + this.random() * 8; }
      return;
    }
    const ux = dx / dist, uz = dz / dist;
    const step = Math.min(this.paceBehind(others, ux, uz) * dt, dist);
    this.x += ux * step;
    this.z += uz * step;
    // Sang cạnh mới hơi sớm (ARRIVE) nên cao độ có thể lệch vài cm: lên xuống tối đa 1 m/s cho khỏi giật
    this.y += Math.max(-dt, Math.min(dt, this.floor() - this.y));
    this.turn(ux, uz, dt);
  }

  /** Dừng lại, quay về phía người chơi và vẫy tay. */
  greet() {
    this.state = 'greet';
    this.wait = 2;                    // đúng một lượt động tác Wave
    this.greetAgain = 20;
  }

  /** Người chơi vừa vẫy tay: ở gần, cùng tầng thì chào lại. */
  answer(player) {
    if (this.state === 'greet' || Math.abs(player.y - this.y) >= 1) return;
    if (Math.hypot(player.x - this.x, player.z - this.z) < ANSWER_RANGE) this.greet();
  }

  /** Người đi cùng chiều ngay phía trước chậm hơn thì đi theo tốc độ của họ. */
  paceBehind(others, ux, uz) {
    for (const o of others) {
      if (o === this || o.state !== 'walk' || o.speed >= this.speed) continue;
      const ox = o.x - this.x, oz = o.z - this.z;
      const ahead = ox * ux + oz * uz;
      if (ahead > 0 && ahead < PERSONAL && Math.abs(ox * uz - oz * ux) < 0.5
        && Math.sin(o.heading) * ux + Math.cos(o.heading) * uz > 0.5) return o.speed;
    }
    return this.speed;
  }

  turn(dx, dz, dt) {
    const diff = Math.atan2(dx, dz) - this.heading;
    this.heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-8 * dt));
  }
}
