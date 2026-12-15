# Hướng dẫn chi tiết: từ code trên máy đến link chạy thật

| | |
|---|---|
| **Dành cho** | Người phụ trách backend (nhánh `dtm`), phối hợp TV1 (Vercel), TV4 (trang quản trị), Nam (tải khối) |
| **Điểm xuất phát** | Đã áp 3 patch: `backend-tuan7`, `backend-giai-doan-b`, `backend-chuan-bi-deploy` – `npm test` pass |
| **Đích** | Link Vercel chạy thật cho cả lớp; giai đoạn A và B đóng đủ theo `BACKEND_PLAN.md` |
| **Thông tin dịch vụ kiểm tra ngày** | 23/11/2026. Gói miễn phí hay đổi – đọc lại trang của từng dịch vụ trước khi làm |

---

## Mục lục

0. Bản đồ công việc
1. Đưa code lên GitHub, cho CI chạy, chạy thử Docker
2. Chốt đặc tả tải khối với Nam
3. Deploy staging và production
4. Trang quản trị dùng tài khoản admin, xóa `ADMIN_TOKEN`
5. Đo tải bằng k6
6. Rà soát bảo mật (BACKEND_PLAN mục 10.1)
7. Checklist trước khi gửi link cho cả lớp

---

## 0. Bản đồ công việc

| # | Việc | Ai | Thời gian | Cần có trước | Hạn |
|---|---|---|---|---|---|
| 1 | GitHub + CI + Docker | Backend | 0,5 ngày | – | 24/11 |
| 2 | Đặc tả tải khối | Backend + Nam | 1 buổi họp | – | 25/11 |
| 3 | Deploy staging, rồi production | Backend + TV1 | 1,5–2 ngày | Bước 1 | 3/12 |
| 4 | Trang quản trị, xóa `ADMIN_TOKEN` | TV4 + Backend | 1 ngày | Bước 3 (staging) | 6/12 |
| 5 | Đo k6 | Backend | 1 ngày | Bước 1 | tuần 10 |
| 6 | Rà soát bảo mật | Backend + 1 người khác | 0,5 ngày | Bước 3, 4 | tuần 10 |

Mốc 6/12 vừa là mốc tải khối vừa là mốc giai đoạn A, nên **bước 2 phải xong sớm**, và bước 3 làm **staging trước** để TV4 có chỗ thử trang quản trị.

---

## 1. Đưa code lên GitHub, cho CI chạy, chạy thử Docker

### 1.1 Push nhánh

```bash
cd ~/Documents/"học hành"/2026.1/Web/Project
git checkout feature/dtm-chuan-bi-deploy        # nhánh chứa cả 3 patch
git log --oneline -12                            # thấy các commit tuần 7, giai đoạn B, chuẩn bị deploy
git push -u origin feature/dtm-chuan-bi-deploy
```

Nếu nhóm chưa có nhánh `dev`:

```bash
git push origin main:dev                         # tạo dev từ main hiện tại
```

### 1.2 Mở Pull Request

Trên GitHub: **Pull requests → New pull request**, base = `dev`, compare = `feature/dtm-chuan-bi-deploy`. Mô tả mẫu:

```markdown
## Nội dung
- Gia cố trước khi mở cho nhiều người (rate limit, session, cấu hình production, seed không phá dữ liệu)
- CRUD POI, sửa tòa nhà (admin)
- Giai đoạn B: email (outbox + worker), xác thực email, quên/đổi mật khẩu, thiết bị, xóa tài khoản
- Chuẩn bị deploy: chặn truy cập thẳng backend, Cache-Control, Brevo, smoke test, k6

## Thay đổi cần biết
- Quyền admin yêu cầu email đã xác thực (`make-admin -- email --mark-verified` cho máy dev)
- `npm run seed` không ghi đè nữa (dùng `--force`)
- Hợp đồng API mới: xem docs/API.md

## Kiểm tra
- [x] npm test: 87 pass
- [ ] docker build (người review chạy giúp nếu máy có Docker)
```

Gắn **2 người duyệt** (quy tắc BACKEND_PLAN mục 20: PR đụng `modules/auth`, `session.js`, `password.js`), trong đó TV4 duyệt `docs/API.md`.

PR này lớn. Nếu người duyệt thấy khó đọc, đề nghị họ đọc **theo từng commit** (tab *Commits*), mỗi commit một chủ đề.

### 1.3 Đọc kết quả CI

Tab **Checks** của PR → `server-ci`. Bốn bước phải xanh: `npm ci`, `npm test`, `npm audit`, `docker build`.

| CI báo | Nguyên nhân thường gặp | Cách sửa |
|---|---|---|
| `npm ci` lỗi lockfile | `package-lock.json` không khớp `package.json` | Trên máy: `cd server && npm install`, commit lại `package-lock.json` |
| Test lỗi `ECONNREFUSED 5432` | Service Postgres trong CI chưa sẵn sàng | Bấm *Re-run jobs*; lặp lại thì xem log bước *Initialize containers* |
| Test lỗi ở `config.test.js` | Biến môi trường CI lạ | Đọc thông báo; test này tự lọc biến của ứng dụng |
| `npm audit` báo high | Thư viện có lỗ hổng mới công bố | `npm audit` xem gói nào; nâng phiên bản (chọn bản phát hành ≥ 2 tuần) |
| `docker build` lỗi `COPY failed` | Thiếu file do `.dockerignore` | So danh sách `COPY` trong `server/Dockerfile` với `.dockerignore` |

