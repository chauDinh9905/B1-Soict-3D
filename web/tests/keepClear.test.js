import test from 'node:test';
import assert from 'node:assert/strict';
import { covers } from '../src/shared/math.js';

test('ghim 3D: chạm nút thì phải ẩn, nằm cạnh hoặc không có nút nào thì vẫn hiện', () => {
  const pin = { left: -60, right: 60, top: -55, bottom: 6 };
  const button = { left: 100, right: 180, top: 700, bottom: 770 };
  assert.equal(covers(pin, 140, 760, [button]), true);
  assert.equal(covers(pin, 200, 740, [button]), true);      // chỉ mép nhãn chạm
  assert.equal(covers(pin, 260, 740, [button]), false);
  assert.equal(covers(pin, 140, 690, [button]), false);     // nằm ngay phía trên
  assert.equal(covers(pin, 140, 760, []), false);
});
