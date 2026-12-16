/** Giữ người đứng yên nếu sàn tầng cao chưa có collider hoặc thấp bất thường. */
export function safeFloor(candidate, previous) {
  if (candidate === null) return previous > 0.5 ? { floor: previous, blocked: true } : { floor: 0, blocked: false };
  if (previous > 0.5 && candidate < previous - 0.75) return { floor: previous, blocked: true };
  return { floor: candidate, blocked: false };
}
