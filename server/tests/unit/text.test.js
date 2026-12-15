// Bộ lọc văn bản người dùng gõ (shared/text.js): chuẩn hóa, chặn link / số điện thoại / từ cấm, KHÔNG chặn nhầm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeText, hasLink, hasLongNumber, findBanned, ugcText } from '../../src/shared/text.js';
import { displayName } from '../../src/shared/schemas.js';
import * as users from '../../src/shared/users.js';

test('tên hiển thị: nhận tên Việt, 2k5, MSSV; chuẩn hóa và giữ lỗi độ dài là validation', () => {
  for (const name of ['Nguyễn Văn An', 'An 2k5', '20215555']) assert.equal(displayName.parse(name), name);
  assert.equal(displayName.parse('  Nguye\u0302\u0303n\u200b   Văn An  '), 'Nguyễn Văn An');
  for (const name of ['', 'a'.repeat(61)]) {
    const result = displayName.safeParse(name);
    assert.equal(result.success, false);
    assert.notEqual(result.error.issues[0].params?.code, 'CONTENT_REJECTED');
  }
});

test('tên có link, số điện thoại, từ cấm bị CONTENT_REJECTED; publicName che tên cũ vi phạm', () => {
  for (const name of ['abc.com', '0912 345 678', 'đéo học']) {
    const result = displayName.safeParse(name);
    assert.equal(result.success, false, name);
    assert.equal(result.error.issues[0].params?.code, 'CONTENT_REJECTED');
    assert.equal(users.publicName(name), null);
  }
  assert.equal(users.publicName(null), null);
  assert.equal(users.publicName(''), null);
  assert.equal(users.publicName('  An\u200b   2k5 '), 'An 2k5');
});

test('normalizeText: NFC, bỏ ký tự vô hình / điều khiển, gộp khoảng trắng', () => {
  assert.equal(normalizeText('  Ví\u200b   đen\u0007 '), 'Ví đen');
  assert.equal(normalizeText('Tie\u0302\u0301ng'), 'Tiếng');                      // dấu tổ hợp → dựng sẵn
  assert.equal(normalizeText('a\u202Eb\uFEFFc'), 'abc');                          // ký tự đảo chiều, BOM
  assert.equal(normalizeText('dòng 1\r\n\r\n\r\n\r\ndòng 2', { allowNewline: true }), 'dòng 1\n\ndòng 2');
  assert.equal(normalizeText('dòng 1\ndòng 2'), 'dòng 1 dòng 2');
});

test('hasLink: bắt link và tên miền kể cả viết lách', () => {
  for (const s of ['xem abc.com', 'https://x.y', 'h t t p s : //a', 'www.abc', 'abc chấm com', 'abc (.) vn', 't.me/nhom', 'zalo.me/0912']) {
    assert.ok(hasLink(s), s);
  }
  for (const s of ['được 8.5 điểm', 'phòng 301, tầng 3', 'IT3100 qua môn', 'Giải tích I', 'ví màu nâu.']) {
    assert.ok(!hasLink(s), s);
  }
});

test('hasLongNumber: chặn số điện thoại / CCCD, không chặn MSSV 8 số hay số phòng', () => {
  for (const s of ['0912345678', '0912 345 678', '0912.345.678', 'CCCD 001203004005']) assert.ok(hasLongNumber(s), s);
  for (const s of ['MSSV 20215555', 'phòng 301', 'ngày 12/12/2026']) assert.ok(!hasLongNumber(s), s);
});

test('findBanned: so khớp nguyên từ, bắt chữ bị chèn ký tự, không chặn nhầm từ vô hại', () => {
  assert.ok(findBanned('đ.m bài khó'));
  assert.ok(findBanned('Đề ĐÉO dễ'));
  assert.ok(findBanned('v c l luôn'));
  for (const s of ['Đánh rơi con chó bông', 'cặp sách màu đen', 'Học lại lần hai', 'đĩa CD', 'các bạn ơi', 'đụng độ']) {
    assert.equal(findBanned(s), null, s);
  }
});

test('ugcText: lỗi từ cấm mang mã CONTENT_REJECTED, các lỗi khác thì không', () => {
  const s = ugcText({ min: 3, max: 20, label: 'Tiêu đề' });
  const bad = s.safeParse('đéo tìm thấy');
  assert.equal(bad.success, false);
  assert.equal(bad.error.issues[0].params?.code, 'CONTENT_REJECTED');
  const long = s.safeParse('x'.repeat(21));
  assert.equal(long.success, false);
  assert.equal(long.error.issues[0].params?.code, undefined);
  assert.equal(s.parse('  Mất   ví  '), 'Mất ví');
  // Độ dài tính theo ký tự Unicode, không theo byte / UTF-16
  assert.equal(ugcText({ min: 1, max: 3 }).safeParse('😀😀😀').success, true);
  const opt = ugcText({ max: 10, optional: true });
  assert.equal(opt.parse(''), null);
  assert.equal(opt.parse(undefined), null);
});
