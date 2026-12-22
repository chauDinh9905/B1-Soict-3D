import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readStick } from '../src/shared/stick.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} khác ${b}`);

test('cần điều khiển: chạm giữa hoặc rung nhẹ thì đứng yên', () => {
  assert.deepEqual(readStick(0, 0, 42), { x: 0, y: 0, knobX: 0, knobY: 0 });
  const s = readStick(3, -3, 42);
  assert.equal(Math.hypot(s.x, s.y), 0);
});

test('cần điều khiển: đẩy lên là tiến, đẩy phải là sang phải, hết cỡ = tốc độ đủ', () => {
  const up = readStick(0, -42, 42);
  near(up.x, 0); near(up.y, 1);
  const right = readStick(42, 0, 42);
  near(right.x, 1); near(right.y, 0);
  near(readStick(0, 42, 42).y, -1);
});

test('cần điều khiển: kéo ra ngoài vòng không vượt tốc độ, núm không rời vòng', () => {
  const s = readStick(300, -400, 42);
  near(Math.hypot(s.x, s.y), 1);
  near(Math.hypot(s.knobX, s.knobY), 42);
  near(s.x, 0.6); near(s.y, 0.8);
});

test('cần điều khiển: càng đẩy xa càng nhanh', () => {
  let last = 0;
  for (let d = 6; d <= 42; d += 2) {
    const v = readStick(d, 0, 42).x;
    assert.ok(v > last && v <= 1, `${d}px: ${v} sau ${last}`);
    last = v;
  }
});
