import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthSession } from '../src/core/AuthSession.js';

test('late background refresh cannot overwrite a successful login', async () => {
  let finish;
  const api = { online: true, me: () => new Promise((resolve) => { finish = resolve; }),
    login: async () => ({ ok: true, data: { user: { id: 'user-1' } } }) };
  const auth = new AuthSession(api);
  const pending = auth.refresh();
  await auth.login({ email: 'a@b.c', password: 'example' });
  finish(null);
  await pending;
  assert.deepEqual(auth.user, { id: 'user-1' });
});

test('temporary failure while refreshing keeps the signed-in user', async () => {
  const auth = new AuthSession({ me: async () => undefined });
  auth.setUser({ id: 'user-1' });
  await auth.refresh({ force: true });
  assert.deepEqual(auth.user, { id: 'user-1' });
});
