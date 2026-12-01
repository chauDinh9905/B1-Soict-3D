import { z } from 'zod';

const slug = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'id không hợp lệ');
// id ngẫu nhiên trình duyệt tự sinh cho khách (crypto.randomUUID() hoặc 16+ ký tự base64url), giữ trong sessionStorage.
const visitorId = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/, 'visitorId không hợp lệ');

export const buildingQuery = z.object({ building: slug });

export const startBody = z.object({
  spotId: slug,
  plannedMinutes: z.number().int().min(5, 'Tối thiểu 5 phút').max(90, 'Tối đa 90 phút'),
  visitorId: visitorId.optional(),
});

export const stopBody = z.object({
  buildingId: slug,
  sessionId: z.uuid().optional(),
  visitorId: visitorId.optional(),
});
