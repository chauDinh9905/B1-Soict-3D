import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFrame, worldToMap, mapToWorld, headingDeg } from '../src/features/minimap/mapMath.js';

const box = { min: { x: -40, z: -20 }, max: { x: 40, z: 30 } };

test('frame is a square around the box with margin', () => {
  const f = makeFrame(box, 10);
  assert.equal(f.size, 100);               // cạnh dài 80 + 2 × 10
  assert.equal(f.minX, -50);
  assert.equal(f.minZ, 5 - 50);            // tâm z = 5
});

test('world <-> map round trip, north up, clamped outside', () => {
  const f = makeFrame(box, 10);
  assert.deepEqual(worldToMap(f, 0, 5), { u: 0.5, v: 0.5, inside: true });
  const nw = worldToMap(f, -50, -45);      // góc tây bắc = trên trái
  assert.deepEqual([nw.u, nw.v], [0, 0]);
  const out = worldToMap(f, 500, 5);
  assert.equal(out.u, 1);
  assert.equal(out.inside, false);
  const w = mapToWorld(f, 0.25, 0.75);
  assert.deepEqual(worldToMap(f, w.x, w.z), { u: 0.25, v: 0.75, inside: true });
});

test('heading: 0 = north (-z), clockwise', () => {
  assert.equal(headingDeg(0, -1), 0);
  assert.equal(headingDeg(1, 0), 90);      // nhìn về đông
  assert.equal(headingDeg(0, 1), 180);     // nhìn về nam
  assert.equal(headingDeg(-1, 0), 270);    // nhìn về tây
});
