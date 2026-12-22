export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
/** Làm mượt không phụ thuộc FPS: dùng trong update(dt) để camera bay êm. */
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** Khung `box` (tính từ điểm neo) đặt ở (x, y) có chạm khung nào trong rects không. */
export const covers = (box, x, y, rects) => rects.some((r) => x + box.left < r.right && x + box.right > r.left
  && y + box.top < r.bottom && y + box.bottom > r.top);
