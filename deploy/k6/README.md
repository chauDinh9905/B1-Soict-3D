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

### Burst đăng nhập để kiểm tra password queue

Dùng `auth-load.js` có sẵn với `AUTH_BURST=40`: 40 VU, mỗi VU đăng nhập một lần, không chạy vòng `/me`. Cấu hình stages mặc định vẫn giữ nguyên khi không đặt biến này.

```bash
k6 run -e BASE=http://localhost:3000 -e USERS=40 -e AUTH_BURST=40 deploy/k6/auth-load.js
```

Trong chế độ burst, `503` chỉ được tính là phản hồi quá tải hợp lệ khi body có `code=BUSY` và `Retry-After: 5`; threshold `checks=100%` làm k6 thất bại nếu sai hợp đồng này. Xem cả `checks`, `login_busy` và `login_accepted_duration`; **không diễn giải `http_req_failed=0` là mọi người đều đăng nhập được**. Số liệu `/me` bằng 0 trong chế độ này không phải phép đo độ trễ `/me`.

Đo local ngày 10/12/2026, mỗi cấu hình một burst: Windows, Node 26.13.0, i5-8365U (4 core/8 luồng), RAM 15,8 GiB, `UV_THREADPOOL_SIZE=4`, Postgres 17/Redis 7 trong Docker, k6 Docker; DB `tour_test`, Redis DB 1, worker tắt, `RATE_LIMIT_SCALE=1000`, tài khoản từ `seed-load-users`. Đây là phép đo trên máy dev, không đại diện Render 0,1 CPU.

| Cấu hình | HTTP 200 | 503 BUSY | p95 mọi request login | p95 login thành công |
|---|---:|---:|---:|---:|
| Trước, chưa có hàng đợi | 40 | 0 | 4,39 s | 4,39 s |
| Sau, 2 chạy / 20 chờ / tối đa 8 s | 22 | 18 | 5,11 s | 5,51 s |

Mục tiêu là giới hạn CPU và lượng việc chờ, không tăng tốc băm. Không kết luận queue cải thiện p95 từ phép đo này: kết quả sau có ít request thành công hơn và p95 thành công cao hơn. Request được nhận vẫn hoàn tất; 18 request vượt tải bị từ chối sớm, không trả lỗi giả là sai mật khẩu.

| Lần | Cấu hình | p95 login | p95 me | p95 building | req/s | Lỗi |
|---|---|---|---|---|---|---|
| 1 | 1 bản sao, `UV_THREADPOOL_SIZE=4` | | | | | |
| 2 | 2 bản sao (`docker compose --profile full up --scale api=2` + bộ cân bằng tải) | | | | | |
| 3 | 2 bản sao, `UV_THREADPOOL_SIZE=8` | | | | | |

Ghi kèm cấu hình máy (CPU, RAM) – con số chỉ có nghĩa khi biết đo trên máy nào.
