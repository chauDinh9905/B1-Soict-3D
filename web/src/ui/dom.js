/**
 * Dựng DOM bằng JS. Chuỗi con luôn thành text node, không bao giờ là HTML: an toàn với chữ người dùng nhập
 * (docs/UI.md mục 8.6, docs/API.md: hiển thị bằng textContent, không innerHTML).
 *   h('button', { class: 'x', onClick: fn, disabled: true }, 'Gửi')
 * Thuộc tính: `class`, `onXxx` (sự kiện), thuộc tính DOM có sẵn (value, checked, type, min…), còn lại là attribute.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c != null && c !== false));
  return el;
}
