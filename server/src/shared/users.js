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
