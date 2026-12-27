// TẦNG NGHIỆP VỤ: Đồ thất lạc B1 (tính năng 8). Không biết gì về HTTP.
import { tx } from '../../infra/db.js';
import { enqueue } from '../../infra/outbox.js';
import { AppError, httpError } from '../../shared/errors.js';
import { publicName } from '../../shared/users.js';
import { CATEGORIES } from './schemas.js';
import * as repo from './repository.js';

export const LIMITS = Object.freeze({
  openPerUser: 3,
  extendDays: 14,
  marginMeters: 20,          // ghim được ra ngoài hộp bao tòa nhà 20 m (sân trước, bãi xe)
  happenedMaxDaysAgo: 30,
  resolvedKeepDays: 7,
});

const DAY = 86_400_000;
const todayVN = (now = Date.now()) => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);
const NOT_FOUND = () => httpError(404, 'Không có tin này (có thể đã hết hạn)');

function toDateString(d) {
  if (typeof d === 'string') return d.slice(0, 10);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Hình dạng công khai: KHÔNG có user_id (để không ai ghép được các tin của cùng một người). */
export const toPublic = (i) => ({
  id: i.id,
  buildingId: i.building_id,
  interiorId: i.interior_id,
  kind: i.kind,
  category: i.category,
  title: i.title,
  description: i.description,
  position: [i.x, i.y, i.z],
  happenedOn: toDateString(i.happened_on),
  author: publicName(i.author),
  createdAt: i.created_at,
  expiresAt: i.expires_at,
});
const toMine = (i) => ({ ...toPublic(i), status: i.status, extended: i.extended, showName: i.show_name });

export const categories = () => Object.entries(CATEGORIES).map(([id, name]) => ({ id, name }));

/** Ghim phải nằm trong hộp bao của tòa nhà (placeholder.size, tâm ở gốc) cộng biên; phòng phải có trong interiors. */
function checkPlace(building, { position, interiorId }) {
  if (interiorId && !(building.interiors ?? []).some((it) => it.id === interiorId)) {
    throw new AppError(400, 'VALIDATION', 'Tòa nhà không có phòng này');
  }
  const [sx, sy, sz] = building.placeholder ?? [200, 100, 200];
  const m = LIMITS.marginMeters;
  const [x, y, z] = position;
  if (Math.abs(x) > sx / 2 + m || Math.abs(z) > sz / 2 + m || y < -10 || y > sy + m) {
    throw new AppError(400, 'VALIDATION', 'Vị trí ghim nằm ngoài khu vực tòa nhà');
  }
}

function checkHappenedOn(day, now = Date.now()) {
  if (day > todayVN(now) || day < todayVN(now - LIMITS.happenedMaxDaysAgo * DAY)) {
    throw new AppError(400, 'VALIDATION', `Ngày xảy ra phải trong ${LIMITS.happenedMaxDaysAgo} ngày gần đây`);
  }
}

export async function list(q) {
  return (await repo.listPublic(q)).map(toPublic);
}

/** Sự kiện kênh lost:<tòa nhà> sau khi một tin thay đổi: tin còn hiện thì gửi nội dung mới, không thì báo gỡ. */
export async function itemEvent(id, buildingId) {
  const row = await repo.findPublic(id);
  return { channel: `lost:${buildingId}`, data: row ? { type: 'item', item: toPublic(row) } : { type: 'gone', id } };
}

export async function create(user, body) {
  checkHappenedOn(body.happenedOn);
  return tx(async (c) => {
    const building = await repo.buildingInfo(body.buildingId, c);
    if (!building) throw httpError(404, 'Không có tòa nhà này');
    checkPlace(building, body);
    if ((await repo.countOpenOf(c, user.id)) >= LIMITS.openPerUser) {
      throw new AppError(409, 'LOST_LIMIT', `Mỗi người có tối đa ${LIMITS.openPerUser} tin đang mở. Đóng bớt tin cũ trước.`);
    }
    const row = await repo.insert(c, { ...body, userId: user.id });
    return toMine({ ...row, author: row.show_name ? user.display_name : null });
  });
}

const COLUMNS = { category: 'category', title: 'title', description: 'description', interiorId: 'interior_id', showName: 'show_name' };

export async function update(user, id, body) {
  return tx(async (c) => {
    const item = await repo.find(id, c, { lock: true });
    if (!item) throw NOT_FOUND();
    if (item.user_id !== user.id) throw httpError(403, 'Không phải tin của bạn');
    if (item.status === 'hidden') throw new AppError(403, 'HIDDEN', 'Tin đang bị ẩn để kiểm duyệt, chỉ xóa được');
    const cols = {};
    for (const [k, col] of Object.entries(COLUMNS)) if (body[k] !== undefined) cols[col] = body[k];
    if (body.position || body.interiorId !== undefined) {
      const building = await repo.buildingInfo(item.building_id, c);
      const position = body.position ?? [item.x, item.y, item.z];
      checkPlace(building, { position, interiorId: body.interiorId !== undefined ? body.interiorId : item.interior_id });
      [cols.x, cols.y, cols.z] = position;
    }
    let row = item;
    if (Object.keys(cols).length) row = await repo.update(c, id, cols);
    if (body.extend) {
      if (item.extended) throw new AppError(409, 'ALREADY_EXTENDED', 'Tin chỉ được gia hạn một lần');
      if (item.status !== 'open') throw new AppError(409, 'NOT_OPEN', 'Tin đã đóng, không gia hạn được');
      row = await repo.extend(c, id, LIMITS.extendDays);
    }
    if (body.resolve && item.status === 'open') {
      await repo.setStatus(c, id, 'resolved');
      row = await repo.find(id, c);
    }
    return toMine({ ...row, author: row.show_name ? user.display_name : null });
  });
}

/** Chủ tin hoặc admin xóa. Trả id tòa nhà của tin. */
export async function remove(user, id) {
  return tx(async (c) => {
    const item = await repo.find(id, c, { lock: true });
    if (!item) throw NOT_FOUND();
    if (item.user_id !== user.id && user.role !== 'admin') throw httpError(403, 'Không phải tin của bạn');
    await repo.remove(c, id);
    return item.building_id;
  });
}

/**
 * Gửi lời nhắn cho người đăng qua email (outbox, trong CÙNG transaction với lượt liên hệ).
 * Người đăng chỉ thấy email người liên hệ nếu người đó tích shareEmail (đặt làm Reply-To).
 * Email người đăng KHÔNG BAO GIỜ lộ cho người liên hệ.
 */
export async function contact(user, id, { message, shareEmail }) {
  await tx(async (c) => {
    const item = await repo.find(id, c);
    if (!item || item.status !== 'open' || item.expires_at <= new Date()) throw NOT_FOUND();
    if (item.user_id === user.id) throw new AppError(400, 'OWN_CONTENT', 'Đây là tin của bạn');
    if (!(await repo.addContact(c, id, user.id))) throw new AppError(409, 'ALREADY_CONTACTED', 'Bạn đã liên hệ tin này rồi');
    // userId = người liên hệ: xóa tài khoản người này thì email chưa gửi cũng bị hủy (users/repository.js).
    await enqueue(c, 'lostfound.contact', { userId: user.id, ownerId: item.user_id, itemId: id, message, shareEmail });
  });
}

export async function mine(user) {
  return (await repo.itemsOf(user.id)).map((i) => toMine({ ...i, author: i.show_name ? user.display_name : null }));
}