### 1.4 Bảo vệ nhánh trên GitHub

**Settings → Branches → Add branch ruleset** (hoặc *Add rule*) cho `dev` và `main`:

- Require a pull request before merging, **Required approvals: 1** (PR đụng auth: tự giác chờ 2).
- Require status checks to pass: chọn `test` (job của `server-ci`).
- Block force pushes.

**Settings → Code security**: bật *Dependabot alerts*, *Dependabot security updates*, *Secret scanning* và *Push protection*. File `.github/dependabot.yml` đã có sẵn.

### 1.5 Chạy thử Docker (máy có Docker)

```bash
# ở gốc repo
docker build -f server/Dockerfile -t b1-api .
cp server/.env.docker.example server/.env.docker            # PowerShell: Copy-Item ...
docker compose --profile full up --build -d --wait
docker compose ps                                           # postgres, redis, mailpit, api, worker: running/healthy
curl http://localhost:3000/readyz                           # {"ok":true}
docker compose logs worker --tail 20                        # có dòng "[worker] đã bật"
docker compose --profile full down
```

Kiểm tra image không chứa bí mật và không chạy bằng root:

```bash
docker run --rm b1-api sh -c 'whoami; ls -a /app'           # node; không có .env
```

Windows: Docker Desktop phải bật **WSL2 backend**. Lỗi `port is already allocated` → có Postgres/Redis khác đang chạy trên máy, tắt đi hoặc đổi cổng trong `compose.yaml`.

**Xong bước 1 khi:** CI xanh, `docker compose --profile full up` chạy, PR có người duyệt và đã merge vào `dev`.

---

## 2. Chốt đặc tả tải khối với Nam

Backend không viết được `areas`/`rooms` khi chưa có đặc tả, và **migration đã merge thì không được sửa**, nên chốt kỹ một lần. Tạo file `docs/specs/tai-khoi-b1.md`, điền cùng Nam trong một buổi họp ngắn:

```markdown
# Đặc tả tải khối B1

## 1. Danh sách khối
| id | Loại (shell/floor/stair/room_group) | Tầng | Tên hiển thị | File .glb | Tải khi (mở trang / khi lại gần / khi bấm) |
|---|---|---|---|---|---|
| b1-shell | shell | – | Vỏ ngoài B1 | models/buildings/b1/areas/b1-shell.glb | mở trang |
| b1-f1 | floor | 1 | Tầng 1 | ... | ... |
| ... | | | | | |

## 2. Phòng
| id | Thuộc khối | Tên | Loại | Vị trí [x,y,z] | Ghi chú |
|---|---|---|---|---|---|

## 3. Manifest frontend cần
- Trường nào frontend đọc để quyết định tải khối nào? (bbox? khoảng cách? tầng đang xem?)
- Có cần kích thước file (bytes) để hiện tiến độ không?
- Đổi tên file theo hash để cache vĩnh viễn được không? (models/.../b1-f1.<hash8>.glb)

## 4. Thống kê thời gian tải
- Frontend gửi gì: { areaId, ms, bytes? } – gửi khi nào, gửi một lần hay mỗi lần tải?

## 5. Ai làm gì
- Nam: xuất các file .glb theo danh sách trên, đặt đúng thư mục
- Backend: migration areas/rooms, GET /buildings/:id/areas, GET /areas/:id, POST /stats/area-load, script manifest
- Frontend: đọc manifest, tải theo khu vực, dữ liệu tĩnh dự phòng
```

Có đặc tả là phần backend của mốc 6/12 làm được trong 2–3 ngày (khung đề xuất ở `DANH_GIA_VA_KE_HOACH_BACKEND.md`, bước 1.9).

---

## 3. Deploy staging và production

### 3.1 Kiến trúc chọn và lý do

```
Trình duyệt ──► Vercel (b1-soict-3-d.vercel.app)
                  ├─ file tĩnh, model .glb (CDN)
                  └─ /api/* ──(thêm header x-origin-secret)──► Render (Docker, Singapore)
                                                                ├─► Neon Postgres (Singapore)
                                                                ├─► Upstash Redis (Singapore)
                                                                └─► Brevo API (gửi email)
```

