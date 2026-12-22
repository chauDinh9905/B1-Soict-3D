const DEAD_ZONE = 0.14;   // rung tay quanh tâm thì đứng yên
const MIN_SPEED = 0.35;   // vừa ra khỏi vùng chết đã đi được chậm chậm, không nhích từng chút

/**
 * Cần điều khiển: ngón tay lệch (dx, dy) px khỏi tâm vòng, núm đi được tối đa `reach` px.
 * Trả hướng đi (x: sang phải, y: tiến tới; độ dài 0..1 là tỉ lệ tốc độ) và vị trí núm (px).
 */
export function readStick(dx, dy, reach) {
  const len = Math.hypot(dx, dy);
  const pull = Math.min(1, len / reach);
  if (!len) return { x: 0, y: 0, knobX: 0, knobY: 0 };
  const speed = pull < DEAD_ZONE ? 0 : MIN_SPEED + (1 - MIN_SPEED) * (pull - DEAD_ZONE) / (1 - DEAD_ZONE);
  const ux = dx / len, uy = dy / len;
  return { x: ux * speed, y: speed ? -uy * speed : 0, knobX: ux * pull * reach, knobY: uy * pull * reach };
}
