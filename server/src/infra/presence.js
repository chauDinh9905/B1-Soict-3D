// Người đang đi dạo trong từng tòa nhà – để các trình duyệt nhìn thấy nhau (docs/decisions/009).
//
// - Chỉ nằm trong BỘ NHỚ của tiến trình: không ghi Postgres, không đi qua Redis (5 lần / giây / người sẽ ăn hết hạn mức
//   lệnh của Upstash). Mất kết nối hay khởi động lại là hết, đúng ý: vị trí chỉ có giá trị trong khoảnh khắc đó.
// - Hệ quả: chạy nhiều bản sao thì chỉ thấy người nối vào CÙNG bản sao.
// - Mỗi người chỉ giữ trạng thái mới nhất. realtime.js gọi flush() mỗi TICK_MS nên dù trình duyệt gửi dày tới đâu,
//   những người khác cũng chỉ nhận tối đa một tin mỗi nhịp.
// File này không biết gì về websocket để test được bằng node:test.

export const TICK_MS = 200;
export const MAX_PEOPLE = 60;             // mỗi tòa nhà; bằng số nhân vật tối đa web vẽ (features/people/PeopleFeature.js)
const ACTIONS = new Set(['idle', 'walk', 'run', 'wave']);
const MAX_XZ = 400, MIN_Y = -10, MAX_Y = 100;     // m, tọa độ cục bộ của tòa nhà

const round = (v, digits) => Number(v.toFixed(digits)) + 0;      // + 0: bỏ −0

/** Tin 'move' của trình duyệt → [x, y, z, hướng, động tác], hoặc null nếu sai. */
export function parseMove({ at, do: action } = {}) {
  if (!Array.isArray(at) || at.length !== 4 || !at.every(Number.isFinite) || !ACTIONS.has(action)) return null;
  const [x, y, z, heading] = at;
  if (Math.abs(x) > MAX_XZ || Math.abs(z) > MAX_XZ || y < MIN_Y || y > MAX_Y || Math.abs(heading) > 7) return null;
  return [round(x, 2), round(y, 2), round(z, 2), round(heading, 2), action];
}

export class PresenceRooms {
  constructor({ maxPeople = MAX_PEOPLE } = {}) {
    this.maxPeople = maxPeople;
    this.rooms = new Map();               // kênh -> { people: Map<id, { name, state }>, moved, named, gone }
  }

  /** Cập nhật chỗ đứng; lần đầu = bước vào. Trả mã lỗi hoặc null. */
  move(channel, id, name, msg) {
    const state = parseMove(msg);
    if (!state) return 'BAD_MOVE';
    let room = this.rooms.get(channel);
    if (!room) this.rooms.set(channel, room = { people: new Map(), moved: new Set(), named: new Set(), gone: new Set() });
    const person = room.people.get(id);
    if (!person) {
      if (room.people.size >= this.maxPeople) return 'ROOM_FULL';
      room.people.set(id, { name, state });
      room.gone.delete(id);
      room.named.add(id);
      room.moved.add(id);
      return null;
    }
    if (person.name !== name) { person.name = name; room.named.add(id); }
    if (person.state.some((v, i) => v !== state[i])) { person.state = state; room.moved.add(id); }
    return null;
  }

  leave(channel, id) {
    const room = this.rooms.get(channel);
    if (!room?.people.delete(id)) return;
    room.moved.delete(id);
    room.named.delete(id);
    room.gone.add(id);
  }

  /** Toàn bộ người đang có mặt, cho người vừa nối vào. `you` = mã của chính người nhận. */
  snapshot(channel, you) {
    const people = [...(this.rooms.get(channel)?.people ?? [])];
    return {
      type: 'people', full: true, you,
      names: people.map(([id, p]) => [id, p.name]),
      moves: people.map(([id, p]) => [id, ...p.state]),
      gone: [],
    };
  }

  /** Thay đổi từ lần gọi trước: [[kênh, sự kiện]]. Phòng trống thì bỏ. */
  flush() {
    const out = [];
    for (const [channel, room] of this.rooms) {
      if (room.moved.size || room.named.size || room.gone.size) {
        out.push([channel, {
          type: 'people',
          names: [...room.named].map((id) => [id, room.people.get(id).name]),
          moves: [...room.moved].map((id) => [id, ...room.people.get(id).state]),
          gone: [...room.gone],
        }]);
        room.moved.clear();
        room.named.clear();
        room.gone.clear();
      }
      if (!room.people.size) this.rooms.delete(channel);
    }
    return out;
  }
}