| Thành phần | Chọn | Gói miễn phí (kiểm tra 23/11/2026) | Hệ quả phải biết |
|---|---|---|---|
| Frontend + proxy `/api` | **Vercel** (đang dùng) | – | Vercel **cache response của backend theo `Cache-Control`** (mặc định với project tạo từ 6/4/2026). Backend đã đặt `no-store` cho mọi API, trừ nội dung công khai |
| API + worker | **Render**, Docker, Free | 512 MB RAM, 0,1 CPU; **ngủ sau 15 phút** không có request; **chặn cổng SMTP 25/465/587** từ 26/9/2025 | Request đầu sau khi ngủ chờ vài chục giây (ApiClient đã có timeout + dự phòng tĩnh). Không gửi email qua SMTP được → dùng Brevo. Worker chạy trong API (`RUN_WORKER=true`). CPU yếu → đăng nhập chậm (scrypt), phải đo |
| PostgreSQL | **Neon**, Free | Mỗi project 100 CU-giờ/tháng, 1 GB; tự tắt sau 5 phút không dùng, bật lại trong vài trăm ms | Đủ cho đồ án. Dùng 2 project: staging, production. Không dùng Postgres miễn phí của Render vì có **hạn sử dụng** |
| Redis | **Upstash**, Free | 256 MB, **500.000 lệnh/tháng** | Đủ nếu không bật lại session cho nội dung công khai. Theo dõi số lệnh trên dashboard |
| Email | **Brevo**, Free | 300 email/ngày; chỉ cần xác minh **một email người gửi**, không cần tên miền | Resend gói miễn phí chỉ gửi tới chính mình khi chưa có tên miền riêng → không hợp. Gửi từ Gmail qua Brevo dễ vào thư rác: dặn người dùng xem mục Spam |

Tất cả chọn **vùng Singapore**: người dùng ở Việt Nam, và API, Postgres, Redis phải cùng vùng (mỗi truy vấn khác vùng thêm hàng trăm mili giây).

Ghi các lựa chọn này vào `docs/decisions/007-noi-deploy-backend.md` (mẫu ở mục 3.13).

### 3.2 Tạo sẵn các bí mật

Chạy trên máy, **lưu vào trình quản lý mật khẩu hoặc ghi chú riêng tư**, không gửi qua nhóm chat:

```bash
# Mỗi lệnh chạy 2 lần: một cho staging, một cho production
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # SESSION_SECRETS
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # PRESENCE_SECRET
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"         # ORIGIN_SECRET
```

Sáu giá trị: `SESSION_SECRETS`, `PRESENCE_SECRET`, `ORIGIN_SECRET`, mỗi thứ một bản staging và một bản production. **Staging và production không dùng chung bí mật.**

### 3.3 Neon (Postgres)

1. Đăng ký neon.com bằng tài khoản GitHub của nhóm (hoặc của người phụ trách backend, rồi mời người còn lại).
2. **Create project** hai lần:
   - Tên `b1-staging` / `b1-production`.
   - Postgres version: **17** (khớp compose và CI).
   - Region: **AWS Asia Pacific (Singapore)**.
3. Mỗi project → **Connect** → lấy hai chuỗi kết nối:
   - **Pooled connection** (host có `-pooler`) → dùng làm `DATABASE_URL`.
   - **Direct connection** (bỏ chọn *Connection pooling*) → dùng làm `DATABASE_URL_DIRECT`.
   - Cả hai đều có `?sslmode=require` ở cuối – giữ nguyên.
4. Đặt timeout câu lệnh **trên CSDL** (pooler của Neon có thể không nhận tham số `statement_timeout` khi kết nối). Mở **SQL Editor** của từng project:
   ```sql
   ALTER ROLE neondb_owner SET statement_timeout = '10s';   -- đổi neondb_owner nếu tên user khác
   ```
   và trên Render đặt `PG_STATEMENT_TIMEOUT_MS=0`.
5. Chạy migration + nạp nội dung **từ máy bạn** vào từng project:
   ```bash
   cd server
   DATABASE_URL="<DIRECT staging>" npm run migrate
   DATABASE_URL="<DIRECT staging>" npm run seed
   # làm lại với chuỗi DIRECT production
   ```
   Biến đặt ngay trên dòng lệnh **được ưu tiên hơn** file `.env`, nên các biến khác (`REDIS_URL`…) vẫn lấy từ `.env` dev mà không ảnh hưởng. PowerShell: `$env:DATABASE_URL="..."; npm run migrate; Remove-Item Env:DATABASE_URL`.

### 3.4 Upstash (Redis)

1. Đăng ký upstash.com → **Create Database** hai lần: `b1-staging`, `b1-production`.
2. Type **Regional**, Region **ap-southeast-1 (Singapore)**, bật **TLS**.
3. Mục **Connect** → chọn **Node / node-redis** → chép chuỗi dạng `rediss://default:<mật-khẩu>@<host>.upstash.io:6379` → `REDIS_URL`.
4. Để mặc định *Eviction* **tắt**: đầy bộ nhớ thì báo lỗi rõ ràng, thay vì âm thầm xóa session của người dùng.

### 3.5 Brevo (email)

1. Tạo một Gmail riêng cho nhóm (ví dụ `b1web.soict@gmail.com`) – không dùng Gmail cá nhân.
2. Đăng ký brevo.com bằng Gmail đó.
3. **Senders, domains & dedicated IPs → Senders → Add a sender**: nhập Gmail của nhóm, bấm link xác minh trong thư.
4. **SMTP & API → API Keys → Generate a new API key**, tên `b1-staging` / `b1-production` (hai khóa riêng). Chép ngay – chỉ hiện một lần.
5. Biến môi trường:
   ```
   MAIL_TRANSPORT=brevo
   MAIL_API_KEY=<khóa API>
   MAIL_FROM=B1Web <b1web.soict@gmail.com>
   ```

