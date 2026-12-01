// Hàm thuần cho việc gửi email (không I/O, không đọc cấu hình) – test được không cần biến môi trường.

export const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Tách "Tên <dia@chi>" thành { name, email }. */
export function parseAddress(value) {
  const m = String(value).match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || undefined, email: m[2].trim() } : { email: String(value).trim() };
}

/** Request gửi Brevo – tách riêng để test được mà không cần mạng. */
export function brevoRequest(msg, { from, apiKey, url = BREVO_URL }) {
  return {
    url,
    init: {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: parseAddress(from),
        to: [{ email: msg.to }],
        subject: msg.subject,
        textContent: msg.text,
        htmlContent: msg.html,
        ...(msg.replyTo && { replyTo: parseAddress(msg.replyTo) }),
      }),
    },
  };
}
