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
  // Giới hạn băm mật khẩu trên từng bản sao; chừa luồng libuv cho DNS/file.
  PASSWORD_MAX_CONCURRENT: z.coerce.number().int().min(1).max(64).default(2),
  PASSWORD_MAX_QUEUE: z.coerce.number().int().min(0).max(1000).default(20),
  PASSWORD_MAX_WAIT_MS: z.coerce.number().int().min(1).max(60_000).default(8000),
  // Địa chỉ trang web (frontend) – dùng để tạo link trong email xác thực / đặt lại mật khẩu.
  APP_URL: z.string().url('APP_URL phải là URL, ví dụ http://localhost:5173').default('http://localhost:5173'),
  // Cách gửi email: log = chỉ ghi ra log (dev không cần Mailpit), smtp = SMTP (Mailpit khi dev, dịch vụ thật khi deploy),
  // http = API HTTP kiểu Resend (POST JSON { from, to, subject, text, html }, header Bearer) khi host chặn cổng SMTP.
  // brevo = API HTTP của Brevo (gói miễn phí gửi được tới mọi địa chỉ chỉ cần xác minh MỘT email người gửi, không cần tên miền).
  MAIL_TRANSPORT: z.enum(['log', 'smtp', 'http', 'brevo']).default('log'),
  SMTP_URL: z.string().default('smtp://localhost:1025'),
  MAIL_API_URL: z.string().optional(),
  MAIL_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().default('B1Web <no-reply@example.test>'),
  // true = chạy worker outbox (gửi email, dọn dữ liệu) NGAY TRONG tiến trình API – dùng khi host không có service worker riêng.
  // Bỏ trống: development = true (clone về là email chạy luôn), môi trường khác = false.
  RUN_WORKER: z.enum(['true', 'false']).optional(),
  // Bí mật Vercel gắn vào mọi request chuyển tiếp (header x-origin-secret). Đặt ở production để chặn truy cập
  // thẳng vào URL backend. Nhiều khóa ngăn cách bởi dấu phẩy (khi đổi khóa). Bỏ trống = không kiểm tra.
  ORIGIN_SECRETS: z.string().default(''),
  // TẠM THỜI khi deploy: bật GET /api/_debug/proxy để đo TRUST_PROXY (xem docs/BACKEND_PLAN.md mục 19, tuần 8). Đo xong tắt ngay.
  DEBUG_PROXY: z.enum(['true', 'false']).default('false'),
  // Khóa HMAC cho định danh "người đang học" trên Redis (study/live.js) – Redis không lưu id thật của ai.
  // Bỏ trống ở dev/test = dùng khóa đầu của SESSION_SECRETS. Production BẮT BUỘC đặt riêng (≥ 32 ký tự).
  PRESENCE_SECRET: z.string().optional(),
  // Websocket /ws (infra/realtime.js): giới hạn kết nối để chịu tải.
  WS_MAX_CONNECTIONS: z.coerce.number().int().min(1).max(100_000).default(2000),   // mỗi bản sao
  WS_MAX_PER_IP: z.coerce.number().int().min(1).max(10_000).default(50),          // Wi-Fi trường / KTX dùng NAT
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
  if (!process.env.APP_URL) bad('APP_URL', 'Production phải đặt APP_URL (link trong email trỏ về đây)');
  else if (!e.APP_URL.startsWith('https://')) bad('APP_URL', 'APP_URL ở production phải là https');
  if (e.MAIL_TRANSPORT === 'http' && (!e.MAIL_API_URL || !e.MAIL_API_KEY)) bad('MAIL_API_URL', 'MAIL_TRANSPORT=http cần MAIL_API_URL và MAIL_API_KEY');
  if (e.MAIL_TRANSPORT === 'brevo' && !e.MAIL_API_KEY) bad('MAIL_API_KEY', 'MAIL_TRANSPORT=brevo cần MAIL_API_KEY');
  for (const k of list(e.ORIGIN_SECRETS)) {
    if (k.length < 32) { bad('ORIGIN_SECRETS', 'Mỗi khóa trong ORIGIN_SECRETS cần ít nhất 32 ký tự'); break; }
  }
  if (!e.PRESENCE_SECRET || e.PRESENCE_SECRET.length < 32 || PLACEHOLDER_SECRET.test(e.PRESENCE_SECRET)) {
    bad('PRESENCE_SECRET', 'Production phải đặt PRESENCE_SECRET riêng, ngẫu nhiên, ≥ 32 ký tự');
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
  if (e.NODE_ENV === 'production' && !list(e.ORIGIN_SECRETS).length) {
    console.warn('[config] ORIGIN_SECRETS trống ở production: ai cũng gọi thẳng được URL backend (bỏ qua Vercel). Xem docs/DEPLOY.md.');
  }
  if (e.NODE_ENV === 'production' && e.MAIL_TRANSPORT === 'log') {
    console.warn('[config] MAIL_TRANSPORT=log ở production: email KHÔNG được gửi (chỉ ghi tiêu đề ra log). Cấu hình smtp hoặc http.');
  }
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
    PRESENCE_SECRET: e.PRESENCE_SECRET || list(e.SESSION_SECRETS)[0],
    APP_ORIGINS: list(e.APP_ORIGINS),
    ORIGIN_SECRETS: list(e.ORIGIN_SECRETS),
    RUN_MIGRATIONS: e.RUN_MIGRATIONS === 'true',
    DEBUG_PROXY: e.DEBUG_PROXY === 'true',
    RUN_WORKER: e.RUN_WORKER ? e.RUN_WORKER === 'true' : e.NODE_ENV === 'development',
    APP_URL: e.APP_URL.replace(/\/+$/, ''),
    TRUST_PROXY: trustProxy,
    DATABASE_URL_DIRECT: e.DATABASE_URL_DIRECT || null,
  });
}

export const config = load();
