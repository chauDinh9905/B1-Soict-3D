// Tính năng 29 – Xin vía qua môn.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { setup, reset, browser, signedIn, makeAdmin, query, vnDate } from '../helpers.js';

let env;
before(async () => { env = await setup(); });
after(() => env.teardown());
beforeEach(() => reset());

const counts = async (code) => (await query('SELECT wish_count, luck_count FROM courses WHERE code = $1', [code])).rows[0];

test('đọc công khai: presets, danh sách môn, tìm theo mã / tên; không Set-Cookie, có cache public', async () => {
  const b = browser(env.base);
  const p = await b.req('GET', '/api/luck/presets');
  assert.equal(p.status, 200);
  assert.ok(p.data.wish.length > 0 && p.data.gift.length > 0);
  const list = await b.req('GET', '/api/luck/courses');
  assert.equal(list.status, 200);
  assert.equal(list.data.items.length, 20);
  assert.deepEqual(list.setCookie, []);
  assert.match((await fetch(`${env.base}/api/luck/courses`)).headers.get('cache-control'), /public/);
  assert.deepEqual((await b.req('GET', '/api/luck/courses?q=it31')).data.items.map((c) => c.code), ['IT3100', 'IT3160', 'IT3180', 'IT3190']);
  assert.ok((await b.req('GET', '/api/luck/courses?q=giải tích')).data.items.some((c) => c.code === 'MI1111'));
  assert.equal((await b.req('GET', '/api/luck/courses?q=50%25')).status, 200);         // ký tự % không làm vỡ LIKE
  assert.equal((await b.req('GET', '/api/luck/courses/ZZ9999')).status, 404);
  assert.equal((await b.req('GET', '/api/luck/courses/not-a-code')).status, 400);
});

test('xin vía: cần đăng nhập + xác thực email; câu mẫu HOẶC tự viết; mỗi môn một lần; số đếm tăng', async () => {
  assert.equal((await browser(env.base).req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1 })).status, 401);
  const unverified = await signedIn(env.base, 'chua@b1.vn', { verified: false });
  const r0 = await unverified.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1 });
  assert.equal(r0.status, 403);
  assert.equal(r0.data.code, 'EMAIL_NOT_VERIFIED');

  const sv = await signedIn(env.base, 'sv@b1.vn', { displayName: 'Lan' });
  assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100' })).status, 400);                         // không câu nào
  assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1, message: 'xin' })).status, 400);  // cả hai
  assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 999 })).status, 400);
  const ok = await sv.req('POST', '/api/luck/wishes', { courseCode: 'it3100', examDate: vnDate(5), presetId: 2 });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.wish.courseCode, 'IT3100');
  assert.equal(ok.data.wish.message, 'Cầu đề dễ, chấm lỏng');
  assert.equal(ok.data.wish.author, 'Lan');
  assert.equal(ok.data.wish.examDate, vnDate(5));
  const dup = await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1 });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'ALREADY_WISHED');
  assert.equal((await counts('IT3100')).wish_count, 1);

  const anon = await sv.req('POST', '/api/luck/wishes', { courseCode: 'MI1111', message: 'Lần này phải qua', showName: false });
  assert.equal(anon.data.wish.author, null);
  const detail = await browser(env.base).req('GET', '/api/luck/courses/MI1111');
  assert.equal(detail.data.wishes[0].author, null);
  assert.equal(detail.data.wishes[0].message, 'Lần này phải qua');
  assert.ok(!JSON.stringify(detail.data).includes('sv@b1.vn'));          // không lộ email
  assert.ok(!('userId' in detail.data.wishes[0]));
});

test('xin vía: lời tự viết đi qua bộ lọc (link 400, từ cấm 422); ngày thi ngoài khoảng 400; tối đa 10 môn', async () => {
  const sv = await signedIn(env.base, 'sv@b1.vn');
  assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', message: 'xem đề ở abc.com' })).status, 400);
  const bad = await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', message: 'đéo qua nổi' });
  assert.equal(bad.status, 422);
  assert.equal(bad.data.code, 'CONTENT_REJECTED');
  assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1, examDate: vnDate(-5) })).status, 400);
  assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: 'IT3100', presetId: 1, examDate: vnDate(200) })).status, 400);

  const { rows } = await query('SELECT code FROM courses ORDER BY code LIMIT 11');
  for (const { code } of rows.slice(0, 10)) assert.equal((await sv.req('POST', '/api/luck/wishes', { courseCode: code, presetId: 1 })).status, 201);
  const over = await sv.req('POST', '/api/luck/wishes', { courseCode: rows[10].code, presetId: 1 });
  assert.equal(over.status, 409);
  assert.equal(over.data.code, 'WISH_LIMIT');
});

