// Hàm thuần cho bản đồ nhỏ: đổi giữa toạ độ thế giới Three.js (x = đông, z = nam) và toạ độ bản đồ 0..1
// (u sang phải = đông, v xuống dưới = nam, tức bắc ở trên). Tách riêng để test bằng node:test.

/** Khung bản đồ vuông bao quanh hộp {min:{x,z}, max:{x,z}}, nới thêm `margin` mét mỗi phía. */
export function makeFrame(box, margin = 25) {
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + margin * 2;
  return { minX: cx - size / 2, minZ: cz - size / 2, size };
}

/** Thế giới → bản đồ. `inside` = false khi điểm nằm ngoài khung (u, v đã bị kẹp vào mép). */
export function worldToMap(frame, x, z) {
  const u = (x - frame.minX) / frame.size;
  const v = (z - frame.minZ) / frame.size;
  const cu = Math.min(1, Math.max(0, u));
  const cv = Math.min(1, Math.max(0, v));
  return { u: cu, v: cv, inside: cu === u && cv === v };
}

/** Bản đồ → thế giới. */
export function mapToWorld(frame, u, v) {
  return { x: frame.minX + u * frame.size, z: frame.minZ + v * frame.size };
}

/** Góc quay (độ, theo chiều kim đồng hồ, 0 = hướng bắc/lên trên) của hướng nhìn (dx, dz). */
export function headingDeg(dx, dz) {
  const deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return (deg + 360) % 360;
}
