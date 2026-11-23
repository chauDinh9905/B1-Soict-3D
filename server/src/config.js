// Đọc và KIỂM TRA biến môi trường một lần khi khởi động. Thiếu hoặc sai là dừng ngay, kèm thông báo rõ.
// Mọi biến mới phải được thêm vào đây VÀ vào .env.example.
import { z } from 'zod';

const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
// Các khóa mẫu trong .env*.example và CI – không bao giờ được dùng thật.
const PLACEHOLDER_SECRET = /doi-chuoi|chi-dung-cho|example|changeme|thay-bang/i;

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'Thiếu DATABASE_URL'),
  // Kết nối TRỰC TIẾP (không qua pooler kiểu PgBouncer/transaction) – chỉ dùng cho migration,
  // vì pg_advisory_lock theo phiên không đáng tin khi đi qua pooler. Bỏ trống = dùng DATABASE_URL.
  DATABASE_URL_DIRECT: z.string().optional(),
  PG_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  // Câu SQL chạy quá thời gian này bị Postgres hủy. 0 = không gửi tham số (pooler nào không nhận thì đặt 0
  // và cấu hình bằng ALTER ROLE ... SET statement_timeout trên CSDL).
  PG_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(0).default(10_000),
  REDIS_URL: z.string().min(1, 'Thiếu REDIS_URL'),
  SESSION_SECRETS: z
    .string()
    .min(1, 'Thiếu SESSION_SECRETS')
    .refine((s) => list(s).every((k) => k.length >= 32), 'Mỗi khóa trong SESSION_SECRETS cần ít nhất 32 ký tự'),
  TRUST_PROXY: z.string().default('loopback'),
  APP_ORIGINS: z.string().default('http://localhost:5173'),
  RUN_MIGRATIONS: z.enum(['true', 'false']).default('false'),
  CONTENT_DIR: z.string().default('../web/public/data'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Nhân mọi ngưỡng rate limit lên (chỉ dùng khi đo tải bằng k6 trên máy / staging). Production bị chặn > 1.
  RATE_LIMIT_SCALE: z.coerce.number().min(1).max(1000).default(1),
  // TẠM THỜI khi deploy: bật GET /api/_debug/proxy để đo TRUST_PROXY (xem docs/BACKEND_PLAN.md mục 19, tuần 8). Đo xong tắt ngay.
  DEBUG_PROXY: z.enum(['true', 'false']).default('false'),
  // TẠM THỜI: chuỗi quản trị cũ, còn chấp nhận đến khi trang admin chuyển sang đăng nhập (tuần 8) rồi XÓA.
  ADMIN_TOKEN: z.string().optional(),
}).superRefine((e, ctx) => {
  // CHỐT CHẶN PRODUCTION: cấu hình sai thì không cho khởi động, thay vì chạy âm thầm với cấu hình nguy hiểm.
  if (e.NODE_ENV !== 'production') return;
  const bad = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
  for (const k of list(e.SESSION_SECRETS ?? '')) {
    if (PLACEHOLDER_SECRET.test(k) || /^[a-z-]+$/.test(k)) {
      bad('SESSION_SECRETS', 'Đang dùng khóa mẫu hoặc chuỗi tự gõ. Tạo khóa bằng: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64url\'))"');
      break;
    }
  }
  if (!process.env.APP_ORIGINS) bad('APP_ORIGINS', 'Production phải đặt APP_ORIGINS (tên miền thật của frontend)');
  else for (const o of list(e.APP_ORIGINS)) {
    if (!o.startsWith('https://')) bad('APP_ORIGINS', `Origin ở production phải là https: ${o}`);
    if (/^https:\/\/\*\./.test(o)) bad('APP_ORIGINS', `Mẫu quá rộng: ${o} – dùng dạng https://<ten-du-an>-*.vercel.app`);
  }
  if (e.RATE_LIMIT_SCALE > 1) bad('RATE_LIMIT_SCALE', 'Không được nới rate limit ở production (chỉ dùng khi đo tải)');
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Cấu hình môi trường không hợp lệ (xem server/.env.example):');
    for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
    process.exit(1);
  }
  const e = parsed.data;
  if (e.NODE_ENV === 'production' && (e.TRUST_PROXY === 'loopback' || e.TRUST_PROXY === 'false')) {
    console.warn(`[config] TRUST_PROXY=${e.TRUST_PROXY} ở production: sau proxy (Vercel/host) req.ip và cookie Secure sẽ sai. Đo lại (xem docs/BACKEND_PLAN.md mục 9.2).`);
  }
  const trustProxy = /^\d+$/.test(e.TRUST_PROXY)
    ? Number(e.TRUST_PROXY)
    : e.TRUST_PROXY === 'true' ? true : e.TRUST_PROXY === 'false' ? false : e.TRUST_PROXY;
  return Object.freeze({
    ...e,
    isProd: e.NODE_ENV === 'production',
    SESSION_SECRETS: list(e.SESSION_SECRETS),
    APP_ORIGINS: list(e.APP_ORIGINS),
    RUN_MIGRATIONS: e.RUN_MIGRATIONS === 'true',
    DEBUG_PROXY: e.DEBUG_PROXY === 'true',
    TRUST_PROXY: trustProxy,
    ADMIN_TOKEN: e.ADMIN_TOKEN || null,
    DATABASE_URL_DIRECT: e.DATABASE_URL_DIRECT || null,
  });
}

export const config = load();