test('cho vía: cả môn hoặc một lượt xin; không tự cho mình; mỗi lượt xin một lần; số đếm đúng', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn', { displayName: 'Bình' });
  const { data: { wish } } = await a.req('POST', '/api/luck/wishes', { courseCode: 'IT3011', presetId: 1 });

  const self = await a.req('POST', '/api/luck/gifts', { courseCode: 'IT3011', wishId: wish.id, presetId: 1 });
  assert.equal(self.status, 400);
  assert.equal(self.data.code, 'OWN_WISH');

  const g1 = await b.req('POST', '/api/luck/gifts', { courseCode: 'IT3011', wishId: wish.id, presetId: 3 });
  assert.equal(g1.status, 201);
  assert.equal(g1.data.luckReceived, 1);
  assert.equal(g1.data.gift.message, 'A đang chờ bạn');
  assert.equal(g1.data.gift.author, 'Bình');
  const again = await b.req('POST', '/api/luck/gifts', { courseCode: 'IT3011', wishId: wish.id, presetId: 1 });
  assert.equal(again.status, 409);
  assert.equal(again.data.code, 'ALREADY_GIVEN');
  // cho cả môn: không giới hạn một lần (rate limit lo)
  assert.equal((await b.req('POST', '/api/luck/gifts', { courseCode: 'IT3011', message: 'Cả lớp qua hết nhé' })).status, 201);
  assert.equal((await b.req('POST', '/api/luck/gifts', { courseCode: 'IT3011', presetId: 1 })).status, 201);
  // lượt xin thuộc môn khác → 404
  assert.equal((await b.req('POST', '/api/luck/gifts', { courseCode: 'IT3100', wishId: wish.id, presetId: 1 })).status, 404);

  assert.deepEqual(await counts('IT3011'), { wish_count: 1, luck_count: 3 });
  const mine = await a.req('GET', '/api/users/me/luck');
  assert.equal(mine.data.wishes[0].luckReceived, 1);
  assert.equal(mine.data.wishes[0].courseName, 'Cấu trúc dữ liệu và thuật toán');
  assert.equal((await browser(env.base).req('GET', '/api/users/me/luck')).status, 401);
});

test('rút lượt xin: chủ hoặc admin; người khác 403; số đếm giảm; xin lại được', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn');
  const { data: { wish } } = await a.req('POST', '/api/luck/wishes', { courseCode: 'PH1110', presetId: 1 });
  assert.equal((await b.req('DELETE', `/api/luck/wishes/${wish.id}`)).status, 403);
  assert.equal((await a.req('DELETE', `/api/luck/wishes/${wish.id}`)).status, 204);
  assert.equal((await counts('PH1110')).wish_count, 0);
  const again = await a.req('POST', '/api/luck/wishes', { courseCode: 'PH1110', presetId: 1 });
  assert.equal(again.status, 201);
  await makeAdmin('b@b1.vn');
  assert.equal((await b.req('DELETE', `/api/luck/wishes/${again.data.wish.id}`)).status, 204);
});

test('lượt xin hết hạn: không hiện công khai; dọn dữ liệu trừ wish_count; người đó xin lại được', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const { data: { wish } } = await a.req('POST', '/api/luck/wishes', { courseCode: 'FL1100', presetId: 1 });
  await query("UPDATE luck_wishes SET expires_at = now() - interval '1 minute' WHERE id = $1", [wish.id]);
  assert.equal((await browser(env.base).req('GET', '/api/luck/courses/FL1100')).data.wishes.length, 0);
  // xin lại ngay (lượt cũ hết hạn được dọn trong cùng transaction)
  assert.equal((await a.req('POST', '/api/luck/wishes', { courseCode: 'FL1100', presetId: 2 })).status, 201);
  assert.equal((await counts('FL1100')).wish_count, 1);
  const { cleanup } = await import('../../src/modules/maintenance/cleanup.js');
  await query("UPDATE luck_wishes SET expires_at = now() - interval '1 minute'");
  const r = await cleanup();
  assert.equal(r.luckWishes, 1);
  assert.equal((await counts('FL1100')).wish_count, 0);
});

test('xóa tài khoản: lượt xin mất, wish_count giảm; vía đã cho vẫn tính nhưng mất tên', async () => {
  const a = await signedIn(env.base, 'a@b1.vn');
  const b = await signedIn(env.base, 'b@b1.vn', { displayName: 'Bình' });
  await a.req('POST', '/api/luck/wishes', { courseCode: 'IT3080', presetId: 1 });
  await b.req('POST', '/api/luck/gifts', { courseCode: 'IT3080', message: 'Chúc cả nhà thi tốt' });
  assert.equal((await a.req('DELETE', '/api/users/me', { password: 'mat-khau-du-dai-123' })).status, 204);
  assert.equal((await b.req('DELETE', '/api/users/me', { password: 'mat-khau-du-dai-123' })).status, 204);
  assert.deepEqual(await counts('IT3080'), { wish_count: 0, luck_count: 1 });
  const d = await browser(env.base).req('GET', '/api/luck/courses/IT3080');
  assert.equal(d.data.gifts.length, 1);
  assert.equal(d.data.gifts[0].author, null);
});
