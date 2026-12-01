// seed không được phá nội dung admin đã sửa; export-content phải sinh lại ĐÚNG file JSON trong repo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setup, query } from '../helpers.js';
import { seed } from '../../src/db/seed.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());

test('seed() khi CSDL đã có nội dung -> bỏ qua, không xóa POI admin vừa thêm', async () => {
  await query(`INSERT INTO pois (id, building_id, title, x, y, z) VALUES ('b1-moi', 'b1', 'POI admin thêm', 1, 2, 3)`);
  assert.deepEqual(await seed(), { skipped: true });
  const { rows } = await query(`SELECT title FROM pois WHERE id = 'b1-moi'`);
  assert.equal(rows[0]?.title, 'POI admin thêm');
});

test('seed({ force: true }) -> ghi đè đúng như JSON', async () => {
  assert.deepEqual(await seed({ force: true }), { loaded: 1, courses: 20, studySpots: 4 });
  const { rows } = await query(`SELECT count(*)::int AS n FROM pois WHERE id = 'b1-moi'`);
  assert.equal(rows[0].n, 0);
});

test('export-content sinh lại y hệt từng byte file JSON trong repo', async () => {
  await seed({ force: true });
  const out = await mkdtemp(join(tmpdir(), 'b1-export-'));
  try {
    const script = fileURLToPath(new URL('../../scripts/export-content.js', import.meta.url));
    const r = spawnSync(process.execPath, [script, `--out=${out}`], { env: process.env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    for (const file of ['campus.json', 'buildings/b1.json', 'courses.json', 'study/b1.json']) {
      const repo = await readFile(new URL(`../../../web/public/data/${file}`, import.meta.url), 'utf8');
      assert.equal(await readFile(join(out, file), 'utf8'), repo, file);
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
