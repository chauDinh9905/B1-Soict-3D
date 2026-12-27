// Phát sự kiện thời gian thực qua Redis pub/sub. Mọi bản sao API đã SUBSCRIBE (infra/realtime.js)
// sẽ đẩy tiếp tới các trình duyệt đang nối websocket với mình (docs/decisions/008).
// Phát lỗi KHÔNG làm hỏng request: dữ liệu đã nằm trong Postgres, trình duyệt vẫn thấy khi đọc lại / polling.
import { logger } from './logger.js';

export const CHANNEL_PREFIX = 'rt:';

/** Kênh hợp lệ: "study:b1", "luck:IT3100", "lost:b1"… (chữ, số, gạch ngang, một dấu hai chấm). */
export const isChannel = (name) => typeof name === 'string' && /^(study|luck|lost):[A-Za-z0-9-]{1,32}$/.test(name);

/** Kênh "ai đang đi dạo": "presence:b1". Không đi qua Redis nên createPublisher không nhận (infra/presence.js). */
export const isPresenceChannel = (name) => typeof name === 'string' && /^presence:[A-Za-z0-9-]{1,32}$/.test(name);

/**
 * Báo một thay đổi ĐÃ COMMIT: build() đọc lại trạng thái mới rồi trả { channel, data }.
 * Lỗi ở bước này chỉ ghi log – dữ liệu đã lưu xong, không được biến request thành 500.
 */
export async function announce(publish, build) {
  try {
    const { channel, data } = await build();
    await publish(channel, data);
  } catch (err) {
    logger.warn({ err: err.message }, '[events] không báo được thay đổi');
  }
}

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
