import { config } from './config.js';
import { logger } from './infra/logger.js';
import { pool } from './infra/db.js';
import { redis, connectRedis } from './infra/redis.js';
import { migrate } from './infra/migrate.js';
import { createApp } from './app.js';
import { startBackgroundJobs } from './jobs.js';
import { attachRealtime } from './infra/realtime.js';
import { readCounts } from './modules/study/live.js';

await connectRedis();
if (config.RUN_MIGRATIONS) await migrate(logger);

const stopJobs = config.RUN_WORKER ? startBackgroundJobs(logger) : async () => {};

let closing = false;
const server = createApp({ redis, isClosing: () => closing }).listen(config.PORT, () => {
  logger.info({ port: config.PORT }, `API chạy ở http://localhost:${config.PORT}/readyz`);
  if (config.ADMIN_TOKEN) logger.warn('ADMIN_TOKEN cũ vẫn đang bật – xóa sau khi trang quản trị chuyển sang đăng nhập.');
});

// Websocket /ws gắn vào cùng http server (cùng cổng). Kênh study: tính lại số người thay vì chuyển tiếp sự kiện.
const realtime = attachRealtime(server, { redis, log: logger, refreshers: { study: (id) => readCounts(redis, id, { fresh: true }) } });
realtime.ready.catch((err) => logger.error({ err: err.message }, '[realtime] không subscribe được Redis'));

// Tắt êm: ngừng nhận request mới, chờ request đang chạy xong, rồi đóng kết nối. Bắt buộc khi nhân bản / cập nhật.
function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'Đang tắt…');
  realtime.close().catch(() => {});                 // đóng websocket bằng mã 1001 → trình duyệt nối sang bản sao khác
  server.close(async () => {
    await stopJobs().catch(() => {});
    await Promise.allSettled([pool.end(), redis.quit()]);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
