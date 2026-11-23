// Tiến trình worker RIÊNG (cùng image với API):  node src/worker.js
// Dùng khi host cho chạy service worker riêng; nếu không, đặt RUN_WORKER=true cho API (xem index.js).
import { logger } from './infra/logger.js';
import { pool } from './infra/db.js';
import { startBackgroundJobs } from './jobs.js';

const stop = startBackgroundJobs(logger);

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, '[worker] đang tắt…');
  setTimeout(() => process.exit(1), 10_000).unref();
  await stop();
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
