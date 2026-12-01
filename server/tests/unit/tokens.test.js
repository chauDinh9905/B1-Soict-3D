import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newToken, hashToken } from '../../src/shared/tokens.js';

test('token: 43 ký tự base64url, mỗi lần một khác', () => {
  const a = newToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, newToken());
});

test('hashToken: sha256 hex ổn định, không chứa token gốc', () => {
  const t = newToken();
  assert.equal(hashToken(t), hashToken(t));
  assert.match(hashToken(t), /^[0-9a-f]{64}$/);
  assert.ok(!hashToken(t).includes(t));
});
