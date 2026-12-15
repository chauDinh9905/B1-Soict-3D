import { AppError } from './errors.js';

const busy = () => new AppError(503, 'BUSY', 'Máy chủ đang bận, vui lòng thử lại sau vài giây');

/** Hàng FIFO theo từng tiến trình: giới hạn CPU của chính bản sao này, không phải trạng thái dùng chung. */
export class WorkQueue {
  constructor({max, maxQueue, maxWaitMs}) {
    if (![max, maxQueue, maxWaitMs].every(Number.isSafeInteger) || max < 1 || maxQueue < 0 || maxWaitMs < 1 || maxWaitMs > 2 ** 31 - 1) {
      throw new RangeError('Giới hạn hàng đợi không hợp lệ');
    }
    Object.assign(this, {max, maxQueue, maxWaitMs, active: 0, waiting: []});
  }

  run(fn) {
    if (this.active < this.max) return this.execute(fn);
    if (this.waiting.length >= this.maxQueue) return Promise.reject(busy());
    return new Promise((resolve, reject) => {
      const job = {deadline: Date.now() + this.maxWaitMs, reject,
        start: () => this.execute(fn).then(resolve, reject)};
      job.timer = setTimeout(() => {
        const index = this.waiting.indexOf(job);
        if (index < 0) return;
        this.waiting.splice(index, 1); reject(busy());
      }, this.maxWaitMs);
      this.waiting.push(job);
    });
  }

  async execute(fn) {
    this.active++;
    try { return await fn(); }
    finally {
      this.active--;
      while (this.waiting.length) {
        const next = this.waiting.shift();
        clearTimeout(next.timer);
        // Kiểm tra cả deadline khi event loop bận, không chỉ dựa vào callback timer.
        if (Date.now() >= next.deadline) { next.reject(busy()); continue; }
        next.start(); break;
      }
    }
  }
}
