// Đường đi của một người thật, dựng lại từ các vị trí nhận rời rạc (5 lần / giây) – thuần toán để test bằng node.
//
// Vẽ chậm hơn thực tế DELAY ms: luôn có vị trí trước và sau để nội suy nên người đi mượt, mạng trễ chút không giật.
const TICK = 200;             // ms, nhịp gửi của server (server/src/infra/presence.js)
export const DELAY = 300;
const JUMP = 8;               // m: dịch chuyển (đổi góc nhìn, thang máy) thì hiện ngay ở chỗ mới, không trượt xuyên tường
const STILL = 500;            // ms không có tin mới mà vẫn ghi đang đi: người đó đã khựng lại (ẩn tab, mất mạng)
const WAVE = 2300;            // ms: một lượt vẫy tay (2 giây) cộng độ trễ
const MOVING = /^(walk|run)$/;

const lerp = (a, b, k) => a + (b - a) * k;
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export class Track {
  constructor() { this.shots = []; }

  /** state: { x, y, z, heading, action }; now: giờ nhận (ms). */
  push(state, now) {
    const last = this.shots.at(-1);
    if (last && Math.hypot(state.x - last.x, state.y - last.y, state.z - last.z) > JUMP) this.shots = [];
    // Vừa đứng yên một lúc (không có tin nào): coi như mới rời chỗ cũ ở nhịp trước
    else if (last && now - last.t > TICK * 1.5) this.shots.push({ ...last, t: now - TICK });
    this.shots.push({ ...state, t: now });
    if (this.shots.length > 30) this.shots.shift();          // tab đang ẩn: không vẽ nên không ai dọn
  }

  /** { x, y, z, heading, action, speed } ở thời điểm now; speed (m/s) để bước chân khớp quãng đường. */
  at(now) {
    const t = now - DELAY;
    while (this.shots.length > 1 && this.shots[1].t <= t) this.shots.shift();
    const [a, b] = this.shots;
    if (!a) return null;
    if (!b || t <= a.t) {
      const quiet = t - a.t;
      const stopped = !b && (MOVING.test(a.action) ? quiet > STILL : a.action === 'wave' && quiet > WAVE);
      return { x: a.x, y: a.y, z: a.z, heading: a.heading, action: stopped ? 'idle' : a.action, speed: 0 };
    }
    const k = (t - a.t) / (b.t - a.t);
    const distance = Math.hypot(b.x - a.x, b.z - a.z);
    const action = distance < 0.02 ? b.action : [b, a].map((s) => s.action).find((name) => MOVING.test(name)) ?? 'walk';
    return {
      x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k),
      heading: turn(a.heading, b.heading, k), action, speed: distance / (b.t - a.t) * 1000,
    };
  }
}

/** Khách không có tên: số suy từ mã kết nối, để cả phòng gọi cùng một tên. */
export function guestName(id) {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 900;
  return `Khách ${n + 100}`;
}
