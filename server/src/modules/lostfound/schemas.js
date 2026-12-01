import { z } from 'zod';
import { ugcText } from '../../shared/text.js';

export const CATEGORIES = Object.freeze({
  the_sv: 'Thẻ sinh viên / giấy tờ',
  vi: 'Ví',
  chia_khoa: 'Chìa khóa',
  dien_tu: 'Đồ điện tử',
  sach_vo: 'Sách vở',
  quan_ao: 'Quần áo, mũ',
  binh_nuoc: 'Bình nước, cốc',
  khac: 'Khác',
});
const category = z.enum(Object.keys(CATEGORIES), { message: 'Danh mục không hợp lệ' });
const slug = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'id không hợp lệ');
const coord = z.number({ message: 'Tọa độ phải là số' }).finite();
const position = z.tuple([coord, coord, coord], { message: 'position phải là [x, y, z]' });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD')
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'Ngày không hợp lệ');

const title = ugcText({ min: 3, max: 80, label: 'Tiêu đề' });
const description = ugcText({ max: 500, allowNewline: true, optional: true, label: 'Mô tả' });

export const createBody = z.object({
  buildingId: slug,
  interiorId: slug.nullish().transform((v) => v ?? null),
  kind: z.enum(['lost', 'found'], { message: 'kind phải là lost hoặc found' }),
  category,
  title,
  description,
  position,
  happenedOn: isoDate,
  showName: z.boolean().default(true),
});

/** PATCH: chỉ gửi trường muốn đổi. resolve: true = đã tìm được / đã trả; extend: true = gia hạn thêm 14 ngày (một lần). */
export const updateBody = z.object({
  category: category.optional(),
  title: title.optional(),
  description: z.union([description, z.null()]).optional(),
  interiorId: slug.nullable().optional(),
  position: position.optional(),
  showName: z.boolean().optional(),
  resolve: z.literal(true).optional(),
  extend: z.literal(true).optional(),
}).refine((o) => Object.keys(o).length > 0, 'Không có gì để sửa');

export const contactBody = z.object({
  message: ugcText({ min: 10, max: 300, allowNewline: true, label: 'Lời nhắn' }),
  shareEmail: z.boolean().default(false),
});

export const listQuery = z.object({
  building: slug,
  kind: z.enum(['lost', 'found']).optional(),
  category: category.optional(),
});

export const itemId = z.uuid({ message: 'id không hợp lệ' });
