// Ghép các việc chạy nền của mọi module – dùng chung cho src/worker.js (tiến trình riêng)
// và src/index.js (RUN_WORKER=true: chạy ngay trong tiến trình API).
import { sendMail } from './infra/mailer.js';
import { startOutboxWorker } from './infra/outbox.js';
import { authJobs } from './modules/auth/jobs.js';
import { lostfoundJobs } from './modules/lostfound/jobs.js';
import { startCleanup } from './modules/maintenance/cleanup.js';

export const jobHandlers = () => ({ ...authJobs({ sendMail }), ...lostfoundJobs({ sendMail }) });

/** Bật worker outbox + dọn dữ liệu định kỳ. Trả hàm stop() (async) để tắt êm. */
export function startBackgroundJobs(log) {
  const stopOutbox = startOutboxWorker({ handlers: jobHandlers(), log });
  const stopCleanup = startCleanup({ log });
  log.info('[worker] đã bật: gửi email (outbox), dọn dữ liệu mỗi giờ');
  return async () => {
    stopCleanup();
    await stopOutbox();
  };
}
