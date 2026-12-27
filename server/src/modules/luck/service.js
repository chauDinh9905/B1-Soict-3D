// TẦNG NGHIỆP VỤ: Xin vía qua môn (tính năng 29). Không biết gì về HTTP.
import { tx } from '../../infra/db.js';
import { AppError, httpError } from '../../shared/errors.js';
import { publicName } from '../../shared/users.js';
import { wishPresetText, giftPresetText, activePresets } from './presets.js';
import * as repo from './repository.js';

export const LIMITS = Object.freeze({
  openWishesPerUser: 10,          // đủ cho một kỳ thi
  wishDaysAfterExam: 3,           // lượt xin còn hiện 3 ngày sau ngày thi
  wishMaxDays: 60,                // tối đa 60 ngày kể từ lúc tạo
  wishDefaultDays: 30,            // không nhập ngày thi
  examDateMaxAheadDays: 120,
});

const DAY = 86_400_000;
/** Ngày hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
const todayVN = (now = Date.now()) => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);

/** Hạn của lượt xin: ngày thi + 3 ngày (hết ngày, giờ VN), không quá 60 ngày; không có ngày thi thì 30 ngày. */
export function wishExpiry(examDate, now = Date.now()) {
  const cap = now + LIMITS.wishMaxDays * DAY;
  if (!examDate) return new Date(now + LIMITS.wishDefaultDays * DAY);
  const endOfDayVN = Date.parse(`${examDate}T23:59:59+07:00`) + LIMITS.wishDaysAfterExam * DAY;
  return new Date(Math.min(endOfDayVN, cap));
}

const NO_COURSE = () => httpError(404, 'Không có môn này');

