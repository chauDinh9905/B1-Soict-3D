import { z } from 'zod';
import { ugcText } from '../../shared/text.js';
import { TARGET_TYPES } from './targets.js';

export const REASONS = ['spam', 'xuc_pham', 'thong_tin_ca_nhan', 'lua_dao', 'khac'];

const target = {
  targetType: z.enum(TARGET_TYPES, { message: 'Loại nội dung không hợp lệ' }),
  targetId: z.uuid({ message: 'targetId không hợp lệ' }),
};

export const reportBody = z.object({
  ...target,
  reason: z.enum(REASONS, { message: 'Lý do không hợp lệ' }),
  note: ugcText({ max: 300, optional: true, label: 'Ghi chú' }),
});

export const resolveBody = z.object({
  ...target,
  action: z.enum(['hide', 'restore', 'delete', 'dismiss'], { message: 'action phải là hide, restore, delete hoặc dismiss' }),
});

export const listQuery = z.object({ status: z.enum(['open', 'dismissed', 'actioned']).default('open') });
