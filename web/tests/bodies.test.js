import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepAround } from '../src/shared/bodies.js';
import { Walker } from '../src/features/crowd/routes.js';

const bot = (x, z, gap = 0.6) => ({ x, z, gap });
const walk = (from, dir, people, n = 200, step = 0.03) => {
  const p = { ...from };
  let nearest = Infinity;
  for (let i = 0; i < n; i++) {
    const m = stepAround(p, dir.x * step, dir.z * step, people);
    p.x += m.x; p.z += m.z;
    for (const b of people) nearest = Math.min(nearest, Math.hypot(b.x - p.x, b.z - p.z) - b.gap);
  }
  return { p, nearest };
};

test('đi thẳng vào bot thì dừng lại, không xuyên qua', () => {
  const { p, nearest } = walk({ x: 0, z: 0 }, { x: 0, z: 1 }, [bot(0, 2)]);
  assert.ok(nearest > -1e-6 && p.z < 1.41, `z = ${p.z}`);
});

test('đi hơi lệch thì trượt vòng qua bot, không mắc lại', () => {
  const { p, nearest } = walk({ x: 0.2, z: 0 }, { x: 0, z: 1 }, [bot(0, 2)]);
  assert.ok(nearest > -0.01 && p.z > 3, `z = ${p.z}, gần nhất ${nearest}`);
});

test('hai bot đứng sát nhau chắn ngang: không chui lọt vào giữa', () => {
  const { nearest } = walk({ x: 0.05, z: 0 }, { x: 0, z: 1 }, [bot(-0.4, 2), bot(0.4, 2)]);
  assert.ok(nearest > -0.02, `lấn ${nearest}`);
});

test('lỡ đứng chồng lên bot (dịch chuyển tới) thì luôn đi ra được', () => {
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const { p } = walk({ x: 0.1, z: 0.05 }, { x, z }, [bot(0, 0)], 80);
    assert.ok(Math.hypot(p.x, p.z) > 0.6, `kẹt khi đi ${x},${z}`);
  }
});

test('không có ai gần thì giữ nguyên bước đi', () => {
  assert.deepEqual(stepAround({ x: 0, z: 0 }, 0.02, 0.01, [bot(5, 5)]), { x: 0.02, z: 0.01 });
});

test('người chơi đứng chắn đường: bot dừng rồi quay lại, không đi xuyên; không đứng kẹt mãi', () => {
  let s = 5;
  const random = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  for (const zone of ['ground', 'floor2', 'floor3']) for (let n = 0; n < 20; n++) {
    const b = new Walker(random, zone);
    const ahead = { x: b.x + Math.sin(b.heading) * 1.6, y: b.y, z: b.z + Math.cos(b.heading) * 1.6 };
    let nearest = Infinity, travelled = 0;
    for (let i = 0; i < 1200; i++) {
      const { x, z } = b;
      b.update(1 / 30, [], ahead);
      travelled += Math.hypot(b.x - x, b.z - z);
      const d = Math.hypot(b.x - ahead.x, b.z - ahead.z);
      nearest = Math.min(nearest, d);
    }
    assert.ok(nearest > 0.5, `${zone}: bot lấn tới ${nearest.toFixed(2)} m`);
    assert.ok(travelled > 8, `${zone}: bot kẹt, 40 giây chỉ đi ${travelled.toFixed(2)} m`);
  }
});
