/**
 * Mã khách ẩn danh cho Study with me (docs/API.md – /study: khách bắt buộc gửi visitorId).
 * Giữ trong sessionStorage: mỗi tab một mã, đóng tab là mất; không dùng cho việc nhận diện người dùng.
 * Khớp /^[A-Za-z0-9_-]{16,64}$/ của backend (UUID có gạch ngang là hợp lệ).
 */
const KEY = 'b1.visitorId';
let cached = null;

function randomId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();   // chỉ có ở https / localhost
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function clientId() {
  if (cached) return cached;
  try { cached = sessionStorage.getItem(KEY); } catch { /* chế độ riêng tư chặn storage: dùng mã trong bộ nhớ */ }
  if (!cached) {
    cached = randomId();
    try { sessionStorage.setItem(KEY, cached); } catch { /* như trên */ }
  }
  return cached;
}
