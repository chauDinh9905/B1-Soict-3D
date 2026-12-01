// Khung email dùng chung: có cả bản text (giảm khả năng bị xếp vào thư rác) và HTML đơn giản.
// Mọi chữ đưa vào HTML đều được escape – kể cả chữ do người dùng gõ (lời nhắn đồ thất lạc).
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const SIGNATURE = '— B1Web, tham quan 3D ĐH Bách khoa Hà Nội';

export function layout({ greeting, lines, link, linkText, footer }) {
  const text = [greeting, '', ...lines, '', link, '', footer, '', SIGNATURE].join('\n');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#222">
<p>${escapeHtml(greeting)}</p>${lines.map((l) => `<p style="white-space:pre-line">${escapeHtml(l)}</p>`).join('')}
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#a50e1a;color:#fff;text-decoration:none;border-radius:4px">${escapeHtml(linkText)}</a></p>
<p style="font-size:13px;color:#555">Nếu nút không bấm được, chép link này vào trình duyệt:<br>${escapeHtml(link)}</p>
<p style="font-size:13px;color:#555">${escapeHtml(footer)}</p>
<p style="font-size:13px;color:#555">${escapeHtml(SIGNATURE)}</p></body></html>`;
  return { text, html };
}

export const hello = (user) => `Chào ${user.display_name || user.email},`;
