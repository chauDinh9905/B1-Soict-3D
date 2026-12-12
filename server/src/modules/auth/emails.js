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

/** Cảnh báo sau khi thay đổi mật khẩu: dùng giờ sự kiện, không có token hay IP. */
export function passwordChanged(user, {at, how}) {
  const time = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(new Date(at));
  const method = how === 'reset' ? 'đặt lại qua Quên mật khẩu' : 'đổi trong tài khoản';
  return {
    to: user.email,
    subject: 'Mật khẩu B1Web đã được thay đổi',
    ...layout({
      greeting: hello(user),
      lines: [`Mật khẩu của bạn đã được ${method}.`, `Thời điểm: ${time} (giờ Việt Nam, UTC+7).`],
      link: config.APP_URL,
      linkText: 'Mở B1Web',
      footer: 'Nếu không phải bạn, hãy dùng Quên mật khẩu ngay.',
    }),
  };
}
