import test from 'node:test';
import assert from 'node:assert/strict';
import { parseEmailLink } from '../src/shared/emailLink.js';

const token = 'a'.repeat(43);
test('email links accept only a single valid token', () => {
  assert.deepEqual(parseEmailLink(`#verify=${token}`), { kind: 'verify', token });
  assert.deepEqual(parseEmailLink(`#reset=${token}`), { kind: 'reset', token });
  for (const hash of ['', '#verify=', '#verify=abc', `#verify=${token}&x=1`, `#lost=${token}`]) {
    assert.equal(parseEmailLink(hash), null);
  }
});
