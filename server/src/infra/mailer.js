// Gửi email. Ba cách gửi, chọn bằng MAIL_TRANSPORT:
//   log  – không gửi, chỉ ghi ra log (dev không cần Mailpit; production chỉ ghi tiêu đề, không ghi nội dung có token)
//   smtp – nodemailer qua SMTP_URL (dev: Mailpit smtp://localhost:1025, xem thư tại http://localhost:8025)
//   http – API HTTP kiểu Resend: POST MAIL_API_URL, JSON { from, to, subject, text, html }, Authorization: Bearer.
//          Nhà cung cấp khác định dạng khác → sửa sendHttp() theo tài liệu của họ.
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { logger } from './logger.js';

let smtp = null;

async function sendHttp(msg) {
  const res = await fetch(config.MAIL_API_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.MAIL_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.MAIL_FROM, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Gửi email lỗi: HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
}

/** Gửi một email { to, subject, text, html }. Ném lỗi nếu thất bại – worker outbox sẽ thử lại. */
export async function sendMail(msg) {
  switch (config.MAIL_TRANSPORT) {
    case 'smtp':
      smtp ??= nodemailer.createTransport({
        url: config.SMTP_URL, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
      });
      await smtp.sendMail({ from: config.MAIL_FROM, ...msg });
      return;
    case 'http':
      await sendHttp(msg);
      return;
    default:
      if (config.isProd) logger.warn({ to: msg.to, subject: msg.subject }, '[mail] MAIL_TRANSPORT=log – email KHÔNG được gửi');
      else logger.info({ mail: { to: msg.to, subject: msg.subject, text: msg.text } }, '[mail] (log) email');
  }
}
