import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LiveList, HOLD_MS } from '../src/features/lost-items/liveList.js';
import { applyLuckEvent } from '../src/features/via/liveCourse.js';

const NOW = Date.parse('2026-12-27T12:00:00Z');
const item = (id, minute, extra = {}) => ({ id, title: id, createdAt: `2026-12-27T11:${minute}:00Z`, expiresAt: '2027-01-10T00:00:00Z', ...extra });
const ids = (list) => list.map((i) => i.id);

test('tin mới hiện ngay, đứng đầu; bản GET còn cache không làm nó mất', () => {
  const live = new LiveList();
  const old = item('cu', '10');
  live.receive({ type: 'item', item: item('moi', '50') }, NOW);
  assert.deepEqual(ids(live.merge([old], NOW)), ['moi', 'cu']);
  assert.deepEqual(ids(live.merge([old], NOW + 90_000)), ['moi', 'cu']);
  assert.deepEqual(ids(live.merge([item('moi', '50'), old], NOW)), ['moi', 'cu']);   // không trùng
});

test('tin đã gỡ không hiện lại từ bản cũ; sửa tin thì bản mới thắng; hết thời gian giữ thì theo server', () => {
  const live = new LiveList();
  const list = [item('a', '20'), item('b', '10')];
  live.receive({ type: 'gone', id: 'a' }, NOW);
  live.receive({ type: 'item', item: item('b', '10', { title: 'đã sửa' }) }, NOW);
  const shown = live.merge(list, NOW);
  assert.deepEqual(ids(shown), ['b']);
  assert.equal(shown[0].title, 'đã sửa');
  assert.deepEqual(ids(live.merge(list, NOW + HOLD_MS)), ['a', 'b']);
});

test('gỡ rồi cho hiện lại; tin quá hạn tự biến mất; sự kiện lạ bị bỏ qua', () => {
  const live = new LiveList();
  live.receive({ type: 'gone', id: 'a' }, NOW);
  live.receive({ type: 'item', item: item('a', '20') }, NOW);
  live.receive({ type: 'gi-do' }, NOW);
  live.receive(null, NOW);
  assert.deepEqual(ids(live.merge([], NOW)), ['a']);
  assert.deepEqual(live.merge([item('het-han', '20', { expiresAt: '2026-12-27T11:59:00Z' })], NOW).map((i) => i.id), ['a']);
});

const detail = () => ({
  course: { code: 'IT3100', wishCount: 1, luckCount: 2 },
  wishes: [{ id: 'w1', luckReceived: 1, createdAt: '2026-12-27T10:00:00Z' }],
  gifts: [{ id: 'g1', wishId: 'w1', createdAt: '2026-12-27T10:30:00Z' }],
});

test('xin vía: áp hai lần (response + websocket) không nhân đôi, cả khi server cũ không gửi wishCount', () => {
  for (const wishCount of [2, undefined]) {
    const d = detail();
    const event = { type: 'wish', wish: { id: 'w2', luckReceived: 0, createdAt: '2026-12-27T11:00:00Z' }, wishCount };
    applyLuckEvent(d, event);
    applyLuckEvent(d, event);
    assert.deepEqual([ids(d.wishes), d.course.wishCount], [['w2', 'w1'], 2]);
  }
});

test('rút lượt xin: bỏ cả lời chúc cho nó; chỉ bị ẩn thì giữ lời chúc và số đếm', () => {
  const gone = detail();
  applyLuckEvent(gone, { type: 'unwish', id: 'w1', wishCount: 0, removed: true });
  assert.deepEqual([gone.wishes, gone.gifts, gone.course.wishCount], [[], [], 0]);
  const hidden = detail();
  applyLuckEvent(hidden, { type: 'unwish', id: 'w1', wishCount: 1, removed: false });
  assert.deepEqual([hidden.wishes.length, hidden.gifts.length, hidden.course.wishCount], [0, 1, 1]);
});

test('lời chúc: thêm một lần, cập nhật số vía; bị xóa thì gỡ và trừ số', () => {
  const d = detail();
  const event = { type: 'gift', gift: { id: 'g2', wishId: 'w1', createdAt: '2026-12-27T11:00:00Z' }, luckCount: 3, luckReceived: 2 };
  applyLuckEvent(d, event);
  applyLuckEvent(d, event);
  assert.deepEqual([ids(d.gifts), d.course.luckCount, d.wishes[0].luckReceived], [['g2', 'g1'], 3, 2]);
  applyLuckEvent(d, { type: 'ungift', id: 'g2', wishId: 'w1', luckCount: 2, luckReceived: 1 });
  assert.deepEqual([ids(d.gifts), d.course.luckCount, d.wishes[0].luckReceived], [['g1'], 2, 1]);
});