### 3.6 Render (API)

Làm **staging trước**, kiểm tra xong mới làm production.

1. Đăng ký render.com bằng GitHub, cho phép truy cập repo `B1-Soict-3D`.
2. **New → Web Service** → chọn repo.
3. Cấu hình:

| Mục | Staging | Production |
|---|---|---|
| Name | `b1-api-staging` | `b1-api` |
| Branch | `dev` | `main` |
| Region | Singapore | Singapore |
| Language / Runtime | Docker | Docker |
| Dockerfile Path | `server/Dockerfile` | `server/Dockerfile` |
| Docker Build Context Directory | `.` (gốc repo) | `.` |
| Instance Type | Free | Free (nâng Starter nếu đo thấy đăng nhập quá chậm, mục 3.14) |
| Health Check Path | `/readyz` | `/readyz` |
| Auto-Deploy | On Commit | On Commit |

4. **Environment** (không đặt `PORT`, Render tự đặt):

| Biến | Staging | Production |
|---|---|---|
| `NODE_ENV` | `production` | `production` |
| `DATABASE_URL` | Neon staging, **pooled** | Neon production, **pooled** |
| `DATABASE_URL_DIRECT` | Neon staging, **direct** | Neon production, **direct** |
| `PG_POOL_MAX` | `5` | `5` |
| `PG_STATEMENT_TIMEOUT_MS` | `0` (đã đặt bằng `ALTER ROLE`) | `0` |
| `REDIS_URL` | Upstash staging | Upstash production |
| `SESSION_SECRETS` | bí mật staging | bí mật production |
| `ORIGIN_SECRETS` | `ORIGIN_SECRET` staging | `ORIGIN_SECRET` production |
| `PRESENCE_SECRET` | bí mật staging | bí mật production |
| `APP_ORIGINS` | `https://b1-soict-3-d-*.vercel.app` | `https://b1-soict-3-d.vercel.app` |
| `APP_URL` | URL preview cố định của nhánh `dev` (mục 3.8) | `https://b1-soict-3-d.vercel.app` |
| `TRUST_PROXY` | `2` (tạm, đo lại ở mục 3.9) | `2` (tạm) |
| `RUN_MIGRATIONS` | `true` | `true` |
| `RUN_WORKER` | `true` | `true` |
| `MAIL_TRANSPORT` | `brevo` | `brevo` |
| `MAIL_API_KEY` | khóa Brevo staging | khóa Brevo production |
| `MAIL_FROM` | `B1Web <b1web.soict@gmail.com>` | như staging |
| `UV_THREADPOOL_SIZE` | `4` | `4` |
| `LOG_LEVEL` | `info` | `info` |
| `DEBUG_PROXY` | `true` (chỉ trong lúc đo, mục 3.9) | `false` |

**Websocket (`/ws`, xem `docs/decisions/008`):** rewrite của Vercel không chuyển tiếp websocket, nên frontend nối thẳng
URL Render. Đặt biến build `VITE_WS_URL=wss://<tên service>.onrender.com` cho project Vercel (staging / production tương ứng).
`APP_ORIGINS` đã đủ cho bắt tay (server kiểm tra header `Origin`). Không cần mở thêm cổng: websocket dùng chung cổng HTTP.

`RUN_MIGRATIONS=true` an toàn vì migration dùng `DATABASE_URL_DIRECT` và có `pg_advisory_lock`.

5. **Create Web Service**. Mở tab **Logs**, chờ đến dòng `API chạy ở ...` và `[worker] đã bật`. Kiểm tra:
   ```bash
   curl https://b1-api-staging.onrender.com/readyz          # {"ok":true}
   curl https://b1-api-staging.onrender.com/api/campus      # 403 DIRECT_ACCESS_FORBIDDEN – đúng, vì gọi thẳng
   ```
   Log có dòng `Cấu hình môi trường không hợp lệ` → đọc từng dòng, sửa biến tương ứng (chốt chặn production đang làm đúng việc).

### 3.7 Admin đầu tiên

Làm sau mục 3.8 (cần web chạy để đăng ký và nhận email):

1. Đăng ký tài khoản trên trang web (staging/production) bằng email thật của người phụ trách.
2. Mở thư xác thực (xem cả mục Spam), bấm link → trên trang, `emailVerified` thành `true`.
   - Nếu frontend chưa xử lý `#verify=` (việc của TV4): chép token sau `#verify=` trong link rồi gọi
     ```bash
     curl -X POST https://b1-soict-3-d.vercel.app/api/auth/verify-email \
       -H 'Origin: https://b1-soict-3-d.vercel.app' -H 'Content-Type: application/json' \
       -d '{"token":"<token>"}'
     ```
3. Cấp quyền từ máy:
   ```bash
   cd server
   DATABASE_URL="<DIRECT production>" npm run make-admin -- email@cua-ban.com
   ```

