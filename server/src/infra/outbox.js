// Mẫu TRANSACTIONAL OUTBOX (BACKEND_PLAN mục 3.2):
//   - Code nghiệp vụ gọi enqueue(client, ...) TRONG CÙNG transaction với thay đổi dữ liệu → không bao giờ mất việc.
//   - Worker đọc bảng outbox bằng FOR UPDATE SKIP LOCKED → nhiều worker / nhiều bản sao chạy cùng lúc
//     vẫn không lấy trùng một việc.
//   - Việc lỗi được thử lại với thời gian chờ tăng dần; quá MAX_ATTEMPTS lần thì bỏ (giữ lại last_error để xem).
// Giao hàng "ít nhất một lần": tiến trình chết sau khi gửi email mà trước COMMIT thì email được gửi lại.
// Với email xác thực / đặt lại mật khẩu, nhận trùng không gây hại.
import { tx } from './db.js';

export const MAX_ATTEMPTS = 8;
const BATCH = 10;

/** Xếp lịch một việc. `client` là client của tx() – bắt buộc, để việc nằm cùng transaction với dữ liệu. */
export async function enqueue(client, kind, payload) {
  await client.query('INSERT INTO outbox (kind, payload) VALUES ($1, $2)', [kind, payload]);
}

/** Thời gian chờ trước lần thử thứ (attempts + 1): 30 giây, 1 phút, 2 phút… tối đa 1 giờ. */
export const retryDelaySeconds = (attempts) => Math.min(30 * 2 ** attempts, 3600);

/**
 * Lấy tối đa BATCH việc đến hạn và xử lý trong MỘT transaction. Trả số việc đã lấy.
 * Mỗi việc chạy trong một SAVEPOINT: việc lỗi được hoàn tác riêng (không làm hỏng việc khác trong lô).
 */
export async function runOnce(handlers, log) {
  return tx(async (c) => {
    const { rows } = await c.query(
      `SELECT id, kind, payload, attempts FROM outbox
       WHERE done_at IS NULL AND run_after <= now() AND attempts < $1
       ORDER BY id LIMIT $2
       FOR UPDATE SKIP LOCKED`,
      [MAX_ATTEMPTS, BATCH],
    );
    for (const job of rows) {
      await c.query('SAVEPOINT job');
      try {
        const handler = handlers[job.kind];
        if (!handler) throw new Error(`Không có bộ xử lý cho việc "${job.kind}"`);
        await handler(job.payload, c);
        await c.query('RELEASE SAVEPOINT job');
        await c.query('UPDATE outbox SET done_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1', [job.id]);
      } catch (err) {
        await c.query('ROLLBACK TO SAVEPOINT job');
        await c.query(
          `UPDATE outbox SET attempts = attempts + 1, last_error = $2,
             run_after = now() + make_interval(secs => $3)
           WHERE id = $1`,
          [job.id, String(err?.message ?? err).slice(0, 500), retryDelaySeconds(job.attempts)],
        );
        log.warn({ jobId: job.id, kind: job.kind, attempts: job.attempts + 1, err: err?.message }, '[outbox] việc lỗi, sẽ thử lại');
      }
    }
    return rows.length;
  });
}

/**
 * Vòng lặp worker: xử lý hết việc đến hạn, nghỉ intervalMs, lặp lại.
 * Trả hàm stop() – gọi khi tắt êm; promise của stop() xong khi lượt đang chạy (nếu có) đã xong.
 */
export function startOutboxWorker({ handlers, log, intervalMs = 2000 }) {
  let stopped = false;
  let timer = null;
  let running = Promise.resolve();
  const tick = () => {
    running = (async () => {
      try {
        let n;
        do { n = await runOnce(handlers, log); } while (n > 0 && !stopped);
      } catch (err) {
        log.error({ err }, '[outbox] vòng lặp lỗi');
      }
      if (!stopped) timer = setTimeout(tick, intervalMs);
    })();
  };
  tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
