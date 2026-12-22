import test from 'node:test';
import assert from 'node:assert/strict';
import { EDGES, FLOOR2, FLOOR3, HALL, NODES, WIDE_LANE, Walker, nextNode, toLocal } from '../src/features/crowd/routes.js';

// khu → [cao độ thấp nhất, cao nhất]
const ZONES = { ground: [0, HALL], floor2: [FLOOR2, FLOOR2], floor3: [FLOOR3, FLOOR3] };

/** Bộ sinh số ngẫu nhiên có hạt giống để test lặp lại được. */
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

test('mọi cạnh nối hai điểm có thật cùng khu, mỗi khu là một mạng liền', () => {
  for (const [a, b] of EDGES) assert.ok(NODES[a] && NODES[a].zone === NODES[b]?.zone, `${a}–${b}`);
  for (const zone of Object.keys(ZONES)) {
    const ids = Object.keys(NODES).filter((id) => NODES[id].zone === zone);
    const seen = new Set([ids[0]]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [a, b] of EDGES) if (seen.has(a) !== seen.has(b)) { seen.add(a).add(b); grew = true; }
    }
    assert.deepEqual(ids.filter((id) => !seen.has(id)), []);
  }
});

test('không quay đầu giữa đường, chỉ quay đầu ở ngõ cụt', () => {
  const random = seeded(1);
  for (let i = 0; i < 200; i++) assert.notEqual(nextNode('hallMid', 'gate', random), 'gate');
  assert.equal(nextNode('backW', 'gate', random), 'gate');
});

for (const [zone, [low, high]] of Object.entries(ZONES)) test(`bot đi liên tục ở khu ${zone}: không nhảy cóc, luôn ở gần một cạnh, đúng cao độ`, () => {
  const random = seeded(7);
  const bots = Array.from({ length: 10 }, () => new Walker(random, zone));
  const segments = EDGES.filter(([a]) => NODES[a].zone === zone).map(([a, b]) => [toLocal(NODES[a].d, NODES[a].a), toLocal(NODES[b].d, NODES[b].a)]);
  const visited = new Set();
  for (let i = 0; i < 20_000; i++) {
    for (const b of bots) {
      const { x, z, y } = b;
      b.update(0.05, bots);
      visited.add(b.to);
      assert.ok(Math.hypot(b.x - x, b.z - z) <= 1.5 * 0.05 + 1e-9);
      assert.ok(Math.abs(b.y - y) <= 0.05 + 1e-9, `cao độ nhảy ${y} → ${b.y} (${b.from}→${b.to})`);
      assert.ok(b.y >= low - 1e-9 && b.y <= high + 1e-9);
      const off = Math.min(...segments.map(([p, q]) => {
        const len2 = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        const t = Math.max(0, Math.min(1, ((b.x - p.x) * (q.x - p.x) + (b.z - p.z) * (q.z - p.z)) / len2));
        return Math.hypot(b.x - p.x - t * (q.x - p.x), b.z - p.z - t * (q.z - p.z));
      }));
      assert.ok(off < (NODES[b.from].wide || NODES[b.to].wide ? WIDE_LANE + 0.7 : 0.8), `lệch đường ${off.toFixed(2)} m`);
    }
  }
  const resting = bots.filter((b) => b.state === 'idle');
  for (const b of resting) for (const o of resting) if (b !== o) assert.ok(Math.hypot(b.x - o.x, b.z - o.z) > 2, 'hai bot đứng nghỉ chồng lên nhau');
  assert.equal(visited.size, Object.values(NODES).filter((n) => n.zone === zone).length);
});

test('người chơi tới gần thì bot dừng vẫy tay một lần rồi đi tiếp', () => {
  const b = new Walker(seeded(3));
  b.state = 'walk';
  const player = { x: b.x + 1, y: b.y, z: b.z };
  b.update(0.05, [], player);
  assert.equal(b.state, 'greet');
  for (let i = 0; i < 45; i++) b.update(0.05, [], player);
  assert.equal(b.state, 'walk');
  b.update(0.05, [], player);
  assert.notEqual(b.state, 'greet');
});

test('người chơi ở tầng khác thì bot không chào', () => {
  const b = new Walker(seeded(3));
  b.update(0.05, [], { x: b.x, y: b.y + 4, z: b.z });
  assert.notEqual(b.state, 'greet');
});
