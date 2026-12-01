// Nạp nội dung (tòa nhà, POI, môn học, góc học) từ JSON vào Postgres. CHỈ đụng bảng nội dung, không bao giờ đụng users.
// Đường dẫn dữ liệu: biến CONTENT_DIR (mặc định ../web/public/data khi chạy trong thư mục server/).
//
//   npm run seed                      chỉ nạp khi CSDL CHƯA có nội dung (an toàn chạy nhiều lần)
//   npm run seed -- --force           GHI ĐÈ toàn bộ nội dung bằng JSON (mất mọi thay đổi admin đã làm trên web!)
//   npm run seed -- --force --yes-production   như trên, trên production (cần cả hai cờ)
//
// Admin sửa nội dung trên web → chạy `npm run export-content` để cập nhật lại JSON (dữ liệu tĩnh dự phòng).
import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { pool, query, tx } from '../infra/db.js';
import { migrate } from '../infra/migrate.js';

const DATA = resolve(config.CONTENT_DIR);
const read = async (p) => JSON.parse(await readFile(join(DATA, p), 'utf8'));

/**
 * Trả { loaded: số tòa nhà } hoặc { skipped: true } nếu CSDL đã có nội dung và không có force.
 * force + production cần allowProduction (CLI: --yes-production).
 */
export async function seed({ force = false, allowProduction = false } = {}) {
  if (force && config.isProd && !allowProduction) {
    throw new Error('Ghi đè nội dung production cần thêm cờ --yes-production');
  }
  const { rows: [{ n }] } = await query('SELECT count(*)::int AS n FROM buildings');
  if (n > 0 && !force) {
    // Nội dung mới thêm sau (môn học, góc học) vẫn được nạp nếu bảng của nó còn trống.
    const extra = await seedExtras({ onlyIfEmpty: true });
    return { skipped: true, ...extra };
  }

  const campus = await read('campus.json');
  const buildings = await Promise.all(campus.buildings.map((id) => read(`buildings/${id}.json`)));
  await tx(async (c) => {
    // Tòa nhà: UPSERT, KHÔNG DELETE – bảng nội dung người dùng tạo (lost_items, study_spots…) trỏ tới buildings.
    // Tòa nhà không còn trong campus.json thì tắt (enabled = false).
    await c.query('DELETE FROM pois');
    await c.query('UPDATE buildings SET enabled = false');
    for (const [i, b] of buildings.entries()) {
      await c.query(
        `INSERT INTO buildings (id, name, description, model, lat, lon, rotation_deg, placeholder, views, interiors, sort_order, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, true)
         ON CONFLICT (id) DO UPDATE SET name = $2, description = $3, model = $4, lat = $5, lon = $6, rotation_deg = $7,
           placeholder = $8, views = $9, interiors = $10, sort_order = $11, enabled = true`,
        [b.id, b.name, b.description ?? null, b.model, b.origin.lat, b.origin.lon, b.rotationDeg ?? 0,
          JSON.stringify(b.placeholder?.size ?? null), JSON.stringify(b.views ?? []),
          JSON.stringify(b.interiors ?? []), i],
      );
      for (const p of b.pois ?? []) {
        await c.query(
          'INSERT INTO pois (id, building_id, title, text, image, x, y, z) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
          [p.id, b.id, p.title, p.text ?? null, p.image ?? null, ...p.position],
        );
      }
    }
  });
  return { loaded: buildings.length, ...(await seedExtras({ onlyIfEmpty: false })) };
}

const readOptional = async (p) => {
  try { return await read(p); } catch (err) { if (err.code === 'ENOENT') return null; throw err; }
};

/**
 * Môn học (courses.json) và góc học (study/<tòa nhà>.json). KHÔNG xóa dòng cũ vì nội dung người dùng trỏ tới:
 * - môn: thêm / cập nhật thông tin, GIỮ số đếm; môn không còn trong file thì tắt (enabled = false).
 * - góc học: thêm / cập nhật; góc không còn trong file thì tắt.
 */
async function seedExtras({ onlyIfEmpty }) {
  const out = {};
  const courses = await readOptional('courses.json');
  const { rows: [{ c }] } = await query('SELECT count(*)::int AS c FROM courses');
  if (courses && !(onlyIfEmpty && c > 0)) {
    await tx(async (cl) => {
      await cl.query('UPDATE courses SET enabled = false');
      for (const [i, x] of courses.entries()) {
        await cl.query(
          `INSERT INTO courses (code, name, name_en, credits, unit, sort_order, enabled) VALUES ($1, $2, $3, $4, $5, $6, true)
           ON CONFLICT (code) DO UPDATE SET name = $2, name_en = $3, credits = $4, unit = $5, sort_order = $6, enabled = true`,
          [x.code, x.name, x.nameEn ?? null, x.credits ?? null, x.unit ?? null, i],
        );
      }
    });
    out.courses = courses.length;
  }
  const { rows: [{ s }] } = await query('SELECT count(*)::int AS s FROM study_spots');
  if (!(onlyIfEmpty && s > 0)) {
    const { rows: blds } = await query('SELECT id FROM buildings');
    let spots = 0;
    await tx(async (cl) => {
      await cl.query('UPDATE study_spots SET enabled = false');
      for (const { id } of blds) {
        const file = await readOptional(`study/${id}.json`);
        for (const [i, p] of (file?.spots ?? []).entries()) {
          await cl.query(
            `INSERT INTO study_spots (id, building_id, interior_id, name, description, view, position, target, default_sound, sort_order, enabled)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, true)
             ON CONFLICT (id) DO UPDATE SET building_id = $2, interior_id = $3, name = $4, description = $5, view = $6,
               position = $7, target = $8, default_sound = $9, sort_order = $10, enabled = true`,
            [p.id, id, p.interiorId ?? null, p.name, p.description ?? null, p.view ?? null,
              p.position ? JSON.stringify(p.position) : null, p.target ? JSON.stringify(p.target) : null, p.defaultSound ?? null, i],
          );
          spots += 1;
        }
      }
    });
    out.studySpots = spots;
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const force = process.argv.includes('--force');
  const allowProduction = process.argv.includes('--yes-production');
  migrate()
    .then(() => seed({ force, allowProduction }))
    .then((r) => console.log(r.skipped
      ? `[seed] CSDL đã có nội dung – bỏ qua. Muốn ghi đè bằng JSON: npm run seed -- --force${r.courses != null || r.studySpots != null ? ` (đã nạp phần còn trống: ${JSON.stringify({ courses: r.courses, studySpots: r.studySpots })})` : ''}`
      : `[seed] đã nạp ${r.loaded} tòa nhà, ${r.courses ?? 0} môn học, ${r.studySpots ?? 0} góc học từ ${DATA}`))
    .catch((err) => { console.error('[seed]', err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
