// Nạp nội dung (tòa nhà, POI) từ JSON vào Postgres. CHỈ đụng bảng nội dung, không bao giờ đụng users.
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
  if (n > 0 && !force) return { skipped: true };

  const campus = await read('campus.json');
  const buildings = await Promise.all(campus.buildings.map((id) => read(`buildings/${id}.json`)));
  await tx(async (c) => {
    await c.query('DELETE FROM pois');
    await c.query('DELETE FROM buildings');
    for (const [i, b] of buildings.entries()) {
      await c.query(
        `INSERT INTO buildings (id, name, description, model, lat, lon, rotation_deg, placeholder, views, interiors, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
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
  return { loaded: buildings.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const force = process.argv.includes('--force');
  const allowProduction = process.argv.includes('--yes-production');
  migrate()
    .then(() => seed({ force, allowProduction }))
    .then((r) => console.log(r.skipped
      ? '[seed] CSDL đã có nội dung – bỏ qua. Muốn ghi đè bằng JSON: npm run seed -- --force'
      : `[seed] đã nạp ${r.loaded} tòa nhà từ ${DATA}`))
    .catch((err) => { console.error('[seed]', err.message); process.exitCode = 1; })
    .finally(() => pool.end());
}
