import { z } from 'zod';
import { ugcText } from '../../shared/text.js';
import { isActiveWishPreset, isActiveGiftPreset } from './presets.js';

export const courseCode = z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}\d{3,5}[A-Z]?$/, 'Mã học phần không hợp lệ');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Ngày không hợp lệ');

/** Chọn câu mẫu HOẶC tự viết – đúng một trong hai. */
const presetOrMessage = (isActive, label) => (o, ctx) => {
  const hasPreset = o.presetId != null;
  const hasMessage = o.message != null;
  if (hasPreset === hasMessage) ctx.addIssue({ code: 'custom', path: ['message'], message: `Chọn một câu mẫu hoặc tự viết ${label}` });
  else if (hasPreset && !isActive(o.presetId)) ctx.addIssue({ code: 'custom', path: ['presetId'], message: 'Câu mẫu không hợp lệ' });
};

export const wishBody = z.object({
  courseCode,
  examDate: isoDate.nullish().transform((v) => v ?? null),
  presetId: z.number().int().positive().nullish().transform((v) => v ?? null),
  message: ugcText({ min: 2, max: 140, optional: true, label: 'Lời xin vía' }),
  showName: z.boolean().default(true),
}).superRefine(presetOrMessage(isActiveWishPreset, 'lời xin vía'));

export const giftBody = z.object({
  courseCode,
  wishId: z.uuid({ message: 'wishId không hợp lệ' }).nullish().transform((v) => v ?? null),
  presetId: z.number().int().positive().nullish().transform((v) => v ?? null),
  message: ugcText({ min: 2, max: 140, optional: true, label: 'Lời chúc' }),
  showName: z.boolean().default(true),
}).superRefine(presetOrMessage(isActiveGiftPreset, 'lời chúc'));

export const coursesQuery = z.object({
  q: z.string().trim().max(60).optional().transform((v) => v || null),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const wishId = z.uuid({ message: 'id không hợp lệ' });
