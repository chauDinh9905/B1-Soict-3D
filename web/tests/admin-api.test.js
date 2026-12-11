import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ApiClient} from '../src/core/ApiClient.js';

test('API admin dùng cookie cùng trang, đúng method/path và không có Bearer', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({url, ...options});
    return new Response(null, {status: 204});
  });
  const api = new ApiClient({API_URL: '/api'});
  await api.adminCampus(); await api.adminBuilding('b1');
  await api.createPoi({id: 'b1-test'}); await api.updatePoi('b1-test', {title: 'Mới'}); await api.deletePoi('b1-test');
  await api.adminFeedback(); await api.deleteFeedback(1); await api.adminStats();
  await api.adminReports('open'); await api.resolveReport({targetType: 'luck_wish', targetId: 'sample', action: 'hide'});
  assert.deepEqual(calls.map(c => [c.method ?? 'GET', c.url.replace(/\?adminRead=[^&]+$/, '')]), [
    ['GET', '/api/campus'], ['GET', '/api/buildings/b1'], ['POST', '/api/pois'], ['PUT', '/api/pois/b1-test'], ['DELETE', '/api/pois/b1-test'],
    ['GET', '/api/feedback'], ['DELETE', '/api/feedback/1'], ['GET', '/api/stats'], ['GET', '/api/reports?status=open'], ['POST', '/api/reports/resolve'],
  ]);
  assert.ok(calls.every(c => c.credentials === 'same-origin' && !c.headers?.Authorization));
});

test('đọc POI quản trị luôn dùng URL mới, không đọc lại bản cache public sau khi ghi', async t => {
  const urls = [];
  t.mock.method(globalThis, 'fetch', async url => {
    urls.push(url); return new Response(JSON.stringify({pois: []}));
  });
  const api = new ApiClient({API_URL: '/api'});
  await api.adminBuilding('b1'); await api.adminBuilding('b1');
  assert.notEqual(urls[0], urls[1]);
  assert.ok(urls.every(url => /^\/api\/buildings\/b1\?adminRead=[0-9a-f-]{36}$/.test(url)));
});
