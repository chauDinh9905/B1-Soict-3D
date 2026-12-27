// Khai báo cho module reports: tìm / ẩn / xóa tin đồ thất lạc (xem reports/targets.js).
import { query } from '../../infra/db.js';
import * as repo from './repository.js';
import { itemEvent } from './service.js';

const pool = { query };

export const lostItemTarget = {
  async find(id, c = pool) {
    const i = await repo.find(id, c);
    return i && { id: i.id, ownerId: i.user_id, status: i.status, text: [i.title, i.description].filter(Boolean).join(' – '), createdAt: i.created_at, buildingId: i.building_id };
  },
  /** Bỏ ẩn: trả về 'open' (tin đã đóng trước khi bị báo cáo cũng mở lại – hiếm, chủ tin đóng lại được). */
  setHidden: (id, hidden, c) => repo.setStatus(c, id, hidden ? 'hidden' : 'open'),
  remove: (id, c) => repo.remove(c, id),
  event: (item) => itemEvent(item.id, item.buildingId),
};
