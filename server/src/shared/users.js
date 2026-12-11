import { displayName } from './schemas.js';

/** Che tên cũ vi phạm trên nội dung công khai, không sửa dữ liệu gốc của tài khoản. */
export function publicName(name) {
  const result = displayName.safeParse(name);
  return result.success ? result.data : null;
}

/** Dữ liệu user gửi cho trình duyệt – KHÔNG BAO GIỜ có password_hash. Dùng chung cho modules auth và users. */
export function toPublicUser(u) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    role: u.role,
    emailVerified: Boolean(u.email_verified_at),
  };
}
