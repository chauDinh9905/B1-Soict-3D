/**
 * Icon nét dùng chung (docs/UI.md mục 5.3, 8): SVG 24×24, nét 1.7, đầu nét tròn, màu theo `currentColor`.
 * Không emoji, không icon font, không thư viện icon. Thêm icon: thêm một dòng vào ICONS (chỉ phần bên trong <svg>).
 *
 *   import { icon } from '../../ui/icons.js';
 *   btn.innerHTML = `<span class="ui-nav__ring">${icon('study')}</span>Cùng học`;
 */
export const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v12h5v-6h3v6h5V9"/>',
  walk: '<path d="M8 3c-1.7 0-3 2-3 4.5S6 12 6 12h4s1-2.3 1-4.5S9.7 3 8 3z"/><path d="M6 15h4v.7a2 2 0 0 1-4 0z"/>'
    + '<path d="M16 7c1.7 0 3 2 3 4.5S18 16 18 16h-4s-1-2.3-1-4.5S14.3 7 16 7z"/><path d="M14 19h4v.2a2 2 0 0 1-4 0z"/>',
  auditorium: '<rect x="3" y="4" width="18" height="11" rx="1.5"/><path d="M12 15v3"/><path d="M8 21l4-3 4 3"/>'
    + '<path d="M7 8.5h6M7 11.5h9"/>',
  study: '<path d="M12 7C10 5.5 7 5 4 5.5V19c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5.5c-3-.5-6 0-8 1.5z"/><path d="M12 7v13.5"/>',
  luck: '<path d="M12 3.5l2.4 5.3 5.6.7-4.2 3.8 1.2 5.6L12 16l-5 2.9 1.2-5.6L4 9.5l5.6-.7z"/>',
  lost: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>'
    + '<path d="M8.6 8.8a2 2 0 1 1 2.8 1.8c-.6.3-.9.7-.9 1.3"/><path d="M10.5 13.9v.1"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  run: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.4-6 8-6s6.5 2 8 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
  moon: '<path d="M20.5 14.1A8.5 8.5 0 0 1 9.9 3.5 8.5 8.5 0 1 0 20.5 14.1z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  orbit: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M20.5 3.5V8H16"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5"/><path d="M9.5 2.5h5"/>',
  arrowRight: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  chevron: '<path d="m6 15 6-6 6 6"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/>'
    + '<rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  message: '<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-7l-5 3v-3H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="M7 9h10M7 13h6"/>',
  shield: '<path d="m12 3 8 3v6c0 4.5-8 9-8 9s-8-4.5-8-9V6z"/><path d="M12 8v5M12 16v.1"/>',
  chart: '<path d="M4 3v17h17M8 16v-5M13 16V6M18 16V9"/>',
};

/**
 * Chuỗi SVG của icon `name`. Có `label` thì icon tự đọc được bằng trình đọc màn hình (role="img");
 * không có thì ẩn (aria-hidden), dùng khi đã có chữ đi kèm hoặc nút có aria-label.
 */
export function icon(name, { size = 24, label } = {}) {
  const body = ICONS[name];
  if (!body) throw new Error(`Không có icon "${name}" trong ui/icons.js`);
  const a11y = label ? `role="img" aria-label="${label.replace(/"/g, '&quot;')}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="ui-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"`
    + ` stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}
