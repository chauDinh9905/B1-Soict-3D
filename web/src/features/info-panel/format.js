// Hàm thuần cho bảng thông tin – tách riêng để test bằng node:test (không cần DOM).

/**
 * Đường dẫn ảnh POI an toàn để gán vào <img src>. Chỉ nhận đúng hai dạng như API cho phép:
 * `images/...` (file trong web/public) hoặc `https://...`. Dạng khác (javascript:, data:, ../) trả null.
 */
export function poiImageSrc(image) {
  if (typeof image !== 'string') return null;
  const s = image.trim();
  if (/^images\/[^\s]+$/.test(s) && !s.includes('..')) return s;
  if (/^https:\/\/[^\s]+$/i.test(s)) return s;
  return null;
}

/** Chia nội dung POI thành các đoạn theo dòng trống / xuống dòng, bỏ đoạn rỗng. */
export function poiParagraphs(text) {
  if (typeof text !== 'string') return [];
  return text.split(/\r?\n+/).map((p) => p.trim()).filter(Boolean);
}
