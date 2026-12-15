import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnectDelay } from '../src/core/RealtimeClient.js';

test('reconnect backs off and restart uses a short delay', () => {
  assert.equal(reconnectDelay(0, 0, 0.5), 1000);
  assert.equal(reconnectDelay(5, 0, 0.5), 30000);
  assert.equal(reconnectDelay(10, 1001, 0), 1000);
});