// ---------- hình dạng trả cho trình duyệt ----------
const courseOut = (c) => ({
  code: c.code, name: c.name, nameEn: c.name_en, credits: c.credits, unit: c.unit,
  wishCount: c.wish_count, luckCount: c.luck_count,
});
const wishOut = (w) => ({
  id: w.id,
  courseCode: w.course_code,
  examDate: w.exam_date ? toDateString(w.exam_date) : null,
  presetId: w.preset_id,
  message: w.preset_id ? wishPresetText(w.preset_id) : w.message,
  author: publicName(w.author),
  luckReceived: w.luck_received,
  createdAt: w.created_at,
  expiresAt: w.expires_at,
});
const giftOut = (g) => ({
  id: g.id,
  courseCode: g.course_code,
  wishId: g.wish_id,
  presetId: g.preset_id,
  message: g.preset_id ? giftPresetText(g.preset_id) : g.message,
  author: publicName(g.author),
  createdAt: g.created_at,
});
// pg trả cột date thành Date lúc 00:00 giờ máy chủ → lấy lại đúng ngày theo giờ địa phương.
function toDateString(d) {
  if (typeof d === 'string') return d.slice(0, 10);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ---------- đọc công khai ----------
export const presets = () => activePresets();
export const listCourses = async (q) => (await repo.listCourses(q)).map(courseOut);

export async function getCourse(code) {
  const course = await repo.findCourse(code);
  if (!course) throw NO_COURSE();
  const [wishes, gifts] = await Promise.all([repo.recentWishes(code), repo.recentGifts(code)]);
  return { course: courseOut(course), wishes: wishes.map(wishOut), gifts: gifts.map(giftOut) };
}

// ---------- sự kiện kênh luck:<mã môn> ----------
/** Sau khi một lượt xin thay đổi: còn hiện → 'wish', không → 'unwish' (removed: đã bị xóa hẳn, không chỉ bị ẩn). */
export async function wishEvent(id, courseCode) {
  const [course, row, any] = await Promise.all([repo.findCourse(courseCode), repo.findOpenWish(id), repo.findWish(id)]);
  const wishCount = course?.wish_count ?? 0;
  return {
    channel: `luck:${courseCode}`,
    data: row ? { type: 'wish', wish: wishOut(row), wishCount } : { type: 'unwish', id, wishCount, removed: !any },
  };
}

/** Sau khi admin / báo cáo làm một lời chúc thay đổi: còn hiện → 'gift', không → 'ungift'. */
export async function giftEvent(id, courseCode, wishId) {
  const [course, row, wish] = await Promise.all([repo.findCourse(courseCode), repo.findOpenGift(id), wishId ? repo.findWish(wishId) : null]);
  const counts = { luckCount: course?.luck_count ?? 0, luckReceived: wish?.luck_received ?? null };
  return {
    channel: `luck:${courseCode}`,
    data: row ? { type: 'gift', gift: giftOut(row), ...counts } : { type: 'ungift', id, wishId, ...counts },
  };
}

// ---------- xin vía ----------
/** Trả { wish, wishCount } – kèm số đếm mới của môn. */
export async function createWish(user, body, now = Date.now()) {
  if (body.examDate) {
    const today = todayVN(now);
    const maxAhead = todayVN(now + LIMITS.examDateMaxAheadDays * DAY);
    if (body.examDate < todayVN(now - DAY) || body.examDate > maxAhead) {
      throw new AppError(400, 'VALIDATION', `Ngày thi phải từ hôm qua đến ${LIMITS.examDateMaxAheadDays} ngày tới (hôm nay ${today})`);
    }
  }
  return tx(async (c) => {
    if (!(await repo.findCourse(body.courseCode, c))) throw NO_COURSE();
    await repo.purgeOwnExpired(c, user.id, body.courseCode);
    if ((await repo.countOpenWishesOf(c, user.id)) >= LIMITS.openWishesPerUser) {
      throw new AppError(409, 'WISH_LIMIT', `Mỗi người xin tối đa ${LIMITS.openWishesPerUser} môn cùng lúc`);
    }
    const wish = await repo.insertWish(c, { ...body, userId: user.id, expiresAt: wishExpiry(body.examDate, now) });
    if (!wish) throw new AppError(409, 'ALREADY_WISHED', 'Bạn đã xin vía môn này rồi');
    await repo.addCourseCounts(c, body.courseCode, { wishes: 1 });
    const course = await repo.findCourse(body.courseCode, c);
    return { wish: wishOut({ ...wish, author: wish.show_name ? user.display_name : null }), wishCount: course.wish_count };
  });
}

/** Chủ lượt xin rút lại, hoặc admin xóa. Trả mã môn. */
export async function removeWish(user, id) {
  return tx(async (c) => {
    const wish = await repo.findWish(id, c, { lock: true });
    if (!wish) throw httpError(404, 'Không có lượt xin vía này');
    if (wish.user_id !== user.id && user.role !== 'admin') throw httpError(403, 'Không phải lượt xin vía của bạn');
    await repo.deleteWish(c, wish);
    return wish.course_code;
  });
}

// ---------- cho vía ----------
/** Trả { gift, luckCount, luckReceived } – kèm số đếm mới để frontend và websocket hiện ngay. */
export async function giveLuck(user, body) {
  return tx(async (c) => {
    if (!(await repo.findCourse(body.courseCode, c))) throw NO_COURSE();
    let wish = null;
    if (body.wishId) {
      wish = await repo.findWish(body.wishId, c, { lock: true });
      if (!wish || wish.status !== 'open' || wish.expires_at <= new Date() || wish.course_code !== body.courseCode) {
        throw httpError(404, 'Không có lượt xin vía này (có thể đã hết hạn)');
      }
      if (wish.user_id === user.id) throw new AppError(400, 'OWN_WISH', 'Không thể tự cho vía chính mình');
    }
    const gift = await repo.insertGift(c, { ...body, giverId: user.id });
    if (!gift) throw new AppError(409, 'ALREADY_GIVEN', 'Bạn đã cho vía lượt xin này rồi');
    await repo.addCourseCounts(c, body.courseCode, { luck: 1 });
    if (wish) await repo.addWishLuck(c, wish.id, 1);
    const course = await repo.findCourse(body.courseCode, c);
    return {
      gift: giftOut({ ...gift, author: gift.show_name ? user.display_name : null }),
      luckCount: course.luck_count,
      luckReceived: wish ? wish.luck_received + 1 : null,
    };
  });
}

// ---------- của tôi ----------
export async function mine(user) {
  const rows = await repo.wishesOf(user.id);
  const now = new Date();
  return rows.map((w) => ({
    ...wishOut({ ...w, author: w.show_name ? user.display_name : null }),
    courseName: w.course_name,
    hidden: w.status === 'hidden',
    expired: w.expires_at <= now,
  }));
}
