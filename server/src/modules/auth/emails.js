// Nội dung email. Có cả bản text (giảm khả năng bị xếp vào thư rác) và HTML đơn giản.
// Token nằm SAU dấu # → không được gửi lên server khi mở link, nên không lọt vào log của Vercel/host.
import { config } from '../../config.js';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function layout({ greeting, lines, link, linkText, footer }) {
  const text = [greeting, '', ...lines, '', link, '', footer, '', '— B1Web, tham quan 3D ĐH Bách khoa Hà Nội'].join('\n');
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;line-height:1.5;color:#222">
<p>${escapeHtml(greeting)}</p>${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('')}
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#a50e1a;color:#fff;text-decoration:none;border-radius:4px">${escapeHtml(linkText)}</a></p>
<p style="font-size:13px;color:#555">Nếu nút không bấm được, chép link này vào trình duyệt:<br>${escapeHtml(link)}</p>
<p style="font-size:13px;color:#555">${escapeHtml(footer)}</p>
<p style="font-size:13px;color:#555">— B1Web, tham quan 3D ĐH Bách khoa Hà Nội</p></body></html>`;
  return { text, html };
}

const hello = (user) => `Chào ${user.display_name || user.email},`;

export function verifyEmail(user, token) {
  const link = `${config.APP_URL}/#verify=${token}`;
  return {
    to: user.email,
    subject: 'Xác thực email tài khoản B1Web',
    ...layout({
      greeting: hello(user),
      lines: ['Bấm vào link dưới đây để xác thực địa chỉ email của bạn. Link có hiệu lực trong 24 giờ.'],
      link,
      linkText: 'Xác thực email',
      footer: 'Nếu bạn không tạo tài khoản B1Web, hãy bỏ qua email này.',
    }),
  };
}

export function resetPassword(user, token) {
  const link = `${config.APP_URL}/#reset=${token}`;
  return {
    to: user.email,
    subject: 'Đặt lại mật khẩu B1Web',
    ...layout({
      greeting: hello(user),
      lines: [
        'Có người (hy vọng là bạn) vừa yêu cầu đặt lại mật khẩu cho tài khoản này.',
        'Link dưới đây có hiệu lực trong 30 phút và chỉ dùng được một lần. Đặt lại xong, mọi thiết bị sẽ bị đăng xuất.',
      ],
      link,
      linkText: 'Đặt mật khẩu mới',
      footer: 'Nếu không phải bạn yêu cầu, hãy bỏ qua email này – mật khẩu của bạn không thay đổi.',
    }),
  };
}