### 3.8 Vercel

1. Chép mẫu và điền host thật:
   ```bash
   cp web/vercel.example.json web/vercel.json
   ```
   Sửa `THAY-BANG-HOST-PRODUCTION` → `b1-api` (host Render production), `THAY-BANG-HOST-STAGING` → `b1-api-staging`.
   Quy tắc thứ nhất chỉ áp dụng cho đúng tên miền production (`"has": [{ "type": "host", ... }]`); mọi tên miền khác (Preview của từng PR, nhánh `dev`) đi quy tắc thứ hai → **staging**. Nhờ vậy Preview không bao giờ ghi vào CSDL thật.
2. Vercel → Project → **Settings → Environment Variables**:
   - `ORIGIN_SECRET` = `ORIGIN_SECRET` production, chỉ tick **Production**.
   - `ORIGIN_SECRET` = `ORIGIN_SECRET` staging, chỉ tick **Preview**.
3. URL cố định của nhánh `dev`: Vercel tạo dạng `b1-soict-3-d-git-dev-<team>.vercel.app` (xem ở tab *Deployments*). Dùng URL này cho `APP_URL` của staging. Nó khớp mẫu `https://b1-soict-3-d-*.vercel.app` trong `APP_ORIGINS`.
4. Commit `web/vercel.json` vào `dev`, chờ Vercel deploy Preview.
5. **Không** đặt `VITE_API_URL` ở bất kỳ môi trường nào.

**Kiểm chứng `vercel.json` hoạt động đúng** (cú pháp `routes` + `has` + `transforms` theo tài liệu Vercel hiện hành; nếu Vercel báo lỗi cấu hình khi deploy, đọc lại trang *Rewrites → Restricting your origin to Vercel traffic*):

```bash
curl -s https://<url-preview-dev>/api/campus            # 200, dữ liệu B1 → Vercel gắn đúng secret, trỏ đúng staging
curl -s https://b1-soict-3-d.vercel.app/api/campus      # 200 (sau khi production đã deploy)
```

Nếu nhận `403 DIRECT_ACCESS_FORBIDDEN` qua Vercel: biến `ORIGIN_SECRET` chưa đúng môi trường, hoặc chưa redeploy sau khi thêm biến.

### 3.9 Đo `TRUST_PROXY`

Mục tiêu: `req.ip` đúng IP thật của người dùng (rate limit theo IP mới đúng) và `secure: true` (cookie `Secure` mới được đặt).

1. Staging đang có `DEBUG_PROXY=true`.
2. Dùng **điện thoại tắt Wi-Fi, bật 4G**, mở `https://<url-preview-dev>/api/_debug/proxy`.
3. Cũng trên điện thoại, tra IP bằng một trang "what is my IP".
4. So sánh:

| Thấy | Nghĩa là | Làm |
|---|---|---|
| `ip` = IP điện thoại, `secure: true` | Đúng | Giữ `TRUST_PROXY` |
| `ip` là IP lạ (của Vercel hoặc Render), `ips` có IP điện thoại | Tin quá ít lớp proxy | Tăng `TRUST_PROXY` thêm 1, đo lại |
| `ip` khác IP điện thoại và `ips` không có IP điện thoại | Vercel không chuyển `x-forwarded-for` như mong đợi | Xem `forwardedHeaderNames`; gửi kết quả cho người review |
| `secure: false` | Thiếu lớp proxy | Tăng `TRUST_PROXY` |

Không tăng quá mức cần thiết. Vì backend đã chặn mọi request không qua Vercel (`ORIGIN_SECRETS`), không ai tự chèn `X-Forwarded-For` được nữa.

5. Đặt cùng giá trị cho production. Đặt `DEBUG_PROXY=false` ở **cả hai**. Ghi giá trị và cách đo vào ADR 007.

### 3.10 Smoke test

```bash
# Staging: đầy đủ (tạo một tài khoản thử)
node deploy/smoke.mjs https://<url-preview-dev> --full --backend=https://b1-api-staging.onrender.com

# Production: chỉ đọc, không tạo tài khoản rác
node deploy/smoke.mjs https://b1-soict-3-d.vercel.app --backend=https://b1-api.onrender.com
```

Mọi dòng phải `✔`. Chạy lại sau **mỗi lần deploy**.

### 3.11 Kiểm tra bằng trình duyệt

Trên `https://b1-soict-3-d.vercel.app`:

1. DevTools → **Application → Cookies**: sau khi đăng nhập có `sid`, cột *HttpOnly* ✓, *Secure* ✓, *SameSite* `Lax`, *Domain* là `b1-soict-3-d.vercel.app`.
2. Đóng hẳn trình duyệt, mở lại → vẫn đăng nhập (mốc giai đoạn A).
3. DevTools → **Network** → `/api/auth/me` → *Response Headers* có `cache-control: no-store`.
4. Đăng ký bằng một email khác → thư xác thực đến (xem cả Spam).

### 3.12 Giữ backend thức (tùy chọn)

