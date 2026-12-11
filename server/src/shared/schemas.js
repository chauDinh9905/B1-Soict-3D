import { z } from 'zod';
import { ugcText, CONTENT_REJECTED } from './text.js';

// Email: cắt khoảng trắng, chữ thường. KHÔNG bỏ dấu chấm hay +tag của Gmail.
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email({ message: 'Email không hợp lệ' }));

// Độ dài quan trọng hơn độ phức tạp: không ép chữ hoa / ký tự đặc biệt.
export const password = z
  .string()
  .min(10, 'Mật khẩu cần ít nhất 10 ký tự')
  .max(64, 'Mật khẩu tối đa 64 ký tự');

export const displayName = ugcText({ min: 1, max: 60, label: 'Tên hiển thị', policyCode: CONTENT_REJECTED });

export const optionalText = (max) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
