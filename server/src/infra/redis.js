import { createClient } from 'redis';
import { config } from '../config.js';
import { logger } from './logger.js';

// Một client cho cả tiến trình: session, bộ đếm rate limit, danh sách thiết bị của user.
export const redis = createClient({
  url: config.REDIS_URL,
  pingInterval: 60_000,                                         // dịch vụ Redis được quản lý hay cắt kết nối nhàn rỗi
  socket: {
    connectTimeout: 5_000,
    reconnectStrategy: (retries) => Math.min(retries * 200, 5_000),   // thử lại mãi, cách nhau tối đa 5 giây
  },
});
redis.on('error', (err) => logger.error({ err: err.message }, '[redis] lỗi kết nối'));

export async function connectRedis() {
  if (!redis.isOpen) await redis.connect();
  return redis;
}
