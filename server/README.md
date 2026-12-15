# server/ – backend (Node.js + Express 5 + PostgreSQL + Redis)

Kế hoạch đầy đủ: `docs/BACKEND_PLAN.md`. Hợp đồng API: `docs/API.md`.

```
src/
  index.js            khởi động: nối Redis, (tùy chọn) chạy migration, listen, tắt êm khi SIGTERM
  app.js              tạo app Express: healthz/readyz, log, helmet, chống CSRF, session, các module
  config.js           đọc + kiểm tra biến môi trường bằng zod – thiếu là dừng ngay
  infra/              DÙNG CHUNG – kết nối ra ngoài: db (pool pg, tx), migrate, redis, logger
  middleware/         DÙNG CHUNG: session, sameOrigin, rateLimit, requireAuth, requireRole, errorHandler
  shared/             DÙNG CHUNG – hàm thuần: password (scrypt), schemas (zod), errors (AppError)
  modules/<ten>/      MODULE CHỨC NĂNG – không import lẫn nhau
    auth/             routes · service · repository · schemas  ← khuôn 3 tầng cho module mới
    campus/ buildings/ pois/ feedback/ stats/                  ← module cũ, đã chuyển sang Postgres
  db/seed.js          nạp nội dung từ web/public/data (CONTENT_DIR)
migrations/           0001_init.sql, 0002_auth.sql … – KHÔNG sửa file đã merge, viết file mới
scripts/make-admin.js cấp quyền admin cho một tài khoản đã đăng ký
tests/
  unit/               không cần CSDL: npm run test:unit
  integration/        Postgres + Redis thật từ docker compose
  helpers.js          dựng server test + "hũ cookie" giả lập trình duyệt
```

## Chạy
```bash
docker compose up -d          # ở thư mục gốc repo: postgres, redis, mailpit
cd server
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm install
npm run seed                  # chạy migration + nạp nội dung (CHỈ khi CSDL chưa có nội dung)
npm run seed -- --force       # ghi đè nội dung bằng JSON – mất các thay đổi admin đã làm trên web
npm run export-content        # chiều ngược: CSDL -> web/public/data (sau khi admin sửa POI)
npm run dev                   # http://localhost:3000/readyz
npm run make-admin -- email@cua-ban.com   # tài khoản phải xác thực email trước (máy dev: thêm --mark-verified)
npm run check-names            # chỉ đọc: liệt kê id, tên vi phạm và lý do để admin xem; không sửa tên
```

## Trang quản trị
Trang quản trị local: chạy frontend trong `web/`, mở `http://localhost:5173/admin/`, đăng nhập bằng tài khoản admin đã xác thực. Có quản lý POI, góp ý, kiểm duyệt báo cáo và thống kê; không còn ô nhập token. Dùng `make-admin` ở trên để cấp quyền, không cấp quyền qua API đăng ký. Khi deploy, chuyển cả frontend/backend cùng phiên bản; xem `docs/DEPLOY.md` mục 3.7 và 4.

## Email và worker
- `npm run dev` ở máy dev tự chạy worker trong cùng tiến trình (gửi email, dọn dữ liệu mỗi giờ).
  Tắt bằng `RUN_WORKER=false` rồi chạy riêng `npm run worker`.
- `MAIL_TRANSPORT=smtp` + `docker compose up -d` → xem thư tại http://localhost:8025 (Mailpit).
  `MAIL_TRANSPORT=log` → không gửi, in nội dung thư (kèm link) ra log server.
- Đo tải: `deploy/k6/README.md`.

## Test

Password queue mặc định nhận 2 việc đang chạy + 20 chờ cho mỗi tiến trình, tối đa 8 giây chờ. Ba biến `PASSWORD_MAX_CONCURRENT`, `PASSWORD_MAX_QUEUE` (có thể đặt 0), `PASSWORD_MAX_WAIT_MS` được kiểm tra trong `config.js`. Quá tải trả `503 BUSY`, `Retry-After: 5`; việc đang băm không bị hủy. Đo burst trước/sau: xem `deploy/k6/README.md`.
```bash
cp .env.test.example .env.test
npm test                      # unit + integration (cần docker compose up -d)
npm run test:unit             # chỉ unit, không cần Docker
```
Đã có volume Postgres từ trước khi thêm `deploy/postgres/init` thì CSDL `tour_test` chưa tồn tại:
chạy `docker compose down -v && docker compose up -d` (xóa dữ liệu dev) hoặc
`docker compose exec postgres createdb -U tour tour_test`.

## Thêm một module mới
1. Sửa `docs/API.md` trước (PR có người frontend duyệt).
2. Bảng mới → file `migrations/NNNN_ten.sql` mới.
3. Tạo `modules/<ten>/` theo khuôn `auth/`: `schemas.js` (zod) → `routes.js` → `service.js` → `repository.js`.
4. Gắn vào `app.js`. Viết test trong `tests/integration/`.
