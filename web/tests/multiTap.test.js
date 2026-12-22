import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MultiTap } from '../src/shared/multiTap.js';

function setup() {
  const doc = new EventTarget();
  const tap = new MultiTap(doc);
  tap.enable();
  const button = { clicks: 0, disabled: false, click() { this.clicks++; }, closest() { return this; }, contains(x) { return x === this; } };
  const scene = { closest: () => null };
  const send = (fn, id, target, extra = {}) => tap[fn]({ pointerType: 'touch', pointerId: id, isPrimary: id === 1, clientX: 0, clientY: 0, timeStamp: 0, target, ...extra });
  return { tap, button, scene, send };
}

test('ngón thứ hai bấm nút khi ngón đầu đang giữ cần: nút được bấm đúng một lần', () => {
  const { button, scene, send } = setup();
  send('_down', 1, scene); send('_down', 2, button); send('_up', 2, button);
  assert.equal(button.clicks, 1);
  let stopped = false;
  send('_click', 2, button, { isTrusted: true, timeStamp: 50, preventDefault() {}, stopImmediatePropagation() { stopped = true; } });
  assert.ok(stopped, 'click thật đến sau phải bị bỏ');
});

test('một ngón: để trình duyệt tự tạo click', () => {
  const { button, send } = setup();
  send('_down', 1, button); send('_up', 1, button);
  assert.equal(button.clicks, 0);
});

test('vuốt ngang qua nút, nút bị khóa hoặc chạm bị hủy thì không bấm', () => {
  const { button, scene, send } = setup();
  send('_down', 1, scene); send('_down', 2, button); send('_up', 2, button, { clientX: 40 });
  send('_down', 3, button); send('_cancel', 3, button); send('_up', 3, button);
  button.disabled = true;
  send('_down', 4, button); send('_up', 4, button);
  assert.equal(button.clicks, 0);
});

test('nhấc hết ngón rồi chạm lại một ngón thì không còn tính là nhiều ngón', () => {
  const { button, scene, send } = setup();
  send('_down', 1, scene); send('_down', 2, scene);          // sự kiện nhấc tay bị lạc
  send('_down', 1, button); send('_up', 1, button);
  assert.equal(button.clicks, 0);
});
