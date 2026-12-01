// Tắt êm: khi đang tắt, /readyz phải báo 503 để bộ cân bằng tải ngừng gửi request mới.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool, redis, connectRedis } from '../helpers.js';
import { createApp } from '../../src/app.js';

after(async () => { await Promise.allSettled([pool.end(), redis.quit()]); });

test('isClosing() = true -> /readyz 503, /healthz vẫn 200', async () => {
  await connectRedis();
  let closing = false;
  const server = createApp({ redis, isClosing: () => closing }).listen(0);
  await new Promise((ok) => server.once('listening', ok));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/readyz`)).status, 200);
  closing = true;
  assert.equal((await fetch(`${base}/readyz`)).status, 503);
  assert.equal((await fetch(`${base}/healthz`)).status, 200);
  server.closeAllConnections();
  await new Promise((ok) => server.close(ok));
});
