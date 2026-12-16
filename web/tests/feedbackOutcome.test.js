import test from 'node:test';
import assert from 'node:assert/strict';
import { feedbackOutcome } from '../src/features/feedback/outcome.js';

test('feedback outcome maps API results to messages', () => {
  assert.equal(feedbackOutcome({ ok: true, status: 201, data: { id: 1 } }).ok, true);
  const offline = feedbackOutcome({ ok: false, offline: true, status: 0, data: null });
  assert.equal(offline.ok, false);
  assert.match(offline.text, /tạm nghỉ/);
  assert.match(feedbackOutcome({ ok: false, status: 429, data: { error: 'x' } }).text, /10 phút/);
  assert.match(feedbackOutcome({ ok: false, status: 503, busy: true, data: { code: 'BUSY' } }).text, /bận/);
  assert.equal(feedbackOutcome({ ok: false, status: 400, data: { error: 'Thiếu nội dung' } }).text, 'Thiếu nội dung');
  assert.match(feedbackOutcome({ ok: false, status: 400, data: null }).text, /Chưa gửi được/);
  assert.equal(feedbackOutcome(undefined).ok, false);
});
