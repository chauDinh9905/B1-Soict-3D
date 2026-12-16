import test from 'node:test';
import assert from 'node:assert/strict';
import { TOUR_STOPS, nextStop } from '../src/features/tour/stops.js';

test('tour stops are well formed', () => {
  assert.ok(TOUR_STOPS.length >= 3);
  const cams = new Set();
  for (const s of TOUR_STOPS) {
    assert.match(s.cam, /^Cam_/);
    assert.ok(s.title && s.text, s.cam);
    assert.ok(!cams.has(s.cam), `trùng ${s.cam}`);
    cams.add(s.cam);
  }
});

test('nextStop skips unusable stops in both directions', () => {
  const stops = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const usable = (s) => s.id !== 'b';
  assert.equal(nextStop(stops, -1, 1, usable), 0);
  assert.equal(nextStop(stops, 0, 1, usable), 2);
  assert.equal(nextStop(stops, 2, -1, usable), 0);
  assert.equal(nextStop(stops, 3, 1, usable), -1);
  assert.equal(nextStop(stops, 0, -1, usable), -1);
});