Render Free ngủ sau 15 phút. Request đầu tiên chờ vài chục giây; frontend đã có timeout 4,5 giây rồi dùng dữ liệu tĩnh, nên trang vẫn mở được, chỉ chưa có nút đăng nhập ngay.

- **Trước buổi demo 5 phút:** mở `https://b1-api.onrender.com/healthz` để đánh thức.
- **Muốn luôn thức:** dịch vụ giám sát miễn phí gọi `/healthz` mỗi 10 phút. Chỉ làm cho **production**: Render tính giờ chạy miễn phí cho cả workspace, hai service thức 24/7 có thể vượt hạn mức. Đọc điều khoản của Render trước khi dùng.
- **Neon** tự tắt sau 5 phút và bật lại trong vài trăm ms – không cần làm gì.

### 3.13 ADR 007

`docs/decisions/007-noi-deploy-backend.md`:

```markdown
# 007 – Nơi deploy backend

Ngày: <dd/mm/2026>. Thông tin gói miễn phí kiểm tra ngày: <dd/mm/2026>.

## Quyết định
API + worker: Render (Docker, Free, Singapore). Postgres: Neon Free (Singapore, Postgres 17).
Redis: Upstash Free (Singapore). Email: Brevo (API HTTP). Proxy: Vercel routes + header x-origin-secret.

## Lý do
- ...

## Giới hạn đã biết và cách xử lý
- Render ngủ sau 15 phút → ApiClient timeout + dữ liệu tĩnh; đánh thức trước demo
- Render chặn SMTP → Brevo API
- Upstash 500.000 lệnh/tháng → session chỉ chạy cho route cần; theo dõi dashboard
- Login trên 0,1 CPU: p95 = ... ms (đo ngày ...)

## Thông số đã đo
- TRUST_PROXY = ..., đo bằng /api/_debug/proxy từ 4G ngày ...

## Hai môi trường
- Production: nhánh main, tên miền b1-soict-3-d.vercel.app, CSDL b1-production
- Staging: nhánh dev + mọi Preview, CSDL b1-staging
```

### 3.14 Sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
|---|---|---|
| Đăng nhập trả 200 nhưng `/me` vẫn 401 | Cookie `Secure` không được đặt vì `req.secure` sai | Mục 3.9 |
| Mọi request ghi bị `403 BAD_ORIGIN` | `APP_ORIGINS` không khớp tên miền đang mở | Sửa `APP_ORIGINS` trên Render |
| Qua Vercel bị `403 DIRECT_ACCESS_FORBIDDEN` | `ORIGIN_SECRET` trên Vercel khác `ORIGIN_SECRETS` trên Render, hoặc chưa redeploy | So hai giá trị; redeploy Vercel |
| Cả lớp bị `429` cùng lúc | `req.ip` là IP của proxy → mọi người chung một bộ đếm | Mục 3.9 |
| Không nhận được email | Brevo sai khóa / người gửi chưa xác minh; thư vào Spam | Render Logs tìm `[outbox] việc lỗi`; bảng `outbox` cột `last_error` |
| `too many connections` | `PG_POOL_MAX` lớn | Giữ 5 |
| Upstash báo gần hết lệnh | Lượng truy cập lớn, hoặc ai đó chạy k6 vào production | Không chạy k6 vào production; cân nhắc tắt `rolling` (DANH_GIA... bước 1.3) |
| Đăng nhập mất 2–3 giây | scrypt trên 0,1 CPU | Đo bằng smoke `--full`; nếu không chấp nhận được, nâng Starter trong tuần demo |
| Server không khởi động, log `Cấu hình môi trường không hợp lệ` | Chốt chặn production | Đọc từng dòng, sửa biến |
| Admin sửa POI mà người xem chưa thấy | CDN cache nội dung công khai | Chờ tối đa ~90 giây (đã chủ ý) |

**Xong bước 3 khi:** smoke test staging (`--full`) và production đều `✔`; mục 3.11 đạt; ADR 007 đã merge.

---

## 4. Trang quản trị dùng tài khoản admin, xóa `ADMIN_TOKEN`

### 4.1 Trang quản trị `/admin/`

Hợp đồng đầy đủ ở `docs/API.md`. Những điểm phải làm đúng:

1. **Đăng nhập:** form gọi `ctx.api.login()` (hoặc `fetch('/api/auth/login', { method:'POST', headers:{'Content-Type':'application/json'}, body })`). Sau đó gọi `GET /api/auth/me`:
   - `role !== 'admin'` → hiện "Tài khoản không có quyền quản trị".
   - API 👑 trả `403 EMAIL_NOT_VERIFIED` → hiện "Cần xác thực email" + nút gọi `POST /api/auth/verify-email/resend`.
