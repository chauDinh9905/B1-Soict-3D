// Xuất nội dung từ CSDL ra JSON tĩnh (web/public/data) – CHIỀU NGƯỢC của `npm run seed`.
// Dùng sau khi admin sửa POI trên web, để bản chỉ có frontend (dữ liệu dự phòng) không lệch với CSDL.
//   npm run export-content                 ghi vào CONTENT_DIR
//   npm run export-content -- --out=thu-muc
// Rồi xem `git diff web/public/data` và commit.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { config } from '../src/config.js';
import { pool, query } from '../src/infra/db.js';
import { getBuilding } from '../src/modules/buildings/service.js';

const outArg = process.argv.find((a) => a.startsWith('--out='));
const OUT = resolve(outArg ? outArg.slice('--out='.length) : config.CONTENT_DIR);

/**
 * JSON thụt 2 dấu cách, giống cách viết tay trong repo: mảng toàn giá trị đơn và object nhỏ (chỉ chứa giá trị
 * đơn / mảng đơn, ngắn) để trên một dòng – nhờ vậy `git diff` chỉ hiện đúng chỗ nội dung thay đổi.
 */
const isScalar = (v) => v === null || typeof v !== 'object';
const isFlat = (v) => isScalar(v) || (Array.isArray(v) && v.every(isScalar));
function inline(v) {
  if (isScalar(v)) return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(inline).join(', ')}]`;
  return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`;
}
function format(v, pad = '') {
  if (isFlat(v)) return inline(v);
  const inner = `${pad}  `;
  if (Array.isArray(v)) return `[\n${v.map((x) => inner + format(x, inner)).join(',\n')}\n${pad}]`;
  const entries = Object.entries(v);
  if (pad && entries.every(([, x]) => isFlat(x)) && inline(v).length <= 60) return inline(v);
  return `{\n${entries.map(([k, x]) => `${inner}${JSON.stringify(k)}: ${format(x, inner)}`).join(',\n')}\n${pad}}`;
}
export const formatJson = (value) => `${format(value)}\n`;

try {
  const { rows } = await query('SELECT id FROM buildings WHERE enabled ORDER BY sort_order');
  const ids = rows.map((r) => r.id);
  await mkdir(join(OUT, 'buildings'), { recursive: true });
  await writeFile(join(OUT, 'campus.json'), formatJson({ name: 'Đại học Bách khoa Hà Nội', buildings: ids }));
  for (const id of ids) await writeFile(join(OUT, 'buildings', `${id}.json`), formatJson(await getBuilding(id)));
  console.log(`[export-content] đã ghi ${ids.length} tòa nhà vào ${OUT}`);
} catch (err) {
  console.error('[export-content]', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
