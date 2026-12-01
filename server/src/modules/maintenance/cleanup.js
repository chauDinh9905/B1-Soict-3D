// Dọn dữ liệu định kỳ (BACKEND_PLAN mục 7.3): không giữ dữ liệu cá nhân lâu hơn mức cần thiết.
// Nhiều bản sao cùng chạy: pg_try_advisory_xact_lock để chỉ một bản sao dọn mỗi lần
// (khóa theo TRANSACTION → vẫn đúng khi kết nối đi qua pooler kiểu transaction).
import { tx } from '../../infra/db.js';
import { MAX_ATTEMPTS } from '../../infra/outbox.js';
import * as luck from '../luck/repository.js';
import * as lostfound from '../lostfound/repository.js';
import * as study from '../study/repository.js';

const LOCK_ID = 727275;

export const RETENTION = Object.freeze({
  authTokensDays: 7,       // token đã hết hạn quá 7 ngày
  outboxDoneDays: 7,       // việc outbox đã xong quá 7 ngày
  outboxDeadDays: 30,      // việc thất bại hẳn (hết lượt thử) quá 30 ngày
  loginEventsDays: 90,     // nhật ký đăng nhập
  lostResolvedDays: 7,     // tin đồ thất lạc đã đóng (tin hết hạn: xóa ngay)
  studySessionsDays: 180,  // phiên học của người đã đăng nhập
  reportsClosedDays: 90,   // báo cáo vi phạm đã xử lý
});

/** Trả số dòng đã xóa từng bảng, hoặc null nếu bản sao khác đang dọn. */
export async function cleanup() {
  return tx(async (c) => {
    const { rows: [{ got }] } = await c.query('SELECT pg_try_advisory_xact_lock($1) AS got', [LOCK_ID]);
    if (!got) return null;
    const del = async (sql, days) => (await c.query(sql, [days])).rowCount;
    return {
      authTokens: await del(`DELETE FROM auth_tokens WHERE expires_at < now() - make_interval(days => $1)`, RETENTION.authTokensDays),
      outboxDone: await del(`DELETE FROM outbox WHERE done_at < now() - make_interval(days => $1)`, RETENTION.outboxDoneDays),
      outboxDead: await del(`DELETE FROM outbox WHERE done_at IS NULL AND attempts >= ${MAX_ATTEMPTS} AND created_at < now() - make_interval(days => $1)`, RETENTION.outboxDeadDays),
      loginEvents: await del(`DELETE FROM login_events WHERE created_at < now() - make_interval(days => $1)`, RETENTION.loginEventsDays),
      luckWishes: await luck.purgeExpired(c),                       // trừ wish_count trong cùng transaction
      lostItems: await lostfound.purgeOld(c, RETENTION.lostResolvedDays),
      studyClosed: await study.closeAbandoned(c),
      studySessions: await study.purgeOld(c, RETENTION.studySessionsDays),
      reports: await del(`DELETE FROM reports WHERE status <> 'open' AND resolved_at < now() - make_interval(days => $1)`, RETENTION.reportsClosedDays),
    };
  });
}

/** Chạy cleanup ngay rồi mỗi intervalMs (mặc định 1 giờ). Trả hàm stop(). */
export function startCleanup({ log, intervalMs = 60 * 60 * 1000 }) {
  const run = () => cleanup()
    .then((r) => r && log.info({ cleanup: r }, '[cleanup] xong'))
    .catch((err) => log.error({ err }, '[cleanup] lỗi'));
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
