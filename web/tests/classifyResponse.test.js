import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyResponse } from '../src/core/classifyResponse.js';

test('BUSY 503 is classified separately from unavailable backend', () => {
  const response = new Response(JSON.stringify({ code: 'BUSY' }), { status: 503, headers: { 'Retry-After': '5' } });
  assert.deepEqual(classifyResponse(response, { code: 'BUSY' }), {
    ok: false, status: 503, data: { code: 'BUSY' }, busy: true, retryAfter: 5,
  });
  assert.equal(classifyResponse(new Response(null, { status: 504 }), null).busy, undefined);
});
