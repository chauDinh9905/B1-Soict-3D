// Bot có việc riêng, ở yên một chỗ: giảng viên, sinh viên trong giảng đường, người đợi thang, gọi điện... – thuần toán như routes.js.
import { AISLE, FAN } from '../../world/hallSeats.js';
import { FLOOR2, FLOOR3, HALL, Person, arm, toLocal } from './routes.js';

// Quạt giảng đường, chép từ blender/buildings/b1/b1/auditorium.py (góc hai mép từng hàng; tâm, trục, lối đi ở
// world/hallSeats.js). Đổi footprint hay hàng ghế bên Blender thì sửa lại.
const SPAN = [0.372, 0.398, 0.421, 0.442, 0.46, 0.477, 0.491, 0.505];
// Hai tường bên là đường thẳng: ở bán kính r, tường lệch khỏi trục một góc EDGE.angle − asin(EDGE.offset / r)
const EDGE = { angle: 0.7776, offset: 5.93 };
export const ROWS = SPAN.length;

const fan = (r, angle) => ({ x: FAN.x + r * Math.cos(FAN.axis + angle), z: FAN.z - r * Math.sin(FAN.axis + angle) });
const facing = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

/** Điểm (toạ độ tòa nhà) có nằm trong khoảng không của giảng đường không. */
export function inHall({ x, y, z }) {
  if (y < FLOOR3 - 0.3 || y > FLOOR3 + 7) return false;
  const r = Math.hypot(x - FAN.x, z - FAN.z);
  const angle = Math.atan2(FAN.z - z, x - FAN.x) - FAN.axis;
  return r > 11.4 && r < 28.7 && Math.abs(angle) < EDGE.angle - Math.asin(EDGE.offset / r) + 0.01;
}

/** Các ghế của một hàng (0 = hàng đầu). block: 'E' | 'M' | 'W' (đông, giữa, tây). Cùng công thức với seat_row bên Blender. */
export function seats(row, block) {
  const r = FAN.row0 + row;
  const half = 0.6 / (r + 0.5), side = SPAN[row] - 0.35 / r;
  const [t0, t1] = { E: [-side, -AISLE - half], M: [-AISLE + half, AISLE - half], W: [AISLE + half, side] }[block];
  const count = Math.floor((t1 - t0) * (r + 0.3) / 0.52);
  return Array.from({ length: count }, (_, i) => {
    const p = fan(r + 0.72, t0 + (t1 - t0) * (i + 0.5) / count);
    return { ...p, y: FLOOR3 + 0.15 + row * 0.12, heading: facing(p, FAN) };
  });
}

/** clips: các động tác thay phiên; label: chữ trên đầu; props: đồ trên bàn. */
const seated = (row, block, index, label, clips, props = []) => {
  const list = seats(row, block);
  return { zone: 'hall', seated: true, label, clips, props, ...list[Math.min(index, list.length - 1)] };
};
const standing = (zone, y, at, lookAt, label, clips) => ({ zone, y, x: at.x, z: at.z, heading: facing(at, lookAt), label, clips, props: [] });
const wing = (side, s, t) => { const p = arm(side, s, t); return toLocal(p.d, p.a); };

/** Hai người đứng nói chuyện, quay mặt vào nhau. */
const pair = (zone, y, a, b) => [
  standing(zone, y, a, b, 'nói chuyện', ['Talk', 'Idle']),
  standing(zone, y, b, a, 'nói chuyện', ['Idle', 'Talk']),
];

// Xếp theo thứ tự ưu tiên trong từng khu: máy yếu chỉ lấy phần đầu (CONFIG.CROWD.cast).
export const CAST = [
  // Giảng đường: một buổi học đang diễn ra ở các hàng trên, vài người tự học ở hàng dưới cùng
  {
    zone: 'hall', label: 'giảng bài', clips: ['Talk', 'Teach'], props: [], y: FLOOR3 + 0.45, heading: 0,
    path: [-0.13, 0, 0.13].map((angle) => fan(FAN.stage, angle)),
  },
  seated(7, 'E', 3, 'tự học', ['SitType', 'SitWrite'], ['laptop']),
  seated(1, 'M', 4, 'ghi bài', ['SitWrite', 'SitListen'], ['notebook']),
  seated(0, 'M', 9, 'nghe giảng', ['SitListen'], ['notebook']),
  seated(6, 'W', 4, 'tự học', ['SitWrite', 'SitListen'], ['notebook']),
  seated(2, 'E', 3, 'giơ tay phát biểu', ['SitRaise', 'SitListen'], ['notebook']),
  seated(3, 'M', 7, 'gõ máy', ['SitType', 'SitListen'], ['laptop']),
  seated(7, 'M', 2, 'ngủ gật', ['SitSleep']),
  seated(2, 'W', 3, 'ghi bài', ['SitWrite'], ['notebook']),
  seated(4, 'M', 10, 'thì thầm', ['SitChatR', 'SitListen']),
  seated(4, 'M', 11, 'thì thầm', ['SitListen', 'SitChatL']),
  seated(5, 'E', 5, 'xem điện thoại', ['SitPhone']),
  seated(5, 'W', 2, 'nghe giảng', ['SitListen'], ['notebook']),
  // Tầng 2
  standing('floor2', FLOOR2, { x: 1.9, z: 14.2 }, { x: 3.05, z: 15 }, 'đợi thang máy', ['Phone', 'Look']),
  ...pair('floor2', FLOOR2, { x: -3.5, z: 12.3 }, { x: -2.5, z: 12.2 }),
  standing('floor2', FLOOR2, wing(1, 25, 0.75), wing(1, 25, -3), 'gọi điện', ['Call']),
  standing('floor2', FLOOR2, wing(-1, 13, 3), wing(-1, 13, 0), 'đọc sách', ['Read']),
  // Tầng 3
  standing('floor3', FLOOR3, { x: -10.1, z: 16 }, { x: -11, z: 15 }, 'đợi thang máy', ['Look', 'Phone']),
  standing('floor3', FLOOR3, wing(1, 13, 3), wing(1, 13, 0), 'đọc sách', ['Read']),
  ...pair('floor3', FLOOR3, wing(-1, 23, 0.8), wing(-1, 24, 0.8)),
  // Sảnh
  ...pair('ground', HALL, toLocal(13.5, 9.5), toLocal(14.4, 9.1)),
  standing('ground', HALL, toLocal(14, -9), toLocal(30, -12), 'gọi điện', ['Call', 'Look']),
];

