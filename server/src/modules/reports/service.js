// TẦNG NGHIỆP VỤ: báo cáo vi phạm và xử lý của admin. Không biết gì về HTTP.
import { tx } from '../../infra/db.js';
import { announce } from '../../infra/events.js';
import { AppError, httpError } from '../../shared/errors.js';
import { TARGETS } from './targets.js';
import * as repo from './repository.js';

/** Từ chừng này người KHÁC NHAU báo cáo (chưa xử lý) thì nội dung tự ẩn, chờ admin xem. */
export const AUTO_HIDE_THRESHOLD = 3;

const NO_PUBLISH = async () => {};
const NOT_FOUND = () => httpError(404, 'Không có nội dung này');

/** Trả { autoHidden } – true nếu báo cáo này làm nội dung bị ẩn. */
export async function report(user, body, log, publish = NO_PUBLISH) {
  const target = TARGETS[body.targetType];
  let hidden = null;                       // nội dung vừa bị tự ẩn
  const out = await tx(async (c) => {
    const item = await target.find(body.targetId, c);
    if (!item) throw NOT_FOUND();
    if (item.ownerId && item.ownerId === user.id) throw new AppError(400, 'OWN_CONTENT', 'Không thể báo cáo nội dung của chính mình');
    const added = await repo.insert(c, { ...body, reporterId: user.id });
    if (!added) throw new AppError(409, 'ALREADY_REPORTED', 'Bạn đã báo cáo nội dung này rồi');
    const n = await repo.countOpen(c, body.targetType, body.targetId);
    if (n >= AUTO_HIDE_THRESHOLD && item.status !== 'hidden') {
      await target.setHidden(body.targetId, true, c);
      log?.info({ targetType: body.targetType, targetId: body.targetId, reports: n }, '[reports] tự ẩn nội dung');
      hidden = item;
      return { autoHidden: true };
    }
    return { autoHidden: false };
  });
  if (hidden) await announce(publish, () => target.event(hidden));   // sau COMMIT: gỡ khỏi màn hình người đang xem
  return out;
}

/** Danh sách cho admin, gộp theo nội dung, kèm bản xem trước của nội dung (null nếu nội dung đã bị xóa). */
export async function list(status) {
  const groups = await repo.listGrouped(status);
  return Promise.all(groups.map(async (g) => {
    const item = await TARGETS[g.target_type].find(g.target_id);
    return {
      targetType: g.target_type,
      targetId: g.target_id,
      reports: g.reports,
      reasons: g.reasons,
      notes: g.notes,
      firstAt: g.first_at,
      lastAt: g.last_at,
      content: item ? { status: item.status, text: item.text, createdAt: item.createdAt } : null,
    };
  }));
}

/**
 * Admin xử lý: hide / restore / delete nội dung, hoặc dismiss (báo cáo sai → hiện lại nếu đang bị tự ẩn).
 * Mọi báo cáo đang mở của nội dung được đóng lại. Ghi log có id admin.
 */
export async function resolve(admin, { targetType, targetId, action }, log, publish = NO_PUBLISH) {
  const target = TARGETS[targetType];
  let changed = null;
  const result = await tx(async (c) => {
    const item = await target.find(targetId, c);
    if (!item && action !== 'dismiss') throw NOT_FOUND();
    if (item) {
      if (action !== 'dismiss' || item.status === 'hidden') changed = item;
      if (action === 'hide') await target.setHidden(targetId, true, c);
      if (action === 'restore' || (action === 'dismiss' && item.status === 'hidden')) await target.setHidden(targetId, false, c);
      if (action === 'delete') await target.remove(targetId, c);
    }
    const closed = await repo.closeOpen(c, { targetType, targetId, status: action === 'dismiss' ? 'dismissed' : 'actioned', adminId: admin.id });
    return { closedReports: closed };
  });
  if (changed) await announce(publish, () => target.event(changed));
  log?.info({ adminId: admin.id, targetType, targetId, action, ...result }, '[reports] admin xử lý nội dung');
  return result;
}
