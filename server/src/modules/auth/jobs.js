// Việc chạy NỀN của module auth, do worker outbox gọi (xem infra/outbox.js).
// Mỗi handler nhận (payload, client) – client đang ở trong transaction của worker.
//
// Token được tạo NGAY LÚC GỬI, không nằm trong outbox.payload → CSDL không bao giờ chứa token gốc.
import { newToken, hashToken } from '../../shared/tokens.js';
import * as repo from './repository.js';
import * as emails from './emails.js';

export const VERIFY_TTL_MINUTES = 24 * 60;
export const RESET_TTL_MINUTES = 30;

/** @param {{ sendMail: (msg) => Promise<void> }} deps – truyền vào để test thay được bằng hộp thư giả. */
export function authJobs({ sendMail }) {
  return {
    /** payload { userId }: gửi link xác thực email (bỏ qua nếu đã xác thực hoặc tài khoản đã bị xóa). */
    async 'email.verify'({ userId }, client) {
      const user = await repo.findById(userId, client);
      if (!user || user.email_verified_at) return;
      const token = newToken();
      await repo.revokeTokens(user.id, 'verify_email', client);
      await repo.insertToken({ userId: user.id, purpose: 'verify_email', tokenHash: hashToken(token), ttlMinutes: VERIFY_TTL_MINUTES }, client);
      await sendMail(emails.verifyEmail(user, token));
    },

    /** payload { email }: gửi link đặt lại mật khẩu NẾU email có tài khoản. API luôn trả 202 như nhau. */
    async 'email.reset_request'({ email }, client) {
      const user = await repo.findByEmail(email, client);
      if (!user || !user.password_hash) return;
      const token = newToken();
      await repo.revokeTokens(user.id, 'reset_password', client);
      await repo.insertToken({ userId: user.id, purpose: 'reset_password', tokenHash: hashToken(token), ttlMinutes: RESET_TTL_MINUTES }, client);
      await sendMail(emails.resetPassword(user, token));
    },

    /** payload { userId, at, how }: không tạo token; bỏ qua tài khoản đã bị xóa. */
    async 'email.password_changed'({ userId, at, how }, client) {
      const user = await repo.findById(userId, client);
      if (!user) return;
      await sendMail(emails.passwordChanged(user, {at, how}));
    },
  };
}
