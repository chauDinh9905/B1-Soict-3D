import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkQueue } from '../../src/shared/workQueue.js';

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
const busy = error => error.status === 503 && error.code === 'BUSY';

test('giới hạn đồng thời, xếp FIFO và từ chối ngay khi đầy; việc đang chạy vẫn hoàn thành', async () => {
  const q = new WorkQueue({max: 1, maxQueue: 2, maxWaitMs: 1000});
  const hold = deferred(), order = [];
  const first = q.run(async () => { order.push(1); await hold.promise; return 1; });
  const second = q.run(async () => { order.push(2); return 2; });
  const third = q.run(async () => { order.push(3); return 3; });
  await assert.rejects(q.run(() => assert.fail('việc bị từ chối không được chạy')), busy);
  assert.deepEqual(order, [1]);
  hold.resolve();
  assert.deepEqual(await Promise.all([first, second, third]), [1, 2, 3]);
  assert.deepEqual(order, [1, 2, 3]);
});

test('timeout chỉ bỏ việc chờ, không hủy việc đang chạy; hàng phục hồi sau timeout', async t => {
  t.mock.timers.enable({apis: ['setTimeout', 'Date']});
  const q = new WorkQueue({max: 1, maxQueue: 1, maxWaitMs: 100});
  const hold = deferred();
  const first = q.run(() => hold.promise);
  let ran = false;
  const rejected = assert.rejects(q.run(() => { ran = true; }), busy);
  t.mock.timers.tick(100); await rejected;
  assert.equal(ran, false);
  const next = q.run(() => 'next');
  hold.resolve('done');
  assert.equal(await first, 'done'); assert.equal(await next, 'next');
});

test('lỗi đồng bộ hoặc async đều trả lại slot, giữ nguyên lỗi của công việc', async () => {
  const q = new WorkQueue({max: 1, maxQueue: 0, maxWaitMs: 1000});
  for (const fn of [() => { throw Error('sync'); }, async () => { throw Error('async'); }]) {
    await assert.rejects(q.run(fn));
    assert.equal(await q.run(() => 42), 42);
  }
});

test('max việc chạy cùng lúc được giữ khi nhiều việc hoàn thành', async () => {
  const q = new WorkQueue({max: 2, maxQueue: 5, maxWaitMs: 1000});
  const holds = [deferred(), deferred()];
  let active = 0, peak = 0;
  await Promise.all(Array.from({length: 7}, (_, i) => q.run(async () => {
    peak = Math.max(peak, ++active);
    if (i < 2) { holds[i].resolve(); await Promise.all(holds.map(h => h.promise)); }
    active--; return i;
  })));
  assert.equal(peak, 2); assert.equal(active, 0);
});
