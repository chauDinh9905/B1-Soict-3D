import * as THREE from 'three';

const MARGIN = 1.06;   // chừa mép để tòa nhà không sát viền màn hình

/**
 * Vị trí camera (nhìn về target) đủ xa để cả hộp bao nằm trong khung hình. Giữ nguyên hướng nhìn, chỉ lùi ra;
 * vị trí ban đầu đã đủ xa thì giữ nguyên. fov là góc dọc (độ), aspect = rộng / cao.
 */
export function fitPosition(position, target, box, fov, aspect) {
  const back = position.clone().sub(target);
  let distance = back.length();
  back.normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
  const up = back.clone().cross(right);
  const tanV = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
  const tanH = tanV * aspect;
  const corner = new THREE.Vector3();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    corner.set(x, y, z).sub(target);
    const need = Math.max(Math.abs(corner.dot(right)) / tanH, Math.abs(corner.dot(up)) / tanV) * MARGIN;
    distance = Math.max(distance, corner.dot(back) + need);
  }
  return target.clone().addScaledVector(back, distance);
}
