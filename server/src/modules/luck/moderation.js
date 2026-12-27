// Khai báo cho module reports: tìm / ẩn / xóa lượt xin vía và lời chúc (xem reports/targets.js).
import { query } from '../../infra/db.js';
import { wishPresetText, giftPresetText } from './presets.js';
import * as repo from './repository.js';
import { wishEvent, giftEvent } from './service.js';

const pool = { query };

export const luckWishTarget = {
  async find(id, c = pool) {
    const w = await repo.findWish(id, c);
    return w && { id: w.id, ownerId: w.user_id, status: w.status, text: w.message ?? wishPresetText(w.preset_id), createdAt: w.created_at, courseCode: w.course_code };
  },
  setHidden: (id, hidden, c) => repo.setWishStatus(c, id, hidden ? 'hidden' : 'open'),
  async remove(id, c) {
    const w = await repo.findWish(id, c, { lock: true });
    if (w) await repo.deleteWish(c, w);
  },
  event: (item) => wishEvent(item.id, item.courseCode),
};

export const luckGiftTarget = {
  async find(id, c = pool) {
    const g = await repo.findGift(id, c);
    return g && { id: g.id, ownerId: g.giver_id, status: g.status, text: g.message ?? giftPresetText(g.preset_id), createdAt: g.created_at, courseCode: g.course_code, wishId: g.wish_id };
  },
  setHidden: (id, hidden, c) => repo.setGiftStatus(c, id, hidden ? 'hidden' : 'open'),
  /** Admin xóa lời chúc rác: trừ luôn số vía nó đã cộng (chống bơm số). Ẩn thì giữ số. */
  async remove(id, c) {
    const g = await repo.findGift(id, c);
    if (!g) return;
    await repo.deleteGift(c, id);
    await repo.addCourseCounts(c, g.course_code, { luck: -1 });
    if (g.wish_id) await repo.addWishLuck(c, g.wish_id, -1);
  },
  event: (item) => giftEvent(item.id, item.courseCode, item.wishId),
};
