import {test, before, after, beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {WorkQueue} from '../../src/shared/workQueue.js';

// Mỗi file integration là một tiến trình riêng: chỉ đổi cấu hình cho suite này.
process.env.PASSWORD_MAX_CONCURRENT = '1';
process.env.PASSWORD_MAX_QUEUE = '1';
process.env.PASSWORD_MAX_WAIT_MS = '8000';
const {setup, reset, browser, ORIGIN, PASSWORD} = await import('../helpers.js');
const {hashPassword, verifyPassword, DUMMY_HASH} = await import('../../src/shared/password.js');
const {LIMITS} = await import('../../src/middleware/rateLimit.js');
let env;
before(async () => { env = await setup(); });
after(async () => { await env?.teardown(); });
beforeEach(reset);
const login = async email => {
  const r = await fetch(`${env.base}/api/auth/login`, {method:'POST',
    headers:{Origin:ORIGIN,'Content-Type':'application/json'}, body:JSON.stringify({email,password:PASSWORD})});
  return {status:r.status, retry:r.headers.get('retry-after'), data:await r.json()};
};

test('5 đăng nhập song song với 1 slot/1 chỗ chờ có 503 BUSY và Retry-After, server phục hồi', async () => {
  await browser(env.base).req('POST','/api/auth/register',{email:'queue@b1.vn',password:PASSWORD});
  const results = await Promise.all(Array.from({length:5}, () => login('queue@b1.vn')));
  assert.ok(results.some(r => r.status===503));
  assert.ok(results.some(r => r.status===200));
  for (const r of results) {
    assert.ok([200,503].includes(r.status));
    if (r.status===503) { assert.equal(r.data.code,'BUSY'); assert.equal(r.retry,'5'); }
  }
  assert.equal((await login('queue@b1.vn')).status,200);
});

test('hash/verify dùng chung hàng; email thật và giả khi đầy trả cùng 503, BUSY không bị biến thành sai mật khẩu', async t => {
  await browser(env.base).req('POST','/api/auth/register',{email:'real-queue@b1.vn',password:PASSWORD});
  let release;
  const gate = new Promise(r => { release=r; });
  const execute = WorkQueue.prototype.execute;
  t.mock.method(WorkQueue.prototype,'execute',function(fn) {
    return execute.call(this,async () => { await gate; return fn(); });
  });
  const running = hashPassword(PASSWORD), waiting = verifyPassword(PASSWORD,DUMMY_HASH);
  try {
    await assert.rejects(hashPassword(PASSWORD), e => e.code==='BUSY');
    await assert.rejects(verifyPassword(PASSWORD,DUMMY_HASH), e => e.code==='BUSY');
    const [known, unknown] = await Promise.all([login('real-queue@b1.vn'), login('unknown-queue@b1.vn')]);
    assert.equal(known.status,503); assert.equal(unknown.status,503);
    assert.equal(known.retry,'5'); assert.equal(unknown.retry,'5');
    assert.deepEqual(known.data,unknown.data);
    // Máy chủ bận không được tiêu hao cả hạn mức (IP,email) lẫn hạn mức theo tài khoản.
    for (let i=0; i<=LIMITS.loginPerAccount.limit; i++) assert.equal((await login('real-queue@b1.vn')).status,503);
  } finally { release(); await Promise.all([running,waiting]); }
});
