/**
 * Bước đi (dx, dz) của người chơi sau khi tránh những người đứng gần: chạm vào ai thì bỏ phần đâm vào, giữ phần đi vòng.
 * people: [{ x, z, gap }], gap = khoảng cách nhỏ nhất giữa hai tâm (m). Bước đi RA XA luôn được phép, nên lỡ đứng chồng
 * lên ai (dịch chuyển tới, người đó vừa đi tới) thì vẫn thoát ra được.
 */
export function stepAround(from, dx, dz, people) {
  const hits = (p) => {
    const nx = from.x + dx - p.x, nz = from.z + dz - p.z;
    const next = Math.hypot(nx, nz);
    return next < p.gap && next < Math.hypot(from.x - p.x, from.z - p.z) - 1e-9;
  };
  for (const p of people) {
    if (!hits(p)) continue;
    const ox = from.x - p.x, oz = from.z - p.z;
    const len = Math.hypot(ox, oz) || 1;
    const inward = Math.min(0, (dx * ox + dz * oz) / len);
    dx -= inward * ox / len;
    dz -= inward * oz / len;
  }
  return people.some(hits) ? { x: 0, z: 0 } : { x: dx, z: dz };   // tránh người này lại đâm người kia: đứng yên
}
