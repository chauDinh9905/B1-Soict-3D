// TẦNG NGHIỆP VỤ: hồ sơ, đổi mật khẩu, xóa tài khoản.
import { AppError } from '../../shared/errors.js';
import { hashPassword, verifyPassword } from '../../shared/password.js';
import { tx } from '../../infra/db.js';
import { enqueue } from '../../infra/outbox.js';
import * as repo from './repository.js';

const WRONG_PASSWORD = () => new AppError(401, 'INVALID_CREDENTIALS', 'Mật khẩu hiện tại không đúng');

export async function updateProfile(user, { displayName }) {
  return repo.updateDisplayName(user.id, displayName);
}

/** Đổi mật khẩu khi đang đăng nhập. Gọi xong, route đăng xuất các thiết bị khác. */
export async function changePassword(user, { currentPassword, newPassword }) {
  if (!(await verifyPassword(currentPassword, user.password_hash)).ok) throw WRONG_PASSWORD();
  if (newPassword.trim().toLowerCase() === user.email.toLowerCase()) {
    throw new AppError(400, 'VALIDATION', 'Mật khẩu không được trùng email');
  }
  if (newPassword === currentPassword) throw new AppError(400, 'VALIDATION', 'Mật khẩu mới phải khác mật khẩu hiện tại');
  const hash = await hashPassword(newPassword);
  await tx(async (c) => {
    await repo.setPassword(user.id, hash, c);
    await enqueue(c, 'email.password_changed', {userId: user.id, at: new Date().toISOString(), how: 'change'});
  });
}

export async function deleteAccount(user, { password }) {
  if (!(await verifyPassword(password, user.password_hash)).ok) throw WRONG_PASSWORD();
  await tx((c) => repo.deleteUser(user, c));
}
