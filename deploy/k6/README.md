# Đo tải bằng k6

**Chỉ chạy trên máy mình hoặc môi trường staging. Không bao giờ chạy vào production**
(gói miễn phí có thể hết hạn mức hoặc bị khóa, và dữ liệu thật bị lẫn dữ liệu test).

## Chuẩn bị

```bash
docker compose up -d --wait               # ở gốc repo
cd server
npm run seed-load-users -- 200            # tài khoản load+1..200@example.test
RATE_LIMIT_SCALE=1000 npm start           # mọi người dùng ảo chung một IP → phải nới rate limit
```

`RATE_LIMIT_SCALE` > 1 bị server **từ chối** khi `NODE_ENV=production`.

## Chạy

```bash
k6 run -e BASE=http://localhost:3000 deploy/k6/content-load.js   # người xem, không đăng nhập
k6 run -e BASE=http://localhost:3000 deploy/k6/auth-load.js      # đăng nhập + /me
```

## Ghi kết quả cho báo cáo (BACKEND_PLAN mục 11.2)

| Lần | Cấu hình | p95 login | p95 me | p95 building | req/s | Lỗi |
|---|---|---|---|---|---|---|
| 1 | 1 bản sao, `UV_THREADPOOL_SIZE=4` | | | | | |
| 2 | 2 bản sao (`docker compose --profile full up --scale api=2` + bộ cân bằng tải) | | | | | |
| 3 | 2 bản sao, `UV_THREADPOOL_SIZE=8` | | | | | |

Ghi kèm cấu hình máy (CPU, RAM) – con số chỉ có nghĩa khi biết đo trên máy nào.
