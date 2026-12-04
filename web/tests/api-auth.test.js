import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient } from '../src/core/ApiClient.js';

test('auth và realtime dùng API cùng trang, giữ cookie và xử lý response không có body', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return new Response(null, { status: 204 });
  });
  const api = new ApiClient({ API_URL: '/api', STATIC_DATA_URL: 'data' });
  assert.equal((await api.verifyEmail('sample-token')).status, 204);
  assert.equal((await api.resendVerification()).ok, true);
  assert.equal((await api.getRealtimeTicket()).ok, true);
  assert.deepEqual(calls.map((c) => c.url), ['/api/auth/verify-email', '/api/auth/verify-email/resend', '/api/realtime/ticket']);
  assert.deepEqual(JSON.parse(calls[0].options.body), { token: 'sample-token' });
  assert.ok(calls.every((c) => c.options.method === 'POST' && c.options.credentials === 'same-origin'));
});

test('Study polling không dùng dữ liệu tĩnh và giữ lỗi HTTP / offline cho client', async (t) => {
  const api = new ApiClient({ API_URL: '/api', STATIC_DATA_URL: 'data' });
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, '/api/study/live?building=b1');
    return Response.json({ error: 'Tạm lỗi', code: 'UNAVAILABLE' }, { status: 503 });
  });
  const res = await api.getStudyLive('b1');
  assert.equal(res.status, 503);
  assert.equal(res.ok, false);
  assert.equal(api.online, false);
  assert.equal((await api.getRealtimeTicket()).offline, true);
});
