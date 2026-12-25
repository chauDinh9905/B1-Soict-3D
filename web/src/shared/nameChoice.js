/** "Hiện tên tôi" khi đi dạo: nhớ trên máy này. Mặc định hiện; chỉ tài khoản đã xác thực email mới có tên để hiện (docs/API.md). */
const KEY = 'b1-show-name';
let shown = null;

export function showsName() {
  if (shown === null) {
    try { shown = localStorage.getItem(KEY) !== '0'; } catch { shown = true; }   // trình duyệt chặn bộ nhớ
  }
  return shown;
}

export function setShowsName(on) {
  shown = on;
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* như trên: chỉ nhớ tới khi đóng trang */ }
}
