import { config } from './config.js';
import { logger } from './infra/logger.js';
import { pool } from './infra/db.js';
import { redis, connectRedis } from './infra/redis.js';
import { migrate } from './infra/migrate.js';
import { createApp } from './app.js';
import { startBackgroundJobs } from './jobs.js';

await connectRedis();
if (config.RUN_MIGRATIONS) await migrate(logger);

const stopJobs = config.RUN_WORKER ? startBackgroundJobs(logger) : async () => {};

let closing = false;
const server = createApp({ redis, isClosing: () => closing }).listen(config.PORT, () => {
  logger.info({ port: config.PORT }, `API chạy ở http://localhost:${config.PORT}/readyz`);
  if (config.ADMIN_TOKEN) logger.warn('ADMIN_TOKEN cũ vẫn đang bật – xóa sau khi trang quản trị chuyển sang đăng nhập.');
});

// Tắt êm: ngừng nhận request mới, chờ request đang chạy xong, rồi đóng kết nối. Bắt buộc khi nhân bản / cập nhật.
function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'Đang tắt…');
  server.close(async () => {
    await stopJobs().catch(() => {});
    await Promise.allSettled([pool.end(), redis.quit()]);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
