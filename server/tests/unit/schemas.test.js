import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerBody, loginBody, resetBody } from '../../src/modules/auth/schemas.js';
import { changePasswordBody, deleteMeBody } from '../../src/modules/users/schemas.js';

test('email được cắt khoảng trắng và chuyển chữ thường, giữ nguyên dấu chấm và +tag', () => {
  const r = registerBody.parse({ email: '  Sinh.Vien+b1@Gmail.COM ', password: 'mat-khau-du-dai' });
  assert.equal(r.email, 'sinh.vien+b1@gmail.com');
});

test('mật khẩu dưới 10 ký tự bị từ chối', () => {
  assert.equal(registerBody.safeParse({ email: 'a@b.vn', password: 'ngan' }).success, false);
});

test('mật khẩu trùng email bị từ chối', () => {
  assert.equal(registerBody.safeParse({ email: 'sinhvien@b1.vn', password: 'SinhVien@b1.vn' }).success, false);
});

test('email sai dạng bị từ chối', () => {
  assert.equal(registerBody.safeParse({ email: 'khong-phai-email', password: 'mat-khau-du-dai' }).success, false);
});

test('mật khẩu mới: nhận 10–64 ký tự, từ chối 9 và 65 ở đăng ký / reset / đổi mật khẩu', () => {
  for (const length of [9, 10, 64, 65]) {
    const password = 'a'.repeat(length);
    const expected = length >= 10 && length <= 64;
    assert.equal(registerBody.safeParse({ email: 'a@b.vn', password }).success, expected, `register: ${length}`);
    assert.equal(resetBody.safeParse({ token: 'test-token', password }).success, expected, `reset: ${length}`);
    assert.equal(changePasswordBody.safeParse({ currentPassword: 'old-password', newPassword: password }).success, expected, `change: ${length}`);
  }
});

test('mật khẩu cũ 128 ký tự vẫn dùng được để đăng nhập, đổi hoặc xóa tài khoản; 129 bị từ chối', () => {
  for (const length of [128, 129]) {
    const password = 'a'.repeat(length);
    const expected = length <= 128;
    assert.equal(loginBody.safeParse({ email: 'a@b.vn', password }).success, expected);
    assert.equal(changePasswordBody.safeParse({ currentPassword: password, newPassword: 'new-password' }).success, expected);
    assert.equal(deleteMeBody.safeParse({ password }).success, expected);
  }
});
