import session from 'express-session';
import { createHash } from 'node:crypto';
import { RedisStore } from 'connect-redis';
import { config } from '../config.js';

const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
export const ABSOLUTE_MAX_MS = 30 * 24 * 60 * 60 * 1000;
export const COOKIE_NAME = 'sid';

export const cookieOptions = {
  httpOnly: true,                // JavaScript trên trang không đọc được
  secure: config.isProd,         // chỉ gửi qua HTTPS ở production
  sameSite: 'lax',               // không gửi kèm POST từ trang web khác
  path: '/',
};

/** Session lưu trên Redis → mọi bản sao server dùng chung, đăng xuất có hiệu lực ngay. */
export function createSessionMiddleware(redis) {
  return session({
    name: COOKIE_NAME,
    store: new RedisStore({ client: redis, prefix: 'sess:' }),
    secret: config.SESSION_SECRETS,  // phần tử đầu để ký; các phần tử sau vẫn được chấp nhận → đổi khóa êm
    resave: false,
    saveUninitialized: false,        // chưa đăng nhập thì không tạo session, không đặt cookie
    rolling: true,                   // còn dùng thì còn gia hạn; 7 ngày không dùng thì hết hạn
    cookie: { ...cookieOptions, maxAge: SEVEN_DAYS },
  });
}

/** Hạn tuyệt đối: dù dùng liên tục, sau 30 ngày phải đăng nhập lại. */
export function absoluteTimeout(req, res, next) {
  const s = req.session;
  if (s?.userId && Date.now() - (s.createdAt ?? 0) > ABSOLUTE_MAX_MS) {
    return s.destroy(() => {
      res.clearCookie(COOKIE_NAME, cookieOptions);
      res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn', code: 'SESSION_EXPIRED' });
    });
  }
  next();
}

// ---------------------------------------------------------------------------------------------
// Quản lý phiên theo người dùng. Mỗi user có tập Redis user:sessions:<userId> chứa các session id
// đang đăng nhập → liệt kê thiết bị, đăng xuất từ xa, đăng xuất mọi nơi khi đổi / đặt lại mật khẩu.
// Dùng chung cho modules auth và users (module không import lẫn nhau).
// ---------------------------------------------------------------------------------------------
const sessionsKey = (userId) => `user:sessions:${userId}`;
const sessionKey = (sid) => `sess:${sid}`;
const promisifySession = (fn) => new Promise((ok, fail) => fn((err) => (err ? fail(err) : ok())));

/** Id công khai của một phiên: sha256(sid) rút gọn. KHÔNG BAO GIỜ trả sid thật cho trình duyệt. */
export const publicSessionId = (sid) => createHash('sha256').update(sid).digest('base64url').slice(0, 22);

/** Tạo session MỚI (chống session fixation) và ghi nhận thiết bị vào danh sách của user. */
export async function establishSession(req, redis, user) {
  const oldSid = req.sessionID;
  const oldUserId = req.session?.userId;
  await promisifySession((cb) => req.session.regenerate(cb));
  if (oldUserId) await redis.sRem(sessionsKey(oldUserId), oldSid);   // session cũ đã bị xóa → bỏ khỏi danh sách
  req.session.userId = user.id;
  req.session.createdAt = Date.now();
  req.session.userAgent = req.get('user-agent')?.slice(0, 200) ?? null;
  await promisifySession((cb) => req.session.save(cb));
  const key = sessionsKey(user.id);
  await redis.sAdd(key, req.sessionID);
  await redis.pExpire(key, ABSOLUTE_MAX_MS);
}

/** Đăng xuất phiên hiện tại và xóa cookie. */
export async function endSession(req, res, redis) {
  const { userId } = req.session ?? {};
  const sid = req.sessionID;
  if (req.session) await promisifySession((cb) => req.session.destroy(cb));
  if (userId) await redis.sRem(sessionsKey(userId), sid);
  res.clearCookie(COOKIE_NAME, cookieOptions);
}

// Redis đơn/Upstash; chưa hỗ trợ Redis Cluster vì các khóa chưa cùng hash slot.
// Không DEL rồi tạo lại tập: SADD từ lần đăng nhập đồng thời phải còn được theo dõi.
const END_ALL_SESSIONS = `
local sids = redis.call('SMEMBERS', KEYS[1])
for _, sid in ipairs(sids) do
  if sid ~= ARGV[1] then
    redis.call('DEL', 'sess:' .. sid)
    redis.call('SREM', KEYS[1], sid)
  end
end
if ARGV[1] ~= '' then redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
return #sids`;

/** Đăng xuất mọi thiết bị của user, trừ exceptSid (nếu có), trong một thao tác nguyên tử. */
export async function endAllSessions(redis, userId, exceptSid = null) {
  await redis.eval(END_ALL_SESSIONS, {
    keys: [sessionsKey(userId)],
    arguments: [exceptSid ?? '', String(ABSOLUTE_MAX_MS)],
  });
}

/** Danh sách thiết bị đang đăng nhập (mới nhất trước). Tự dọn sid đã hết hạn khỏi tập. */
export async function listSessions(redis, userId, currentSid) {
  const key = sessionsKey(userId);
  const sids = await redis.sMembers(key);
  if (!sids.length) return [];
  const raws = await redis.mGet(sids.map(sessionKey));
  const out = [];
  for (const [i, raw] of raws.entries()) {
    const sid = sids[i];
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { /* dữ liệu hỏng → coi như đã hết hạn */ }
    if (!data || data.userId !== userId) {
      await redis.sRem(key, sid);
      continue;
    }
    out.push({
      id: publicSessionId(sid),
      current: sid === currentSid,
      createdAt: new Date(data.createdAt ?? 0).toISOString(),
      userAgent: data.userAgent ?? null,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Đăng xuất MỘT thiết bị theo id công khai. Trả sid thật đã xóa, hoặc null nếu không có. */
export async function endSessionByPublicId(redis, userId, publicId) {
  const key = sessionsKey(userId);
  const sid = (await redis.sMembers(key)).find((s) => publicSessionId(s) === publicId);
  if (!sid) return null;
  await redis.del(sessionKey(sid));
  await redis.sRem(key, sid);
  return sid;
}