2. **Danh sách POI:** `GET /api/buildings/b1` → `pois`.
3. **Thêm/sửa/xóa:** `POST /api/pois`, `PUT /api/pois/:id`, `DELETE /api/pois/:id`. Sau khi thành công, **cập nhật bảng từ chính response** (`{ poi }`), không gọi lại GET (GET được CDN cache tới ~90 giây).
4. **Lỗi:** hiện `res.data.error`; lỗi `400 VALIDATION` có `fields[]` → hiện cạnh từng ô.
5. **Góp ý:** `GET /api/feedback`, nút xóa → `DELETE /api/feedback/:id`. **Mọi nội dung hiển thị bằng `textContent`**, không bao giờ `innerHTML` (góp ý do người lạ gửi).
6. **Không lưu gì trong `localStorage`/`sessionStorage`**; bỏ hẳn ô nhập token.
7. **Kiểm duyệt:** tab Kiểm duyệt đọc `GET /api/reports?status=open|actioned|dismissed`; xem bản xem trước, số báo cáo, lý do và ghi chú. Xác nhận trước khi gọi `POST /api/reports/resolve` với `hide`/`restore`/`delete`/`dismiss`. Log và `resolved_by` dùng UUID tài khoản admin.

Thử trên máy (proxy Vite) trước, rồi trên URL Preview (staging).

### 4.2 Cấp quyền và chuyển sang tài khoản

Code đã bỏ nhánh `ADMIN_TOKEN`, cấu hình và cảnh báo cũ. Không dùng patch `xoa-admin-token.patch` nữa. Triển khai frontend và backend cùng phiên bản; trước khi deploy cần có ít nhất một tài khoản admin đã xác thực theo mục 3.7.

1. Đăng ký trên trang chính và mở thư xác thực. Dùng `npm run make-admin -- email@cua-ban.com` trong `server/`, kết nối đúng CSDL đích. Ở local có thể thêm `--mark-verified`; cờ này bị chặn ở production.
2. Mở `/admin/`, đăng nhập bằng email/mật khẩu. Kiểm tra cả thêm/sửa/xóa POI, Góp ý và Kiểm duyệt. Reload vẫn giữ session; đăng xuất xong API quản trị phải trả `401`.
3. Xóa biến `ADMIN_TOKEN` cũ nếu còn trong `server/.env`, `.env.test` và Render. Server không đọc biến này nữa; Bearer không cấp quyền.
4. Chạy `cd server` rồi `npm test` và `cd ../web` rồi `npm test`, `npm run build`; thử trên Preview/staging trước khi đưa vào production.

Test trình duyệt local: `web/tests/admin.browser.js` dùng API giả. `web/tests/admin.local.browser.js` dùng API thật trên **tour_test/Redis DB 1**, Vite `:5173` và API `:3000`; tạo/dọn fixture bằng `node --env-file-if-exists=.env.test tests/admin-fixture.js setup` / `cleanup` trong `server/`. Chạy bằng `playwright-cli run-code --filename=<file-test>`, không chạy cùng lúc với `npm test` vì suite reset dữ liệu test.

**Xong bước 4 khi:** trên link production, tài khoản admin thêm/sửa/xóa được POI; `ADMIN_TOKEN` không còn trong code.

---

## 5. Đo tải bằng k6

**Chỉ trên máy mình. Không chạy vào staging hay production** (staging chạy `NODE_ENV=production` nên không nới được rate limit; chạy vào sẽ chỉ đo được lỗi `429` và tốn hạn mức Upstash/Neon).

### 5.1 Chuẩn bị

```bash
# Cài k6: Linux – gói .deb trên trang k6; Windows – winget install k6
k6 version
docker compose up -d --wait
cd server
npm run seed-load-users -- 200
```

Ghi lại cấu hình máy đo: CPU (`lscpu` / Task Manager), RAM.

### 5.2 Lần 1 – một bản sao

```bash
# Cửa sổ 1
cd server && RATE_LIMIT_SCALE=1000 RUN_WORKER=false npm start
# Cửa sổ 2 (gốc repo)
k6 run -e BASE=http://localhost:3000 deploy/k6/content-load.js | tee k6-lan1-content.txt
k6 run -e BASE=http://localhost:3000 deploy/k6/auth-load.js    | tee k6-lan1-auth.txt
```

PowerShell đặt biến: `$env:RATE_LIMIT_SCALE=1000; $env:RUN_WORKER='false'; npm start`.

### 5.3 Lần 2 – hai bản sao sau bộ cân bằng tải

```bash
# Cửa sổ 1 và 2: hai bản sao
cd server && RATE_LIMIT_SCALE=1000 RUN_WORKER=false PORT=3001 npm start
cd server && RATE_LIMIT_SCALE=1000 RUN_WORKER=false PORT=3002 npm start
# Cửa sổ 3: bộ cân bằng tải round-robin (Node thuần, chỉ để đo)
node deploy/k6/lb.mjs 3000 3001 3002
# Cửa sổ 4
k6 run -e BASE=http://localhost:3000 deploy/k6/auth-load.js | tee k6-lan2-auth.txt
```

Tắt `lb.mjs` bằng Ctrl+C: nó in số request mỗi bản sao (phải gần bằng nhau). Đăng nhập ở bản sao này, gọi `/me` ở bản sao kia vẫn `200` – đây là **bằng chứng server không giữ trạng thái**, nên đưa vào báo cáo.

### 5.4 Lần 3 – hai bản sao, thread pool 8

Như lần 2, thêm `UV_THREADPOOL_SIZE=8` cho hai bản sao.

