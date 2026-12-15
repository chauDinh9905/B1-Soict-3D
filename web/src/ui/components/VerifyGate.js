import { h } from '../dom.js';

/** Lời nhắc chung khi tài khoản chưa xác thực email. */
export function verifyGate({ what, api, auth, button }) {
  const note = h('p', { role: 'status' }, `Cần xác thực email trước khi ${what}. Mở link trong email chúng tôi đã gửi cho bạn.`);
  const resend = button('Gửi lại email xác thực', async () => {
    resend.disabled = true;
    const result = await api.resendVerification();
    note.textContent = result.ok
      ? result.status === 204 ? 'Email đã được xác thực.' : 'Đã gửi lại email xác thực. Hãy kiểm tra cả mục Spam.'
      : result.offline ? 'Không kết nối được máy chủ. Hãy thử lại sau.'
        : result.status === 429 ? 'Bạn đã gửi lại nhiều lần, đợi một lúc rồi thử lại.'
          : result.data?.error || 'Không gửi được email.';
    if (result.status === 204) await auth.refresh({ force: true });
    resend.disabled = false;
  });
  return [note, resend];
}
