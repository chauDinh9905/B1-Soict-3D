// Fixture dành riêng cho web/tests/admin.local.browser.js, tuyệt đối không chạy trên DB dev/production.
import { config } from '../src/config.js';
import { pool, tx } from '../src/infra/db.js';
import { hashPassword } from '../src/shared/password.js';

try {
  const pg = new URL(config.DATABASE_URL), redis = new URL(config.REDIS_URL);
  const local = host => ['localhost', '127.0.0.1', '[::1]'].includes(host);
  if (config.NODE_ENV !== 'test' || !local(pg.hostname) || pg.pathname !== '/tour_test'
      || !local(redis.hostname) || redis.pathname !== '/1') throw Error('Chỉ được dùng local tour_test và Redis DB 1.');
  const mode = process.argv[2];
  if (!['setup', 'cleanup'].includes(mode)) throw Error('Dùng: node --env-file-if-exists=.env.test tests/admin-fixture.js setup|cleanup');
  const emails = ['admin-smoke-session@example.test', 'owner-smoke-session@example.test'];
  const hash = mode === 'setup' ? await hashPassword('mat-khau-du-dai-123') : null;
  await tx(async c => {
    await c.query('DELETE FROM reports WHERE reporter_id IN (SELECT id FROM users WHERE email = ANY($1))', [emails]);
    await c.query('DELETE FROM users WHERE email = ANY($1)', [emails]);
    await c.query("DELETE FROM pois WHERE id = 'b1-admin-smoke'");
    if (mode === 'cleanup') return;
    const {rows:[admin]} = await c.query("INSERT INTO users(email,password_hash,role,email_verified_at) VALUES($1,$2,'admin',now()) RETURNING id", [emails[0], hash]);
    const {rows:[owner]} = await c.query('INSERT INTO users(email,email_verified_at) VALUES($1,now()) RETURNING id', [emails[1]]);
    const {rows:[wish]} = await c.query("INSERT INTO luck_wishes(user_id,course_code,message,expires_at) VALUES($1,'IT3100','Admin smoke moderation',now()+interval '1 day') RETURNING id", [owner.id]);
    await c.query("INSERT INTO reports(target_type,target_id,reporter_id,reason) VALUES('luck_wish',$1,$2,'spam')", [wish.id, admin.id]);
  });
  console.log(`Admin fixture ${mode}: local tour_test.`);
} catch (err) {
  console.error(err.message); process.exitCode = 1;
} finally { await pool.end(); }
