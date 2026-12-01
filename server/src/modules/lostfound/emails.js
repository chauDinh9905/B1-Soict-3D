// Email chuyển tiếp lời nhắn đồ thất lạc. Lời nhắn là chữ người dùng gõ: layout() escape khi đưa vào HTML.
import { config } from '../../config.js';
import { layout, hello } from '../../shared/mailLayout.js';

export function contactMessage({ owner, sender, item, message, shareEmail }) {
  const who = sender.display_name || 'Một người dùng B1Web';
  return {
    to: owner.email,
    ...(shareEmail && { replyTo: sender.email }),
    subject: `Có người nhắn về tin "${item.title}" trên B1Web`,
    ...layout({
      greeting: hello(owner),
      lines: [
        `${who} vừa nhắn về tin ${item.kind === 'lost' ? 'đánh rơi' : 'nhặt được'} "${item.title}" của bạn:`,
        message,
        shareEmail
          ? 'Người này đồng ý chia sẻ email: bấm Trả lời email này để liên hệ trực tiếp.'
          : 'Người này không chia sẻ email. Nếu đồ đã được trả, hãy đánh dấu tin là "Đã tìm được / Đã trả".',
        'Đừng gửi tiền hay mã OTP cho bất kỳ ai. Hẹn gặp ở nơi đông người trong trường để nhận / trả đồ.',
      ],
      link: `${config.APP_URL}/#lost=${item.id}`,
      linkText: 'Xem tin trên B1Web',
      footer: 'Bạn nhận email này vì đã đăng tin đồ thất lạc trên B1Web. Tin tự hết hạn sau 14 ngày.',
    }),
  };
}
