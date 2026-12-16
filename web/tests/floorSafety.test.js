import test from 'node:test';
import assert from 'node:assert/strict';
import { safeFloor } from '../src/shared/floorSafety.js';

test('missing elevated floor holds height while ground still works', () => {
  assert.deepEqual(safeFloor(null, 8), { floor: 8, blocked: true });
  assert.deepEqual(safeFloor(null, 0), { floor: 0, blocked: false });
  assert.deepEqual(safeFloor(0, 8), { floor: 8, blocked: true });
  assert.deepEqual(safeFloor(7.8, 8), { floor: 7.8, blocked: false });
});
