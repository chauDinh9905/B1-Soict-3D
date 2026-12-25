// Phòng "ai đang đi dạo" (infra/presence.js) – thuần bộ nhớ, không cần Redis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PresenceRooms, parseMove } from '../../src/infra/presence.js';

const CH = 'presence:b1';
const at = (x, action = 'walk') => ({ at: [x, 0, 0, 0], do: action });

test('parseMove: làm tròn; từ chối số lạ, ngoài khuôn viên, động tác lạ', () => {
  assert.deepEqual(parseMove({ at: [1.23456, -0.001, 3, 0.5], do: 'run' }), [1.23, 0, 3, 0.5, 'run']);
  for (const bad of [undefined, {}, { at: [1, 2, 3], do: 'walk' }, { at: [1, 2, 3, NaN], do: 'walk' }, { at: ['1', 2, 3, 4], do: 'walk' },
    { at: [1e9, 0, 0, 0], do: 'walk' }, { at: [0, 500, 0, 0], do: 'walk' }, { at: [0, 0, 0, 99], do: 'walk' }, { at: [0, 0, 0, 0], do: 'Fly' }, { at: [0, 0, 0, 0] }]) {
    assert.equal(parseMove(bad), null, JSON.stringify(bad));
  }
});

test('flush chỉ gửi phần thay đổi, gộp nhiều bước trong một nhịp thành trạng thái cuối', () => {
  const rooms = new PresenceRooms();
  rooms.move(CH, 'a', 'Hà', at(1));
  rooms.move(CH, 'a', 'Hà', at(2));
  assert.deepEqual(rooms.flush(), [[CH, { type: 'people', names: [['a', 'Hà']], moves: [['a', 2, 0, 0, 0, 'walk']], gone: [] }]]);
  rooms.move(CH, 'a', 'Hà', at(2));
  assert.deepEqual(rooms.flush(), []);                       // không đổi gì thì không gửi
  rooms.move(CH, 'a', null, at(2));
  assert.deepEqual(rooms.flush()[0][1], { type: 'people', names: [['a', null]], moves: [], gone: [] });
});

test('rời đi: báo một lần, phòng trống thì bỏ; vào rồi ra trong cùng một nhịp không lỗi', () => {
  const rooms = new PresenceRooms();
  rooms.move(CH, 'a', null, at(1));
  rooms.flush();
  rooms.move(CH, 'a', null, at(5));
  rooms.leave(CH, 'a');
  rooms.leave(CH, 'a');
  assert.deepEqual(rooms.flush()[0][1], { type: 'people', names: [], moves: [], gone: ['a'] });
  assert.equal(rooms.rooms.size, 0);
  assert.deepEqual(rooms.flush(), []);
  rooms.move(CH, 'b', null, at(1));
  rooms.leave(CH, 'b');
  rooms.move(CH, 'b', null, at(3));
  assert.deepEqual(rooms.flush()[0][1], { type: 'people', names: [['b', null]], moves: [['b', 3, 0, 0, 0, 'walk']], gone: [] });
});

test('phòng đầy: người mới bị từ chối, người cũ vẫn đi được, có chỗ trống thì vào được', () => {
  const rooms = new PresenceRooms({ maxPeople: 2 });
  assert.equal(rooms.move(CH, 'a', null, at(1)), null);
  assert.equal(rooms.move(CH, 'b', null, at(1)), null);
  assert.equal(rooms.move(CH, 'c', null, at(1)), 'ROOM_FULL');
  assert.equal(rooms.move(CH, 'a', null, at(2)), null);
  assert.equal(rooms.snapshot(CH, 'c').moves.length, 2);
  rooms.leave(CH, 'b');
  assert.equal(rooms.move(CH, 'c', null, at(1)), null);
  assert.equal(rooms.snapshot('presence:khac', 'x').moves.length, 0);
});