### 5.5 Đọc kết quả

Trong mỗi file kết quả, lấy:

- `http_req_duration{name:login}` → `p(95)`, `p(99)`
- `http_req_duration{name:me}` → `p(95)`
- `http_req_duration{name:building}` → `p(95)` (file content)
- `http_reqs` → số request/giây
- `http_req_failed` → tỉ lệ lỗi

Điền bảng trong `deploy/k6/README.md`. Nhận xét gợi ý cho báo cáo: đăng nhập bị chặn bởi CPU (scrypt) nên tăng bản sao hoặc thread pool cải thiện `login`; `me` và nội dung gần như không đổi vì vốn đã nhẹ.

---

## 6. Rà soát bảo mật (BACKEND_PLAN mục 10.1)

Hai người làm: một người chạy lệnh, một người đánh dấu. Dùng staging (`S=https://<url-preview-dev>`, `O="Origin: $S"`).

| # | Mục | Cách kiểm tra | Kết quả đúng |
|---|---|---|---|
| 1 | Mật khẩu chỉ lưu dạng băm | Neon SQL Editor: `SELECT password_hash FROM users LIMIT 3;` | Dạng `scrypt$32768$8$3$...` |
| 2 | Quy tắc mật khẩu | Đăng ký với mật khẩu 9 ký tự; với mật khẩu = email | `400 VALIDATION` |
| 3 | Chống dò mật khẩu | 6 lần đăng nhập sai liên tiếp cùng email | Lần 6: `429 RATE_LIMITED` |
| 4 | Không lộ thông tin | Sai mật khẩu vs email không tồn tại; `password/forgot` email có/không có | Cùng mã, cùng nội dung |
| 5 | Session fixation | Ghi `sid` trước và sau đăng nhập (DevTools) | Khác nhau |
| 6 | Cookie | Mục 3.11 | `HttpOnly`, `Secure`, `SameSite=Lax`, tên `sid` |
| 7 | CSRF | `curl -X POST $S/api/feedback -H 'Origin: https://xau.example' -H 'Content-Type: application/json' -d '{"message":"x"}'` | `403 BAD_ORIGIN` |
| 7b | Chỉ JSON | Như trên với `-H "$O" -H 'Content-Type: text/plain'` | `415` |
| 8 | Token trong email | Bấm link xác thực 2 lần; Neon: `SELECT token_hash FROM auth_tokens LIMIT 1` | Lần 2: `400`; chỉ thấy chuỗi hex 64 ký tự |
| 9 | Log không lộ dữ liệu nhạy cảm | Render Logs, tìm `password`, `cookie` | Chỉ thấy `[đã che]` |
| 10 | Bí mật | `git log -p \| grep -iE "SESSION_SECRETS=.{20,}\|rediss://\|neon.tech"` | Không có bí mật thật; Secret scanning của GitHub không cảnh báo |
| 11 | Header | `curl -sI $S/api/campus` | Có `strict-transport-security`, `x-content-type-options`; không có `x-powered-by` |
| 12 | Giới hạn kích thước | `head -c 30000 /dev/zero \| tr '\0' a \| curl -s -X POST $S/api/feedback -H "$O" -H 'Content-Type: application/json' --data-binary @-` | `413` hoặc `400` |
| 13 | Phụ thuộc | Tab Security của GitHub; `npm audit --omit=dev` | Không có cảnh báo high |
| 14 | Dữ liệu cá nhân | Xóa một tài khoản thử; Neon: `SELECT * FROM login_events WHERE email='<email đó>'` | Không còn dòng nào; có trang chính sách dữ liệu (TV4) |
| + | Truy cập thẳng backend | `curl -s -o /dev/null -w '%{http_code}' https://b1-api-staging.onrender.com/api/campus` | `403` |
| + | Không cache dữ liệu riêng | Mục 3.11, bước 3 | `no-store` |

Ghi kết quả (ngày, người kiểm tra, pass/fail) thành một bảng trong `docs/meetings/` hoặc phụ lục báo cáo.

---

## 7. Checklist trước khi gửi link cho cả lớp

- [ ] CI xanh trên `main`; branch protection bật.
- [ ] Smoke test production `✔` (chạy lại ngay trước buổi demo).
- [ ] Đăng ký → đóng trình duyệt → mở lại vẫn đăng nhập.
- [ ] Email xác thực và đặt lại mật khẩu đến được hộp thư (đã dặn người dùng xem Spam).
- [ ] `TRUST_PROXY` đã đo; `DEBUG_PROXY=false` ở cả hai môi trường.
- [ ] Gọi thẳng backend bị `403`; qua Vercel bình thường.
- [ ] Admin quản lý được POI trên production; `ADMIN_TOKEN` đã xóa.
- [ ] Bảng rà soát bảo mật mục 6 đã điền, không còn mục fail.
- [ ] Đã `pg_dump` bản sao lưu production mới nhất (dùng chuỗi DIRECT; xem DANH_GIA... bước 2.10).
- [ ] Đánh thức backend 5 phút trước giờ demo.
- [ ] Không ai chạy k6 vào staging/production.
