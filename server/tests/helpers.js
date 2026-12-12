// Dựng server thật trên Postgres + Redis thật (từ docker compose) cho test tích hợp.
import { pool, query } from '../src/infra/db.js';
import { redis, connectRedis } from '../src/infra/redis.js';
import { migrate } from '../src/infra/migrate.js';
import { seed } from '../src/db/seed.js';
import { createApp } from '../src/app.js';

export const ORIGIN = 'http://localhost:5173';
export { query, redis, pool, connectRedis };

export async function setup() {
  try {
    await query('SELECT 1');
  } catch (err) {
    throw new Error(`Không kết nối được Postgres test (${err.message}). Đã chạy "docker compose up -d" và tạo server/.env.test chưa?`);
  }
  await connectRedis();
  await migrate({ info() {} });
  await query('TRUNCATE users, login_events, outbox, auth_tokens, oauth_accounts, feedback, visits RESTART IDENTITY CASCADE');
  await seed({ force: true });
  await redis.flushDb();
  const server = createApp({ redis }).listen(0);
  await new Promise((ok) => server.once('listening', ok));
  return {
    server,
    base: `http://127.0.0.1:${server.address().port}`,
    async teardown() {
      server.closeAllConnections();
      await new Promise((ok) => server.close(ok));
      await Promise.allSettled([pool.end(), redis.quit()]);
    },
  };
}

/** Xóa dữ liệu người dùng + bộ đếm rate limit giữa các test (giữ nguyên nội dung đã seed). */
export async function reset() {
  // CASCADE: xóa luôn nội dung người dùng tạo (lost_items, luck_wishes, luck_gifts, study_sessions, reports…).
  await query('TRUNCATE users, login_events, outbox, feedback, visits, luck_gifts RESTART IDENTITY CASCADE');
  await query('UPDATE courses SET wish_count = 0, luck_count = 0');
  await redis.flushDb();
}

/** fetch kèm "hũ cookie" đơn giản – cư xử như một trình duyệt đang mở trang. */
export function browser(base) {
  let cookie = null;
  return {
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; },
    /** session id thật (cookie có dạng s:<sid>.<chữ ký>) */
    get sid() { return cookie ? decodeURIComponent(cookie.split('=')[1]).slice(2).split('.')[0] : null; },
    async req(method, path, body, headers = {}) {
      const h = { Origin: ORIGIN, ...headers };
      if (body !== undefined) h['Content-Type'] ??= 'application/json';
      if (cookie) h.Cookie = cookie;
      const payload = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
      const res = await fetch(base + path, { method, headers: h, body: payload });
      const setCookie = res.headers.getSetCookie();
      for (const c of setCookie) {
        const pair = c.split(';')[0];
        const [name, value] = pair.split('=');
        if (name === 'sid') cookie = value ? pair : null;
      }
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      return { status: res.status, data, setCookie };
    },
  };
}

export const PASSWORD = 'mat-khau-du-dai-123';

/** Cấp quyền admin (kèm email đã xác thực – quyền admin bắt buộc điều này). */
export const makeAdmin = (email) =>
  query("UPDATE users SET role = 'admin', email_verified_at = now() WHERE lower(email) = lower($1)", [email]);

export async function loginAsAdmin(base, email = 'admin@b1.vn') {
  const b = await signedIn(base, email);
  await makeAdmin(email);
  return b;
}

/** Hộp thư giả cho test: thay cho mailer thật, giữ lại mọi email đã "gửi". */
export function fakeMailbox() {
  const sent = [];
  return {
    sent,
    sendMail: async (msg) => { sent.push(msg); },
    /** Lấy token từ link cuối cùng gửi tới `to` (#verify=… hoặc #reset=…). */
    lastToken(to, kind) {
      const msg = [...sent].reverse().find((m) => m.to === to && m.text.includes(`#${kind}=`));
      return msg?.text.match(new RegExp(`#${kind}=([A-Za-z0-9_-]+)`))?.[1] ?? null;
    },
  };
}

/** Đăng ký + (mặc định) đánh dấu email đã xác thực. Trả trình duyệt đã đăng nhập. */
export async function signedIn(base, email, { verified = true, displayName } = {}) {
  const b = browser(base);
  await b.req('POST', '/api/auth/register', { email, password: PASSWORD, ...(displayName && { displayName }) });
  if (verified) await query('UPDATE users SET email_verified_at = now() WHERE lower(email) = lower($1)', [email]);
  return b;
}

/** Ngày theo giờ Việt Nam, lệch `days` ngày so với hôm nay (YYYY-MM-DD). */
export const vnDate = (days = 0) => new Date(Date.now() + 7 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
