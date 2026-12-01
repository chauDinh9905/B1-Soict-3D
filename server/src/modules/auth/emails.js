// Nội dung email. Có cả bản text (giảm khả năng bị xếp vào thư rác) và HTML đơn giản.
// Token nằm SAU dấu # → không được gửi lên server khi mở link, nên không lọt vào log của Vercel/host.
import { config } from '../../config.js';
import { layout, hello } from '../../shared/mailLayout.js';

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
