import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient } from '../src/core/ApiClient.js';

test('503 BUSY giữ API online, hiển thị lỗi máy bận và lần thử lại vẫn gọi server', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return calls === 1 ? Response.json({error:'Máy chủ đang bận, vui lòng thử lại sau vài giây',code:'BUSY'}, {status:503,headers:{'Retry-After':'5'}})
      : Response.json({user:{id:'ok'}});
  });
  const api = new ApiClient({API_URL:'/api'});
  const first = await api.login({email:'sv@example.test',password:'password'});
  assert.equal(first.status, 503); assert.equal(first.data.code, 'BUSY');
  assert.equal(api.online, true);
  assert.equal((await api.login({email:'sv@example.test',password:'password'})).ok, true);
  assert.equal(calls, 2);
});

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
});

test('đang coi là offline: vẫn xin vé websocket được, server trả lời thì bật lại online', async (t) => {
  const api = new ApiClient({ API_URL: '/api', STATIC_DATA_URL: 'data' });
  const status = [502, 502, 200];
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ ticket: 've' }, { status: status.shift() }));
  await api.getStudyLive('b1');
  assert.equal(api.online, false);
  assert.equal((await api.getRealtimeTicket()).ok, false);          // server chưa dậy
  assert.equal((await api._post('/luck/gifts', {})).offline, true);  // thao tác khác vẫn không gọi mạng
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal((await api.getRealtimeTicket()).data.ticket, 've');
  assert.equal(api.online, true);
});
