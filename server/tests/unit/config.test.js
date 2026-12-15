// Chốt chặn production trong config.js: cấu hình nguy hiểm thì tiến trình phải DỪNG, không chạy âm thầm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const CONFIG = new URL('../../src/config.js', import.meta.url).href;
const GOOD_SECRET = randomBytes(32).toString('base64url');
const GOOD_PRESENCE = randomBytes(32).toString('base64url');

// Giữ biến hệ thống (PATH, SystemRoot trên Windows…), bỏ mọi biến của ứng dụng để test không phụ thuộc máy.
const APP_KEYS = /^(ORIGIN_SECRETS|APP_URL|MAIL_.*|SMTP_URL|RUN_WORKER|DEBUG_PROXY|NODE_ENV|PORT|DATABASE_URL.*|PG_.*|REDIS_URL|SESSION_SECRETS|TRUST_PROXY|APP_ORIGINS|RUN_MIGRATIONS|CONTENT_DIR|LOG_LEVEL|RATE_LIMIT_SCALE|PASSWORD_.*|PRESENCE_SECRET|WS_.*)$/;
const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !APP_KEYS.test(k)));

/** Nạp config.js trong tiến trình con với đúng bộ biến môi trường cho trước. */
function loadConfig(env) {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(CONFIG)}); console.log('OK')`], {
    env: { ...baseEnv, DATABASE_URL: 'postgres://x@localhost/x', REDIS_URL: 'redis://localhost', ...env },
    encoding: 'utf8',
  });
  return { ok: r.status === 0 && r.stdout.includes('OK'), out: r.stdout + r.stderr };
}

const prod = (extra = {}) => ({
  NODE_ENV: 'production', SESSION_SECRETS: GOOD_SECRET, APP_ORIGINS: 'https://b1.vercel.app', APP_URL: 'https://b1.vercel.app',
  TRUST_PROXY: '1', MAIL_TRANSPORT: 'smtp', PRESENCE_SECRET: GOOD_PRESENCE, ...extra,
});

test('production với cấu hình đúng -> khởi động được', () => {
  const r = loadConfig(prod());
  assert.ok(r.ok, r.out);
});

test('giới hạn password queue: từ chối số âm/0/lẻ/quá lớn; maxQueue=0 hợp lệ', () => {
  for (const [key, value] of [['PASSWORD_MAX_CONCURRENT','0'],['PASSWORD_MAX_CONCURRENT','1.5'],['PASSWORD_MAX_QUEUE','-1'],['PASSWORD_MAX_WAIT_MS','0'],['PASSWORD_MAX_WAIT_MS','60001']]) {
    const r = loadConfig(prod({[key]:value}));
    assert.equal(r.ok, false); assert.match(r.out, new RegExp(key));
  }
  assert.ok(loadConfig(prod({PASSWORD_MAX_QUEUE:'0'})).ok);
});

test('production dùng khóa mẫu trong .env.example -> dừng', () => {
  const r = loadConfig(prod({ SESSION_SECRETS: 'doi-chuoi-nay-thanh-chuoi-ngau-nhien-dai-hon-32-ky-tu' }));
  assert.equal(r.ok, false);
  assert.match(r.out, /SESSION_SECRETS/);
});

test('production quên APP_ORIGINS -> dừng', () => {
  const env = prod();
  delete env.APP_ORIGINS;
  const r = loadConfig(env);
  assert.equal(r.ok, false);
  assert.match(r.out, /APP_ORIGINS/);
});

test('production: Origin http hoặc mẫu *.vercel.app quá rộng -> dừng', () => {
  assert.equal(loadConfig(prod({ APP_ORIGINS: 'http://b1.vercel.app' })).ok, false);
  assert.equal(loadConfig(prod({ APP_ORIGINS: 'https://*.vercel.app' })).ok, false);
  assert.ok(loadConfig(prod({ APP_ORIGINS: 'https://b1.vercel.app,https://b1-*.vercel.app' })).ok);
});

test('production nới rate limit -> dừng; dev thì được', () => {
  assert.equal(loadConfig(prod({ RATE_LIMIT_SCALE: '100' })).ok, false);
  assert.ok(loadConfig({ SESSION_SECRETS: GOOD_SECRET, RATE_LIMIT_SCALE: '100' }).ok);
});

test('dev vẫn chạy với khóa mẫu (để clone về là chạy được)', () => {
  assert.ok(loadConfig({ SESSION_SECRETS: 'doi-chuoi-nay-thanh-chuoi-ngau-nhien-dai-hon-32-ky-tu' }).ok);
});

test('production: thiếu APP_URL hoặc APP_URL http -> dừng', () => {
  const env = prod();
  delete env.APP_URL;
  assert.equal(loadConfig(env).ok, false);
  assert.equal(loadConfig(prod({ APP_URL: 'http://b1.vercel.app' })).ok, false);
});

test('MAIL_TRANSPORT=http thiếu MAIL_API_URL / MAIL_API_KEY -> dừng ở production', () => {
  assert.equal(loadConfig(prod({ MAIL_TRANSPORT: 'http' })).ok, false);
  assert.ok(loadConfig(prod({ MAIL_TRANSPORT: 'http', MAIL_API_URL: 'https://api.example/emails', MAIL_API_KEY: 'k' })).ok);
});

test('ORIGIN_SECRETS quá ngắn -> dừng; brevo thiếu MAIL_API_KEY -> dừng ở production', () => {
  assert.equal(loadConfig(prod({ ORIGIN_SECRETS: 'ngan' })).ok, false);
  assert.ok(loadConfig(prod({ ORIGIN_SECRETS: 'x'.repeat(40) })).ok);
  assert.equal(loadConfig(prod({ MAIL_TRANSPORT: 'brevo' })).ok, false);
  assert.ok(loadConfig(prod({ MAIL_TRANSPORT: 'brevo', MAIL_API_KEY: 'k' })).ok);
});

test('production thiếu PRESENCE_SECRET hoặc khóa quá ngắn -> dừng', () => {
  const env = prod();
  delete env.PRESENCE_SECRET;
  for (const e of [env, prod({ PRESENCE_SECRET: 'ngan-qua' })]) {
    const r = loadConfig(e);
    assert.equal(r.ok, false);
    assert.match(r.out, /PRESENCE_SECRET/);
  }
});
