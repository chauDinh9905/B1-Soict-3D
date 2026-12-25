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

/** Ngược lại: điểm đo thẳng trên model (Three.js) → { d, a }. */
export const fromLocal = (x, z) => ({
  d: (x - CORNER.x) * AXIS.x + (z - CORNER.z) * AXIS.z,
  a: (z - CORNER.z) * AXIS.x - (x - CORNER.x) * AXIS.z,
});

/** Điểm theo cánh nhà: s = dọc cánh tính từ góc V, t = về phía sau tính từ mặt trước (âm = ngoài sân trước). */
export const arm = (side, s, t) => ({ d: (s - t) * H, a: side * (s + t) * H });

export const HALL = 0.75;                      // cao độ sàn sảnh = 5 bậc × 0.15 m
export const FLOOR2 = 4.5, FLOOR3 = 8.1;       // sàn tầng 2, 3 (layout.level_top)
// inside: trong sảnh; stop: có thể đứng lại; narrow: cửa hẹp, đi giữa lối; wide: chỗ rộng, mỗi người một làn; zone: 'ground' (sân + sảnh) | 'floor2' | 'floor3'
const node = (d, a, y = 0, extra = {}) => ({ d, a, y, zone: 'ground', ...extra });

export const NODES = {
  // Sân trước
  yard: node(34, 0, 0, { stop: true, wide: true }),
  yardFar: node(48, 4, 0, { stop: true, wide: true }),
  yardW: node(42, -17, 0, { stop: true, wide: true }),
  yardE: node(42, 17, 0, { stop: true, wide: true }),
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
    NODES[name + k] = node(p.d, p.a, 0, { stop: name === 'front2', wide: true });
  }
}
NODES.rear = node(-27, 0, 0, { stop: true, wide: true });
// Tầng 2 và 3 cùng mặt bằng: sảnh thang máy, lối đi cạnh cầu thang, hành lang hai cánh
const CORRIDOR = 1.9;                          // giữa hành lang, tính từ mặt trước cánh nhà
for (const [zone, y] of [['floor2', FLOOR2], ['floor3', FLOOR3]]) {
  const put = (name, p, extra) => { NODES[zone + name] = node(p.d, p.a, y, { zone, ...extra }); };
  put('Mid', { d: -1.2, a: 0 }, { stop: true });
  put('West', { d: -1, a: -4.3 });              // vòng qua góc phòng giữa
  put('LiftE', { d: -1.9, a: 3.9 }, { stop: true });
  put('LiftW', { d: -4.3, a: -7 }, { stop: true });
  put('Pass', { d: -6.4, a: 0.7 });
  put('Window', { d: -8.2, a: 0.7 }, { stop: true });
  for (const [k, side] of [['W', -1], ['E', 1]]) {
    put('Corner' + k, arm(side, 7, CORRIDOR));
    put('Near' + k, arm(side, 17, CORRIDOR), { stop: true });
    put('Far' + k, arm(side, 31, CORRIDOR));
    put('End' + k, arm(side, 45, CORRIDOR), { stop: true });
  }
}
// Tầng 3: qua hai cửa phụ vào lối đi trước bục giảng đường
for (const [name, x, z, extra] of [
  ['hallDoorE', 1.06, 10.1, { narrow: true }], ['hallInE', 0.15, 9.1, { narrow: true }], ['hallFront', -2.6, 8.05, {}],
  ['hallInW', -5.3, 8.75, { narrow: true }], ['hallDoorW', -6.4, 9.8, { narrow: true }],
]) {
  const p = fromLocal(x, z);
  NODES[name] = node(p.d, p.a, FLOOR3, { zone: 'floor3', ...extra });
}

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
  ...['floor2', 'floor3'].flatMap((f) => [
    [f + 'Mid', f + 'LiftE', 2], [f + 'Mid', f + 'West', 2], [f + 'West', f + 'LiftW', 2], [f + 'Mid', f + 'Pass', 1], [f + 'Pass', f + 'Window', 1],
    ...['W', 'E'].flatMap((k) => [
      [f + 'Mid', f + 'Corner' + k, 2], [f + 'Corner' + k, f + 'Near' + k, 2],
      [f + 'Near' + k, f + 'Far' + k, 1], [f + 'Far' + k, f + 'End' + k, 1],
    ]),
  ]),
  ['floor3CornerE', 'hallDoorE', 1.5], ['hallDoorE', 'hallInE', 1.5], ['hallInE', 'hallFront', 1.5],
  ['hallFront', 'hallInW', 1.5], ['hallInW', 'hallDoorW', 1.5], ['hallDoorW', 'floor3CornerW', 1.5],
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
export const WIDE_LANE = 2.2;     // ngoài sân mỗi người lệch một khoảng khác nhau tới từng này, khỏi nối đuôi thành cụm
const ARRIVE = 0.4;
const PERSONAL = 1.1;             // giữ khoảng cách với người phía trước
export const BODY_GAP = 0.6;      // m: hai người (tâm tới tâm) không lại gần nhau hơn mức này; người ngồi chiếm ít chỗ hơn
export const SEATED_GAP = 0.4;
const STOP_GAP = 0.85;            // bot dừng trước người chơi từng này
const PATIENCE = 1.5;             // giây đợi người chơi tránh ra, rồi quay lại đường cũ
const ANSWER_RANGE = 6;           // m: người chơi vẫy tay thì bot trong khoảng này chào lại

