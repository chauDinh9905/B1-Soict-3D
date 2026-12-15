import { z } from 'zod';
import { password, displayName } from '../../shared/schemas.js';

export const updateMeBody = z.object({ displayName: displayName.nullable() });
// currentPassword và password khi xóa vẫn nhận mật khẩu cũ dài tới 128; mật khẩu mới theo schema chung (64).
export const changePasswordBody = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const deleteMeBody = z.object({ password: z.string().min(1).max(128) });
