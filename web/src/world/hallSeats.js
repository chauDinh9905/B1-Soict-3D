// Khối bàn ghế giảng đường B1 cho chế độ đi bộ. Model chỉ có COL_* cho sàn và tường, còn bàn hàng sau sát lưng ghế hàng
// trước (hở ~9 cm), nên coi mỗi dãy là một khối liền: chỉ đi được ở hai lối đi, phía trước và phía sau.
// Số đo lấy từ b1_giangduong.glb (blender/buildings/b1/b1/auditorium.py). Đổi hàng ghế bên Blender thì sửa lại ở đây.

/** Quạt giảng đường (toạ độ tòa nhà): tâm C, góc trục, bán kính hàng ghế đầu và mặt sân khấu. */
export const FAN = { x: -3.375, z: 22.416, axis: 1.5137, row0: 15.03, stage: 12.35 };
/** Tâm hai lối đi lệch khỏi trục một góc này về mỗi bên. */
export const AISLE = 13 * Math.PI / 180;

const AISLE_HALF = 0.58;      // m: nửa bề rộng lối đi, tính tới mép bàn
const BODY = 0.25;            // m: nửa thân người
const BLOCKS = [
  { r0: 15.08, r1: 22.99, y0: 8, y1: 9.6, ends: true },          // tầng dưới: ra được cả phía trước lẫn phía sau
  { r0: 23.69, r1: 28.6, y0: 11.5, y1: 13.2, ends: false },      // ban công: trước là lan can, sau là tường, chỉ ra lối đi
];

/**
 * Điểm (x, z), chân ở độ cao y (toạ độ tòa nhà), nằm trong khối bàn ghế thì trả chỗ trống gần nhất ngay ngoài khối;
 * không thì trả null. Gọi sau mỗi bước ngắn: phần đâm vào bàn ghế bị đẩy ra, phần đi dọc theo mép vẫn giữ.
 */
export function outOfSeats(x, y, z) {
  const block = BLOCKS.find((b) => y > b.y0 && y < b.y1);
  if (!block) return null;
  const r = Math.hypot(x - FAN.x, z - FAN.z);
  const front = r - (block.r0 - BODY), back = block.r1 + BODY - r;
  if (front <= 0 || back <= 0) return null;
  const angle = Math.atan2(FAN.z - z, x - FAN.x) - FAN.axis;
  if (Math.abs(angle) > 0.8) return null;                         // ngoài giảng đường
  const side = Math.sign(angle) || 1;
  const lateral = r * (Math.abs(angle) - AISLE);                  // m lệch khỏi tâm lối đi
  const free = AISLE_HALF - BODY;
  const aisle = Math.abs(lateral) - free;
  if (aisle <= 0) return null;
  let toR = r, toAngle = angle;
  if (block.ends && Math.min(front, back) < aisle) toR = front < back ? block.r0 - BODY : block.r1 + BODY;
  else toAngle = side * (AISLE + Math.sign(lateral) * free / r);
  return { x: FAN.x + toR * Math.cos(FAN.axis + toAngle), z: FAN.z - toR * Math.sin(FAN.axis + toAngle) };
}