// Việc của những người ngồi thêm cho kín chỗ: hai hàng cuối tự học, các hàng trên theo lớp
const IN_CLASS = [
  ['ghi bài', ['SitWrite', 'SitListen'], ['notebook']], ['nghe giảng', ['SitListen'], ['notebook']], ['gõ máy', ['SitType', 'SitListen'], ['laptop']],
  ['ghi bài', ['SitWrite'], ['notebook']], ['nghe giảng', ['SitListen']], ['xem điện thoại', ['SitPhone', 'SitListen']],
];
const SELF_STUDY = [
  ['tự học', ['SitType', 'SitWrite'], ['laptop']], ['tự học', ['SitWrite', 'SitListen'], ['notebook']], ['tự học', ['SitType'], ['laptop']],
];

/** Thêm tối đa `count` người vào các ghế còn trống, rải đều khắp giảng đường; lần nào cũng ra cùng một chỗ ngồi. */
export function audience(count) {
  const taken = CAST.filter((c) => c.seated);
  const free = [];
  for (let row = 0; row < ROWS; row++) for (const block of ['E', 'M', 'W']) for (const seat of seats(row, block)) {
    if (!taken.some((c) => Math.hypot(c.x - seat.x, c.z - seat.z) < 0.45)) free.push({ row, seat });
  }
  return Array.from({ length: Math.min(count, free.length) }, (_, i) => {
    const [{ row, seat }] = free.splice(Math.floor(free.length * ((i * 0.618) % 1)), 1);
    const tasks = row >= ROWS - 2 ? SELF_STUDY : IN_CLASS;
    const [label, clips, props = []] = tasks[i % tasks.length];
    return { zone: 'hall', seated: true, label, clips, props, ...seat };
  });
}

/** Một bot trong CAST: thay phiên các động tác; có `path` thì thỉnh thoảng đi sang chỗ khác. */
export class Performer extends Person {
  constructor(spec, random = Math.random) {
    super(random);
    Object.assign(this, { zone: spec.zone, y: spec.y, seated: !!spec.seated, label: spec.label, props: spec.props, clips: spec.clips, path: spec.path });
    this.speed = 0.8;
    this.turnIndex = Math.floor(random() * this.clips.length);
    this.place = spec.path ? 1 : 0;
    this.home = spec.heading;
    const at = spec.path?.[this.place] ?? spec;
    this.x = at.x;
    this.z = at.z;
    this.look();
    this.heading = this.home;
    this.state = 'act';
    this.wait = this.stay();
  }

  get inside() { return true; }

  get clip() {
    if (this.state === 'greet') return this.seated ? 'SitWave' : 'Wave';
    return this.state === 'walk' ? 'Walk' : this.clips[this.turnIndex];
  }

  stay() { return 6 + this.random() * 8; }

  /** Người có `path` (giảng viên) nhìn xuống lớp, tức là quay lưng về tâm quạt. */
  look() { if (this.path) this.home = facing(FAN, this); }

  /** Đang ngồi thì không tự chào người đi ngang; người chơi vẫy tay trước thì vẫy lại. */
  update(dt, _others, player = null) {
    this.greetAgain -= dt;
    if (this.state === 'walk') { this.step(dt, player); return; }
    this.wait -= dt;
    if (this.state === 'greet') {
      if (player && !this.seated) this.turn(player.x - this.x, player.z - this.z, dt);
      if (this.wait <= 0) { this.state = 'act'; this.wait = this.stay(); }
      return;
    }
    if (!this.seated && this.meets(player)) { this.greet(); return; }
    this.turn(Math.sin(this.home), Math.cos(this.home), dt);
    if (this.wait > 0) return;
    this.turnIndex = (this.turnIndex + 1) % this.clips.length;
    this.wait = this.stay();
    if (this.path) {
      this.place = (this.place + 1 + Math.floor(this.random() * (this.path.length - 1))) % this.path.length;
      this.state = 'walk';
    }
  }

  step(dt, player) {
    const goal = this.path[this.place];
    const dx = goal.x - this.x, dz = goal.z - this.z, dist = Math.hypot(dx, dz);
    if (dist < 0.05) { this.state = 'act'; this.look(); return; }
    if (this.facesPlayer(player, dx / dist, dz / dist)) return;      // đợi người chơi tránh ra
    const step = Math.min(this.speed * dt, dist);
    this.x += dx / dist * step;
    this.z += dz / dist * step;
    this.turn(dx, dz, dt);
  }
}
