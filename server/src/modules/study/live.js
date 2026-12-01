// "N người đang học ở góc này" – trên Redis, KHÔNG ghi Postgres (docs/decisions/008).
// Mỗi phiên chỉ ĐĂNG KÝ MỘT LẦN kèm giờ kết thúc dự kiến (không heartbeat):
//   study:{b1}:live          sorted set, member "<spotId>|<visitorHash>", score = giờ kết thúc (epoch giây)
//   study:{b1}:who:<hash>    member hiện tại của người này (mỗi người chỉ một phiên đang chạy), TTL = đến giờ kết thúc
// Dấu {b1} (hash tag) giữ mọi khóa của một tòa nhà chung một slot – script chạy được cả trên Redis cluster.
// Chi phí: bắt đầu / dừng = 1 lệnh EVAL; đọc = 1 ZRANGEBYSCORE cho cả tòa nhà, có cache trong bộ nhớ.
import { createHmac } from 'node:crypto';
import { config } from '../../config.js';

const liveKey = (b) => `study:{${b}}:live`;
const whoKey = (b, hash) => `study:{${b}}:who:${hash}`;
const KEY_TTL = 3 * 3600;                 // khóa tự mất sau 3 giờ không ai dùng

/** Định danh không lộ ai: HMAC của id tài khoản (đã đăng nhập) hoặc id ngẫu nhiên trình duyệt tự sinh (khách). */
export function visitorHash({ userId, visitorId }) {
  const who = userId ? `u:${userId}` : `v:${visitorId}`;
  return createHmac('sha256', config.PRESENCE_SECRET).update(who).digest('base64url').slice(0, 22);
}

const START = `
local old = redis.call('GET', KEYS[2])
if old then redis.call('ZREM', KEYS[1], old) end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[1])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[3])
redis.call('SET', KEYS[2], ARGV[1], 'EX', ARGV[4])
redis.call('EXPIRE', KEYS[1], ARGV[5])
return 1`;

const STOP = `
local old = redis.call('GET', KEYS[2])
if old then redis.call('ZREM', KEYS[1], old) end
redis.call('DEL', KEYS[2])
return old and 1 or 0`;

const nowSec = () => Math.floor(Date.now() / 1000);

export async function startPresence(redis, { buildingId, spotId, hash, minutes }) {
  const end = nowSec() + minutes * 60;
  await redis.eval(START, {
    keys: [liveKey(buildingId), whoKey(buildingId, hash)],
    arguments: [`${spotId}|${hash}`, String(end), String(nowSec()), String(minutes * 60), String(KEY_TTL)],
  });
  cache.delete(buildingId);
}

export async function stopPresence(redis, { buildingId, hash }) {
  const n = await redis.eval(STOP, { keys: [liveKey(buildingId), whoKey(buildingId, hash)], arguments: [] });
  cache.delete(buildingId);
  return n === 1;
}

// Cache trong bộ nhớ mỗi bản sao: nhiều người hỏi cùng lúc chỉ tốn một lệnh Redis.
const CACHE_MS = 10_000;
const cache = new Map();          // buildingId -> { at, value }

/** { counts: { spotId: n }, total, at } – phiên đã quá giờ kết thúc không được đếm. */
export async function readCounts(redis, buildingId, { fresh = false } = {}) {
  const hit = cache.get(buildingId);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const members = await redis.zRangeByScore(liveKey(buildingId), nowSec(), '+inf');
  const counts = {};
  for (const m of members) {
    const spot = m.slice(0, m.lastIndexOf('|'));
    counts[spot] = (counts[spot] ?? 0) + 1;
  }
  const value = { counts, total: members.length, at: new Date().toISOString() };
  cache.set(buildingId, { at: Date.now(), value });
  return value;
}

/** Cho test: xóa cache trong bộ nhớ. */
export const clearCache = () => cache.clear();
