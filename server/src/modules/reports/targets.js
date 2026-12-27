// Các loại nội dung báo cáo được. Mỗi module tự khai báo cách tìm / ẩn / xóa nội dung của mình và sự kiện báo cho
// người đang xem (moderation.js: find, setHidden, remove, event);
// module reports không biết gì về bảng của module khác.
// Thêm loại mới: viết moderation.js trong module đó + thêm vào đây + thêm giá trị vào CHECK của reports.target_type.
import { luckWishTarget, luckGiftTarget } from '../luck/moderation.js';
import { lostItemTarget } from '../lostfound/moderation.js';

export const TARGETS = Object.freeze({
  lost_item: lostItemTarget,
  luck_wish: luckWishTarget,
  luck_gift: luckGiftTarget,
});
export const TARGET_TYPES = Object.keys(TARGETS);
