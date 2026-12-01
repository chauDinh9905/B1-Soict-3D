// Câu mẫu cho Xin vía / Cho vía. Ưu tiên câu mẫu vì càng ít chữ tự do thì càng ít phải kiểm duyệt.
// THÊM câu mới: thêm vào CUỐI danh sách với id mới. KHÔNG đổi nghĩa hay xóa id cũ (dữ liệu cũ đang trỏ tới id).
// Muốn bỏ một câu: đặt retired: true (không hiện cho người dùng chọn nữa, dữ liệu cũ vẫn đọc được).
export const WISH_PRESETS = Object.freeze([
  { id: 1, text: 'Xin vía qua môn!' },
  { id: 2, text: 'Cầu đề dễ, chấm lỏng' },
  { id: 3, text: 'Xin vía A, không cần A+' },
  { id: 4, text: 'Mong trúng tủ' },
  { id: 5, text: 'Học lại lần hai rồi, xin vía với' },
]);

export const GIFT_PRESETS = Object.freeze([
  { id: 1, text: 'Qua môn nhé!' },
  { id: 2, text: 'Đề trúng tủ!' },
  { id: 3, text: 'A đang chờ bạn' },
  { id: 4, text: 'Bình tĩnh, tự tin, chiến thắng' },
  { id: 5, text: 'Gửi bạn một chút may mắn' },
]);

const byId = (list) => new Map(list.map((p) => [p.id, p]));
const WISH = byId(WISH_PRESETS);
const GIFT = byId(GIFT_PRESETS);

/** Câu mẫu còn được chọn (bỏ câu đã retired). */
export const activePresets = () => ({
  wish: WISH_PRESETS.filter((p) => !p.retired).map(({ id, text }) => ({ id, text })),
  gift: GIFT_PRESETS.filter((p) => !p.retired).map(({ id, text }) => ({ id, text })),
});
export const isActiveWishPreset = (id) => WISH.has(id) && !WISH.get(id).retired;
export const isActiveGiftPreset = (id) => GIFT.has(id) && !GIFT.get(id).retired;
export const wishPresetText = (id) => WISH.get(id)?.text ?? null;
export const giftPresetText = (id) => GIFT.get(id)?.text ?? null;