const laneAt = (id, wideLane) => (NODES[id].narrow ? 0 : NODES[id].wide ? wideLane : LANE);

const aim = (from, to, wideLane = LANE) => {
  const p = toLocal(NODES[from].d, NODES[from].a), q = toLocal(NODES[to].d, NODES[to].a);
  const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
  const ux = (q.x - p.x) / len, uz = (q.z - p.z) / len;
  const lane = laneAt(to, wideLane), startLane = laneAt(from, wideLane);
  return { p, x: q.x - uz * lane, z: q.z + ux * lane, startX: p.x - uz * startLane, startZ: p.z + ux * startLane, ux, uz, len };
};

/** Phần chung của mọi bot: quay người, chào người chơi. */
export class Person {
  constructor(random) {
    this.random = random;
    this.greetAgain = 0;
  }

  /** Dừng lại, quay về phía người chơi và vẫy tay. */
  greet() {
    this.state = 'greet';
    this.wait = 2;                    // đúng một lượt động tác Wave
    this.greetAgain = 20;
  }

  /** Người chơi đứng sát bên, cùng tầng, và chưa chào gần đây. */
  meets(player) {
    return !!player && this.greetAgain <= 0 && Math.abs(player.y - this.y) < 1
      && Math.hypot(player.x - this.x, player.z - this.z) < 1.8;
  }

  /** Người chơi vừa vẫy tay: ở gần, cùng tầng thì chào lại. */
  answer(player) {
    if (this.state === 'greet' || Math.abs(player.y - this.y) >= 1) return;
    if (Math.hypot(player.x - this.x, player.z - this.z) < ANSWER_RANGE) this.greet();
  }

  /** Người chơi đang đứng chắn ngay trước mặt theo hướng đi (ux, uz). */
  facesPlayer(player, ux, uz) {
    if (!player || Math.abs(player.y - this.y) >= 1) return false;
    const ox = player.x - this.x, oz = player.z - this.z;
    return ox * ux + oz * uz > 0 && Math.hypot(ox, oz) < STOP_GAP && Math.abs(ox * uz - oz * ux) < BODY_GAP;
  }

  turn(dx, dz, dt) {
    const diff = Math.atan2(dx, dz) - this.heading;
    this.heading += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-8 * dt));
  }
}

const REST_CLIPS = ['Idle', 'Phone', 'Look'];   // việc làm khi đứng nghỉ

/** Một người đi theo mạng đường của một khu (zone). state: 'walk' | 'idle' (đứng nghỉ) | 'greet' (dừng chào người chơi). */
export class Walker extends Person {
  constructor(random = Math.random, zone = 'ground') {
    super(random);
    this.zone = zone;
    this.rest = 'Idle';
    const edges = EDGES.filter(([from]) => NODES[from].zone === zone);
    const start = pickWeighted(edges.map(([from, to, w]) => ({ from, to, weight: w * aim(from, to).len })), random);
    const [from, to] = random() < 0.5 ? [start.from, start.to] : [start.to, start.from];
    this.speed = 1.1 + random() * 0.4;
    this.lane = LANE + random() * (WIDE_LANE - LANE);
    this.state = 'walk';
    this.wait = 0;
    this.head(from, to);
    const t = random();
    this.x = this.leg.startX + (this.leg.x - this.leg.startX) * t;
    this.z = this.leg.startZ + (this.leg.z - this.leg.startZ) * t;
    this.heading = Math.atan2(this.leg.ux, this.leg.uz);
    this.y = this.floor();
  }

  head(from, to) { this.from = from; this.to = to; this.leg = aim(from, to, this.lane); }

  /** Đang ở trong sảnh (chỉ vẽ khi khối sảnh đã nạp). */
  get inside() { return !!(NODES[this.from].inside || NODES[this.to].inside); }

  /** Động tác đang làm (tên clip trong world/characters/poses.js). */
  get clip() { return { walk: 'Walk', greet: 'Wave', idle: this.rest }[this.state]; }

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
    if (this.meets(player)) {
      this.greet();
      return;
    }
    const dx = this.leg.x - this.x, dz = this.leg.z - this.z;
    const dist = Math.hypot(dx, dz);
    if (dist < ARRIVE) {
      const here = this.to;
      this.head(here, nextNode(here, this.from, this.random));
      const taken = others.some((o) => o !== this && o.state !== 'walk' && Math.hypot(o.x - this.x, o.z - this.z) < 3);
      if (NODES[here].stop && !taken && this.random() < 0.3) {
        this.state = 'idle';
        this.wait = 3 + this.random() * 8;
        this.rest = REST_CLIPS[Math.floor(this.random() * REST_CLIPS.length)];
      }
      return;
    }
    const ux = dx / dist, uz = dz / dist;
    if (this.facesPlayer(player, ux, uz)) {
      if (this.waited) { this.waited = false; this.head(this.to, this.from); return; }
      this.waited = true;
      this.state = 'idle';
      this.rest = 'Look';
      this.wait = PATIENCE;
      return;
    }
    this.waited = false;
    const step = Math.min(this.paceBehind(others, ux, uz) * dt, dist);
    this.x += ux * step;
    this.z += uz * step;
    // Sang cạnh mới hơi sớm (ARRIVE) nên cao độ có thể lệch vài cm: lên xuống tối đa 1 m/s cho khỏi giật
    this.y += Math.max(-dt, Math.min(dt, this.floor() - this.y));
    this.turn(ux, uz, dt);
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
}
