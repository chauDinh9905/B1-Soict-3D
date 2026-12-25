// Phát sự kiện thời gian thực qua Redis pub/sub. Mọi bản sao API đã SUBSCRIBE (infra/realtime.js)
// sẽ đẩy tiếp tới các trình duyệt đang nối websocket với mình (docs/decisions/008).
// Phát lỗi KHÔNG làm hỏng request: dữ liệu đã nằm trong Postgres, trình duyệt vẫn thấy khi đọc lại / polling.
import { logger } from './logger.js';

export const CHANNEL_PREFIX = 'rt:';

/** Kênh hợp lệ: "study:b1", "luck:IT3100"… (chữ, số, gạch ngang, một dấu hai chấm). */
export const isChannel = (name) => typeof name === 'string' && /^(study|luck):[A-Za-z0-9-]{1,32}$/.test(name);

/** Kênh "ai đang đi dạo": "presence:b1". Không đi qua Redis nên createPublisher không nhận (infra/presence.js). */
export const isPresenceChannel = (name) => typeof name === 'string' && /^presence:[A-Za-z0-9-]{1,32}$/.test(name);

export function createPublisher(redis) {
  return async function publish(channel, data) {
    if (!isChannel(channel)) throw new Error(`Kênh không hợp lệ: ${channel}`);
    try {
      await redis.publish(CHANNEL_PREFIX + channel, JSON.stringify({ channel, data, at: Date.now() }));
    } catch (err) {
      logger.warn({ err: err.message, channel }, '[events] không phát được sự kiện');
    }
  };
}
