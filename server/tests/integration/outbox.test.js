// Outbox + worker + dọn dữ liệu định kỳ.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, query } from '../helpers.js';
import { tx } from '../../src/infra/db.js';
import { enqueue, runOnce, MAX_ATTEMPTS } from '../../src/infra/outbox.js';
import { cleanup } from '../../src/modules/maintenance/cleanup.js';

const log = { warn() {}, error() {}, info() {} };
let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(reset);

const addJobs = (n, kind = 'test.job') =>
  tx(async (c) => { for (let i = 0; i < n; i++) await enqueue(c, kind, { i }); });

test('hai worker chạy CÙNG LÚC -> mỗi việc được xử lý đúng một lần (SKIP LOCKED)', async () => {
  await addJobs(25);
  const seen = [];
  const handlers = { 'test.job': async ({ i }) => { seen.push(i); await new Promise((r) => setTimeout(r, 5)); } };
  const drain = async () => { while ((await runOnce(handlers, log)) > 0); };
  await Promise.all([drain(), drain(), drain()]);
  assert.equal(seen.length, 25);
  assert.equal(new Set(seen).size, 25);
  const { rows: [r] } = await query('SELECT count(*)::int AS n FROM outbox WHERE done_at IS NULL');
  assert.equal(r.n, 0);
});

test('việc lỗi: hoàn tác riêng (savepoint), tăng attempts, lùi run_after; việc khác trong lô vẫn xong', async () => {
  await tx(async (c) => {
    await enqueue(c, 'test.fail', {});
    await enqueue(c, 'test.ok', {});
  });
  const handlers = {
    'test.fail': async (_p, c) => {
      await c.query("INSERT INTO visits (day, count) VALUES ('2000-01-01', 1)");   // phải bị hoàn tác
      throw new Error('SMTP sập');
    },
    'test.ok': async () => {},
  };
  assert.equal(await runOnce(handlers, log), 2);
  const { rows } = await query('SELECT kind, attempts, done_at, last_error, run_after > now() AS later FROM outbox ORDER BY id');
  assert.equal(rows[0].attempts, 1);
  assert.equal(rows[0].done_at, null);
  assert.equal(rows[0].last_error, 'SMTP sập');
  assert.equal(rows[0].later, true);
  assert.ok(rows[1].done_at);
  const { rows: [v] } = await query("SELECT count(*)::int AS n FROM visits WHERE day = '2000-01-01'");
  assert.equal(v.n, 0);
  assert.equal(await runOnce(handlers, log), 0);              // chưa đến hạn thử lại
});

test('loại việc không có bộ xử lý -> ghi lỗi; quá MAX_ATTEMPTS thì không lấy nữa', async () => {
  await addJobs(1, 'khong.ai.xu.ly');
  await runOnce({}, log);
  const { rows: [r] } = await query('SELECT last_error FROM outbox');
  assert.match(r.last_error, /Không có bộ xử lý/);
  await query('UPDATE outbox SET attempts = $1, run_after = now() - interval \'1 second\'', [MAX_ATTEMPTS]);
  assert.equal(await runOnce({}, log), 0);
});

test('dọn dữ liệu: xóa bản ghi quá hạn, giữ bản ghi mới', async () => {
  await query(`INSERT INTO login_events (email, success, created_at) VALUES ('cu@x.vn', false, now() - interval '91 days'),
                                                                           ('moi@x.vn', false, now())`);
  await query(`INSERT INTO outbox (kind, payload, done_at) VALUES ('cu', '{}', now() - interval '8 days'), ('moi', '{}', now())`);
  const r = await cleanup();
  assert.equal(r.loginEvents, 1);
  assert.equal(r.outboxDone, 1);
  const { rows } = await query('SELECT email FROM login_events');
  assert.deepEqual(rows.map((x) => x.email), ['moi@x.vn']);
});
