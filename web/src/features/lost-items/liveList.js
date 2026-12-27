/**
 * Ghép tin đồ thất lạc nhận qua websocket vào danh sách lấy bằng GET /lost-items – thuần toán để test bằng node.
 *
 * GET có cache (trình duyệt và CDN, tối đa 30 + 60 giây): tải lại ngay sau khi nhận sự kiện có thể trả bản CŨ, làm tin mới
 * biến mất hoặc tin đã gỡ hiện lại. Vì vậy giữ mỗi thay đổi vừa nhận trong HOLD_MS và cho nó thắng bản tải về.
 */
export const HOLD_MS = 180_000;

export class LiveList {
  constructor() { this.changes = new Map(); }          // id -> { item | null (đã gỡ), until }

  /** Nhận một sự kiện kênh lost:<tòa nhà>: { type: 'item', item } hoặc { type: 'gone', id }. */
  receive(event, now = Date.now()) {
    if (event?.type === 'item' && event.item?.id) this.changes.set(event.item.id, { item: event.item, until: now + HOLD_MS });
    else if (event?.type === 'gone' && event.id) this.changes.set(event.id, { item: null, until: now + HOLD_MS });
  }

  /** Danh sách để hiện: bản tải về + các thay đổi còn giữ, bỏ tin hết hạn, mới nhất trước (như backend). */
  merge(items, now = Date.now()) {
    for (const [id, change] of this.changes) if (change.until <= now) this.changes.delete(id);
    const live = [...this.changes.values()].map((c) => c.item).filter(Boolean);
    return [...live, ...items.filter((i) => !this.changes.has(i.id))]
      .filter((i) => Date.parse(i.expiresAt) > now)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
}
