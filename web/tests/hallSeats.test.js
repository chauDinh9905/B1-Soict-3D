import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AISLE, FAN, outOfSeats } from '../src/world/hallSeats.js';
import { ROWS, seats } from '../src/features/crowd/activities.js';

const at = (r, angle) => ({ x: FAN.x + r * Math.cos(FAN.axis + angle), z: FAN.z - r * Math.sin(FAN.axis + angle) });
const polar = (p) => ({ r: Math.hypot(p.x - FAN.x, p.z - FAN.z), angle: Math.atan2(FAN.z - p.z, p.x - FAN.x) - FAN.axis });
const FLOOR = 8.5, BALCONY = 12.2;

test('mọi ghế đều nằm trong khối chặn', () => {
  for (let row = 0; row < ROWS; row++) for (const block of ['E', 'M', 'W']) for (const s of seats(row, block)) {
    assert.ok(outOfSeats(s.x, s.y, s.z), `hàng ${row} ${block}`);
  }
});

test('hai lối đi, phía trước, phía sau và tầng khác thì đi tự do', () => {
  for (const side of [-1, 1]) for (let r = 14; r < 24; r += 0.2) {
    const p = at(r, side * AISLE);
    assert.equal(outOfSeats(p.x, FLOOR, p.z), null, `lối đi, r = ${r}`);
  }
  for (const r of [14.5, 23.5]) for (const a of [-0.3, 0, 0.3]) { const p = at(r, a); assert.equal(outOfSeats(p.x, FLOOR, p.z), null); }
  const p = at(18, 0);
  for (const y of [0.75, 4.5]) assert.equal(outOfSeats(p.x, y, p.z), null, 'tầng dưới giảng đường');
});

test('đi thẳng vào dãy ghế từ mọi phía đều không lọt vào', () => {
  for (const [r, a] of [[14.5, 0], [14.5, 0.3], [23.6, 0], [18, AISLE], [20, -AISLE]]) for (let d = 0; d < 6.28; d += 0.2) {
    let p = at(r, a);
    for (let i = 0; i < 120; i++) {
      const q = { x: p.x + Math.cos(d) * 0.05, z: p.z + Math.sin(d) * 0.05 };
      p = outOfSeats(q.x, FLOOR, q.z) ?? q;
      const again = outOfSeats(p.x, FLOOR, p.z);
      assert.ok(!again || Math.hypot(again.x - p.x, again.z - p.z) < 1e-6);
    }
  }
});

test('đi xéo ở lối đi thì trượt dọc theo mép bàn, không bị khựng', () => {
  let p = at(15, AISLE);
  const out = { x: Math.cos(FAN.axis + AISLE + 0.4), z: -Math.sin(FAN.axis + AISLE + 0.4) };
  for (let i = 0; i < 200; i++) { const q = { x: p.x + out.x * 0.05, z: p.z + out.z * 0.05 }; p = outOfSeats(q.x, FLOOR, q.z) ?? q; }
  assert.ok(polar(p).r > 22, `chỉ tới r = ${polar(p).r.toFixed(2)}`);
});

test('đặt chân giữa dãy ghế (góc nhìn dựng sẵn) thì ra chỗ trống gần nhất; ban công chỉ ra lối đi', () => {
  const rear = at(22.73, -0.45), p = outOfSeats(rear.x, 9.1, rear.z);
  assert.ok(Math.hypot(p.x - rear.x, p.z - rear.z) < 0.6 && polar(p).r > 23);
  const b = at(27.74, 0.05), q = polar(outOfSeats(b.x, BALCONY, b.z));
  assert.ok(Math.abs(q.r - 27.74) < 1e-6 && Math.abs(Math.abs(q.angle) - AISLE) * q.r < 0.34);
});
