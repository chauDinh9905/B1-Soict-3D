import test from 'node:test';
import assert from 'node:assert/strict';
import { DELAY, Track, guestName } from '../src/features/people/track.js';

const shot = (x, action = 'walk', extra = {}) => ({ x, y: 0, z: 0, heading: 0, action, ...extra });

test('đi đều: nội suy mượt giữa hai tin, đúng tốc độ để khớp bước chân', () => {
  const track = new Track();
  for (let i = 0; i <= 5; i++) track.push(shot(i * 0.34), i * 200);
  const s = track.at(DELAY + 500);
  assert.ok(Math.abs(s.x - 0.85) < 1e-9);
  assert.equal(s.action, 'walk');
  assert.ok(Math.abs(s.speed - 1.7) < 1e-9);
});

test('đứng yên lâu rồi mới đi: không nhảy vọt tới chỗ mới', () => {
  const track = new Track();
  track.push(shot(0, 'idle'), 0);
  assert.equal(track.at(9_900).x, 0);
  track.push(shot(0.3), 10_000);
  let last = 0;
  for (let now = 10_000; now <= 10_400; now += 16) {
    const { x } = track.at(now);
    assert.ok(x >= last && x - last < 0.05, `bước ${x - last}`);
    last = x;
  }
  assert.equal(last, 0.3);
});

test('dịch chuyển xa: hiện ngay ở chỗ mới, không trượt qua tường', () => {
  const track = new Track();
  track.push(shot(0), 0);
  track.push(shot(1), 200);
  track.push(shot(40, 'idle'), 400);
  assert.equal(track.at(401).x, 40);
});

test('mất tin giữa chừng: thôi bước tại chỗ; vẫy tay hết một lượt thì đứng yên', () => {
  const track = new Track();
  track.push(shot(0), 0);
  track.push(shot(0.3), 200);
  assert.equal(track.at(600).action, 'walk');
  assert.deepEqual([track.at(1_200).action, track.at(1_200).x], ['idle', 0.3]);
  track.push(shot(0.3, 'wave'), 5_000);
  assert.equal(track.at(5_000 + DELAY + 1_500).action, 'wave');
  assert.equal(track.at(5_000 + DELAY + 3_000).action, 'idle');
});

test('vừa dừng: đoạn đường cuối vẫn bước chân; quay mặt theo phía ngắn hơn', () => {
  const track = new Track();
  track.push(shot(0, 'walk', { heading: 3 }), 0);
  track.push(shot(0.2, 'idle', { heading: -3 }), 200);
  const s = track.at(DELAY + 100);
  assert.equal(s.action, 'walk');
  assert.ok(Math.abs(Math.abs(s.heading) - Math.PI) < 0.01, `${s.heading}`);
});

test('chưa có tin nào thì không vẽ; tab ẩn lâu không dồn bộ nhớ; tên khách ổn định', () => {
  const track = new Track();
  assert.equal(track.at(0), null);
  for (let i = 0; i < 500; i++) track.push(shot(i * 0.1), i * 200);
  assert.ok(track.shots.length <= 30);
  assert.match(guestName('aB3_x-9Z'), /^Khách [1-9]\d\d$/);
  assert.equal(guestName('aB3_x-9Z'), guestName('aB3_x-9Z'));
});
