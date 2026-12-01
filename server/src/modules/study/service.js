// TẦNG NGHIỆP VỤ: Study with me (tính năng 26). Đồng hồ Pomodoro / âm thanh chạy ở trình duyệt;
// backend chỉ (1) đếm người đang học (Redis) và (2) ghi số phút cho người đã đăng nhập (Postgres).
import { tx } from '../../infra/db.js';
import { AppError, httpError } from '../../shared/errors.js';
import * as repo from './repository.js';
import * as live from './live.js';

export const LIMITS = Object.freeze({ dailyMinutes: 600, keepDays: 180 });

const spotOut = (s) => ({
  id: s.id,
  buildingId: s.building_id,
  interiorId: s.interior_id,
  name: s.name,
  description: s.description,
  view: s.view,
  position: s.position,
  target: s.target,
  defaultSound: s.default_sound,
});

export async function spots(buildingId) {
  return (await repo.spotsOf(buildingId)).map(spotOut);
}

export const counts = (redis, buildingId) => live.readCounts(redis, buildingId);

function who(user, visitorId) {
  if (!user && !visitorId) throw new AppError(400, 'VALIDATION', 'Khách cần gửi visitorId');
  return live.visitorHash({ userId: user?.id, visitorId });
}

/**
 * Bắt đầu phiên: đăng ký đếm người (thay phiên cũ nếu có); đã đăng nhập thì chốt phiên cũ và tạo phiên mới.
 * Trả { sessionId, buildingId, endsAt }.
 */
export async function start(redis, user, { spotId, plannedMinutes, visitorId }) {
  const spot = await repo.findSpot(spotId);
  if (!spot) throw httpError(404, 'Không có góc học này');
  let sessionId = null;
  if (user) {
    sessionId = await tx(async (c) => {
      await repo.closeOpen(c, user.id, LIMITS.dailyMinutes);
      return (await repo.insertSession(c, { userId: user.id, spotId, plannedMinutes })).id;
    });
  }
  await live.startPresence(redis, { buildingId: spot.building_id, spotId, hash: who(user, visitorId), minutes: plannedMinutes });
  return { sessionId, buildingId: spot.building_id, endsAt: new Date(Date.now() + plannedMinutes * 60_000).toISOString() };
}

/**
 * Dừng phiên (cả khi trình duyệt đóng tab – sendBeacon).
 * Trả { minutes: số phút được ghi cho phiên vừa dừng, todayMinutes } – cả hai null nếu là khách.
 */
export async function stop(redis, user, { buildingId, sessionId, visitorId }) {
  await live.stopPresence(redis, { buildingId, hash: who(user, visitorId) });
  if (!user) return { minutes: null, todayMinutes: null };
  const closed = await tx((c) => repo.closeOpen(c, user.id, LIMITS.dailyMinutes, sessionId ? { sessionId } : {}));
  const s = await repo.stats(user.id);
  return { minutes: closed.length ? closed.reduce((n, x) => n + x.minutes, 0) : 0, todayMinutes: s.today };
}

export async function mine(user) {
  const s = await repo.stats(user.id);
  return {
    todayMinutes: s.today,
    weekMinutes: s.week,
    dailyLimit: LIMITS.dailyMinutes,
    bySpot: s.bySpot.map((r) => ({ spotId: r.spot_id, name: r.name, minutes: r.minutes })),
    active: s.active && {
      sessionId: s.active.id, spotId: s.active.spot_id, buildingId: s.active.building_id,
      plannedMinutes: s.active.planned_minutes, startedAt: s.active.started_at,
    },
  };
}
