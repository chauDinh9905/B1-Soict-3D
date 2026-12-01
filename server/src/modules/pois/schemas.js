import { z } from 'zod';

// id dạng "b1-sanh": chữ thường, số, gạch ngang – dùng được trong URL, không phân biệt hoa/thường trên Windows.
export const slug = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,63}$/, 'Chỉ gồm chữ thường, số, gạch ngang (2–64 ký tự)');
const coord = z.number({ message: 'Tọa độ phải là số' }).finite().min(-5000).max(5000);
const nullableText = (max) => z.string().trim().max(max).nullish().transform((v) => v || null);

const fields = {
  buildingId: slug,
  title: z.string().trim().min(1, 'Thiếu tiêu đề').max(120, 'Tiêu đề tối đa 120 ký tự'),
  text: nullableText(5000),
  // Ảnh: đường dẫn tương đối trong web/public (images/pois/...) hoặc URL https
  image: z.string().trim().max(300)
    .regex(/^(images\/[\w./-]+|https:\/\/\S+)$/, 'Ảnh phải là images/... hoặc https://...')
    .refine((v) => !v.includes('..'), 'Đường dẫn ảnh không được chứa ..')
    .nullish().transform((v) => v || null),
  position: z.tuple([coord, coord, coord], { message: 'position phải là [x, y, z]' }),
};

export const poiCreate = z.object({ id: slug, ...fields });
export const poiUpdate = z.object(fields);      // PUT: thay toàn bộ, trừ id
