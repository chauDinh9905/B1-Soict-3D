// Quản trị nội dung: thêm / sửa / xóa POI, sửa tòa nhà. Chỉ admin.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, query, PASSWORD } from '../helpers.js';
import { seed } from '../../src/db/seed.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(async () => {
  await reset();
  await seed({ force: true });          // mỗi test bắt đầu từ đúng nội dung JSON
});

const POI = { id: 'b1-thap', buildingId: 'b1', title: 'Tháp thang', text: 'Tháp thang tròn', image: 'images/pois/thap.jpg', position: [10, 3, -5] };

async function admin() {
  const b = browser(env.base);
  await b.req('POST', '/api/auth/register', { email: 'admin@b1.vn', password: PASSWORD });
  await query("UPDATE users SET role = 'admin' WHERE email = 'admin@b1.vn'");
  return b;
}

test('phân quyền: chưa đăng nhập 401, user thường 403, admin 201', async () => {
  assert.equal((await browser(env.base).req('POST', '/api/pois', POI)).status, 401);
  const user = browser(env.base);
  await user.req('POST', '/api/auth/register', { email: 'sv@b1.vn', password: PASSWORD });
  assert.equal((await user.req('POST', '/api/pois', POI)).status, 403);
  const r = await (await admin()).req('POST', '/api/pois', POI);
  assert.equal(r.status, 201);
  assert.deepEqual({ ...r.data.poi, updatedAt: undefined }, { ...POI, updatedAt: undefined });
});

test('thêm xong -> GET /buildings/b1 thấy POI mới; thêm trùng id -> 409 POI_EXISTS', async () => {
  const a = await admin();
  await a.req('POST', '/api/pois', POI);
  const { data } = await a.req('GET', '/api/buildings/b1');
  assert.ok(data.pois.some((p) => p.id === 'b1-thap' && p.title === 'Tháp thang'));
  const dup = await a.req('POST', '/api/pois', POI);
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'POI_EXISTS');
});

test('buildingId không tồn tại -> 400 REFERENCE_NOT_FOUND (không phải 500)', async () => {
  const r = await (await admin()).req('POST', '/api/pois', { ...POI, buildingId: 'zz9' });
  assert.equal(r.status, 400);
  assert.equal(r.data.code, 'REFERENCE_NOT_FOUND');
});

test('đầu vào sai -> 400 VALIDATION có fields', async () => {
  const a = await admin();
  for (const body of [
    { ...POI, id: 'Có Dấu' },
    { ...POI, position: [1, 2] },
    { ...POI, position: [1, 2, 'ba'] },
    { ...POI, title: '' },
    { ...POI, image: 'javascript:alert(1)' },
    { ...POI, image: 'images/../../etc/passwd' },
  ]) {
    const r = await a.req('POST', '/api/pois', body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.data.code, 'VALIDATION');
    assert.ok(r.data.fields.length > 0);
  }
});

test('sửa -> 200 và thấy thay đổi; sửa POI không có -> 404', async () => {
  const a = await admin();
  await a.req('POST', '/api/pois', POI);
  const { id, ...rest } = POI;
  const r = await a.req('PUT', `/api/pois/${id}`, { ...rest, title: 'Tháp thang (sửa)', image: null, position: [0, 0, 0] });
  assert.equal(r.status, 200);
  assert.equal(r.data.poi.title, 'Tháp thang (sửa)');
  assert.equal(r.data.poi.image, null);
  assert.deepEqual(r.data.poi.position, [0, 0, 0]);
  assert.equal((await a.req('PUT', '/api/pois/khong-co', rest)).status, 404);
});

test('xóa -> 204, xóa lần 2 -> 404', async () => {
  const a = await admin();
  assert.equal((await a.req('DELETE', '/api/pois/b1-sanh')).status, 204);
  assert.equal((await a.req('DELETE', '/api/pois/b1-sanh')).status, 404);
  const { data } = await a.req('GET', '/api/buildings/b1');
  assert.equal(data.pois.some((p) => p.id === 'b1-sanh'), false);
});

test('nội dung chứa HTML được lưu và trả về nguyên văn (frontend dùng textContent)', async () => {
  const a = await admin();
  const r = await a.req('POST', '/api/pois', { ...POI, title: '<img src=x onerror=alert(1)>' });
  assert.equal(r.data.poi.title, '<img src=x onerror=alert(1)>');
});

test('PUT /buildings/:id: admin sửa tên, mô tả; user thường 403; tòa không có 404', async () => {
  const user = browser(env.base);
  await user.req('POST', '/api/auth/register', { email: 'sv@b1.vn', password: PASSWORD });
  assert.equal((await user.req('PUT', '/api/buildings/b1', { name: 'X' })).status, 403);
  const a = await admin();
  const r = await a.req('PUT', '/api/buildings/b1', { name: 'Nhà B1 – SoICT', description: 'Mô tả mới' });
  assert.equal(r.status, 200);
  assert.equal(r.data.name, 'Nhà B1 – SoICT');
  assert.equal(r.data.description, 'Mô tả mới');
  assert.ok(Array.isArray(r.data.pois));                       // cùng hình dạng với GET
  assert.equal((await a.req('PUT', '/api/buildings/zz', { name: 'X' })).status, 404);
  assert.equal((await a.req('PUT', '/api/buildings/b1', { name: '' })).status, 400);
});
