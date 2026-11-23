// Token trong email (xác thực email, đặt lại mật khẩu): 32 byte ngẫu nhiên.
// CSDL chỉ lưu sha256 của token – lộ CSDL cũng không dùng được link trong email.
import { randomBytes, createHash } from 'node:crypto';

export const newToken = () => randomBytes(32).toString('base64url');           // 43 ký tự, dùng được trong URL
export const hashToken = (token) => createHash('sha256').update(String(token)).digest('hex');
