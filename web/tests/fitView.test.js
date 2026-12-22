import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fitPosition } from '../src/shared/fitView.js';

const box = new THREE.Box3(new THREE.Vector3(-45, 0, -22), new THREE.Vector3(42, 50, 32));
const start = new THREE.Vector3(-36, 20, -62);

/** Góc hộp xa tâm màn hình nhất theo NDC (≤ 1 là nằm trong khung). */
function farthest(position, target, fov, aspect) {
  const cam = new THREE.PerspectiveCamera(fov, aspect, 0.1, 3000);
  cam.position.copy(position);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  let max = 0;
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const p = new THREE.Vector3(x, y, z).project(cam);
    max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
  }
  return max;
}

test('màn dọc: lùi camera để cả tòa nhà nằm trong khung ở mọi cỡ điện thoại', () => {
  const target = box.getCenter(new THREE.Vector3());
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932], [768, 1024]]) {
    const p = fitPosition(start, target, box, 70, w / h);
    assert.ok(farthest(p, target, 70, w / h) <= 1, `${w}x${h} vẫn bị cắt`);
    assert.ok(p.y > 1, `${w}x${h} camera chui xuống đất`);
  }
});

test('đã đủ xa thì giữ nguyên vị trí', () => {
  const target = box.getCenter(new THREE.Vector3());
  const far = new THREE.Vector3(-300, 40, -500);
  assert.ok(fitPosition(far, target, box, 70, 0.5).distanceTo(far) < 1e-6);
});
