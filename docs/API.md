# Hợp đồng API (frontend ↔ backend)

Gốc: `/api`. Dữ liệu JSON, UTF-8. Lỗi luôn có dạng `{ "error": "thông báo cho người dùng", "code": "MA_LOI" }` – frontend so `code`, không so chuỗi thông báo.
Lỗi kiểm tra đầu vào (`400 VALIDATION`) có thêm `fields: [{ path, message }]`.

🔐 = cần đăng nhập (cookie `sid`). 👑 = cần vai trò `admin`. Thiếu đăng nhập → `401 UNAUTHENTICATED`; sai vai trò → `403 FORBIDDEN`.
API 👑 chỉ nhận session của tài khoản admin đã xác thực email. Header Bearer cũ không còn tác dụng; không có session hợp lệ thì trả `401`, admin chưa xác thực trả `403 EMAIL_NOT_VERIFIED`.

Mọi request **ghi dữ liệu** (khác GET) phải có header `Origin` thuộc danh sách `APP_ORIGINS` (`403 BAD_ORIGIN`), và nếu có body thì là JSON (`415`). Trình duyệt tự gửi `Origin`; công cụ như curl/k6 phải tự thêm.

Mọi chuỗi trả về (tiêu đề, nội dung POI, góp ý…) là **văn bản thuần**. Frontend hiển thị bằng `textContent`, **không** dùng `innerHTML` (góp ý do người lạ gửi → chống XSS vào trang quản trị).

**Quy tắc:** muốn đổi hình dạng dữ liệu → sửa file này trong Pull Request trước, cả frontend lẫn backend đồng ý rồi mới code.
Mọi response `/api` mặc định có `Cache-Control: no-store` (Vercel CDN không được giữ dữ liệu riêng của ai).
`GET /campus`, `GET /buildings/:id` (và `/areas` về sau) **không** chạy session: không bao giờ có `Set-Cookie`, trả `Cache-Control: public, max-age=30, stale-while-revalidate=60` + `ETag`. Vercel CDN cache theo header này, nên sau khi admin sửa, người xem thấy thay đổi trong tối đa khoảng 90 giây. Trang quản trị cập nhật bảng POI từ **chính response** của `POST/PUT/DELETE /pois` (không gọi lại GET để kiểm tra).

Hình dạng `GET /campus` và `GET /buildings/:id` phải **giống hệt** file JSON tĩnh trong `web/public/data/` (frontend dùng chung code cho cả hai).

| Phương thức | Đường dẫn | Mô tả | Trạng thái |
|---|---|---|---|
| GET | `/health` | Kiểm tra server sống | xong |
| GET | `/campus` | `{ name, buildings: ["b1"] }` | xong |
| GET | `/buildings/:id` | Thông tin một tòa nhà + danh sách POI (xem dưới) | xong |
| PUT 👑 | `/buildings/:id` | Sửa `{ name, description? }` → `200` (cùng hình dạng GET); `404` | xong |
| POST 👑 | `/pois` | Thêm điểm thông tin (xem dưới) → `201 { poi }`; `409 POI_EXISTS`; `400 REFERENCE_NOT_FOUND` | xong |
| PUT 👑 | `/pois/:id` | Sửa – body như POST trừ `id`, thay **toàn bộ** → `200 { poi }`; `404` | xong |
| DELETE 👑 | `/pois/:id` | Xóa → `204`; `404` | xong |
| POST | `/feedback` | Gửi góp ý `{ name?, message, poiId? }` → `201 { id }`; đã đăng nhập thì gắn với tài khoản. Tối đa 20 lần / 10 phút / IP (`429 RATE_LIMITED`) | xong |
| GET 👑 | `/feedback` | 200 góp ý mới nhất | xong |
| DELETE 👑 | `/feedback/:id` | Xóa góp ý rác → `204`; không có → `404`; id không phải số → `400` | xong |
| POST | `/stats/visit` | Đếm một lượt truy cập → `204`. Mỗi khách (IP + trình duyệt) chỉ được đếm **1 lần/ngày** theo giờ Việt Nam; tối đa 60 request / 10 phút / IP | xong |
| GET 👑 | `/stats` | Lượt truy cập theo ngày (60 ngày) | xong |

## `GET /buildings/b1`
```json
{
  "id": "b1",
  "name": "Nhà B1",
  "model": "models/buildings/b1/b1.glb",
  "origin": { "lat": 21.004556536, "lon": 105.846622104 },
  "rotationDeg": 0,
  "placeholder": { "size": [70, 35, 50] },
  "description": "…",
  "pois": [
    { "id": "b1-sanh", "title": "Sảnh chính B1", "position": [0, 2, -25], "text": "…", "image": null }
  ],
  "views": ["Cam_Ref", "Cam_Aerial", "Cam_Lobby", "Cam_Porch"],
  "interiors": [
    { "id": "sanh", "name": "Sảnh B1", "model": "models/buildings/b1/b1_sanh.glb", "entry": "Cam_SanhEntry" },
    { "id": "lophoc", "name": "Tầng 2–3 B1", "model": "models/buildings/b1/b1_lophoc.glb", "entry": "Cam_LopHoc2Lifts34" },
    { "id": "giangduong", "name": "Giảng đường B1", "model": "models/buildings/b1/b1_giangduong.glb", "entry": "Cam_AudRear" }
  ]
}
```
`position` là tọa độ Three.js **cục bộ của tòa nhà** (mét; x = đông, y = lên, z = nam).

`interiors`: các phòng dựng thành model riêng (file Blender riêng, xuất `.glb` riêng). Model phòng dùng **cùng hệ
tọa độ** với `model` của tòa nhà nên web gắn thẳng vào tòa nhà, không cần dịch. `entry` là tên camera `Cam_*`
trong glb phòng, nơi người xem được đưa tới khi bấm "Vào …". Không có phòng nào thì là `[]`.

## Quản trị POI – `POST /pois`, `PUT /pois/:id`
```json
{ "id": "b1-thap", "buildingId": "b1", "title": "Tháp thang", "text": "…", "image": "images/pois/thap.jpg", "position": [10, 3, -5] }
```
- `id`, `buildingId`: chữ thường, số, gạch ngang, 2–64 ký tự. `id` không đổi được (muốn đổi thì xóa rồi tạo lại).
- `title` 1–120 ký tự; `text` tối đa 5000 ký tự hoặc `null`; `image`: `images/...` (trong `web/public`) hoặc `https://...`, hoặc `null`.
- `position`: đúng 3 số, mỗi số trong khoảng ±5000.
- Trả về `{ poi: { id, buildingId, title, position, text, image, updatedAt } }`.
- Sau khi sửa trên web, chạy `npm run export-content` (thư mục `server/`) để cập nhật dữ liệu tĩnh dự phòng rồi commit.

## Tài khoản – `/auth`

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính | Trạng thái |
|---|---|---|---|---|---|
| POST | `/auth/register` | `{ email, password, displayName? }` – tạo tài khoản **và đăng nhập luôn** | `201 { user }` + cookie | `400 VALIDATION`, `422 CONTENT_REJECTED`, `409 EMAIL_TAKEN`, `429 RATE_LIMITED` | xong |
| POST | `/auth/login` | `{ email, password }` | `200 { user }` + cookie | `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED` | xong |
| POST | `/auth/logout` | Xóa session hiện tại (gọi khi chưa đăng nhập cũng được) | `204` | – | xong |
| GET | `/auth/me` 🔐 | Người đang đăng nhập | `200 { user }` | `401 UNAUTHENTICATED`, `401 SESSION_EXPIRED` | xong |
| POST | `/auth/verify-email` | `{ token }` – bấm link trong email xác thực. Không cần đăng nhập | `204` | `400 TOKEN_INVALID`, `429` | xong |
| POST | `/auth/verify-email/resend` 🔐 | Gửi lại email xác thực (link cũ hết hiệu lực) | `202`; đã xác thực rồi → `204` | `429` (3 lần/giờ/tài khoản) | xong |
| POST | `/auth/password/forgot` | `{ email }` – **luôn** `202` dù email có tài khoản hay không | `202 { message }` | `400 VALIDATION`, `429` (3 lần/giờ/email, 20 lần/giờ/IP) | xong |
| POST | `/auth/password/reset` | `{ token, password }` – đặt mật khẩu mới, **đăng xuất mọi thiết bị**, email coi như đã xác thực | `204` | `400 TOKEN_INVALID`, `400 VALIDATION`, `429` | xong |
| GET | `/auth/sessions` 🔐 | Thiết bị đang đăng nhập | `200 { sessions: [{ id, current, createdAt, userAgent }] }` | – | xong |
| DELETE | `/auth/sessions/:id` 🔐 | Đăng xuất một thiết bị (`id` lấy từ danh sách trên; là chính thiết bị này thì cookie bị xóa) | `204` | `404` | xong |
| DELETE | `/auth/sessions` 🔐 | Đăng xuất mọi thiết bị **khác** | `204` | – | xong |
| | `/auth/google` | Để sau giai đoạn này, chưa có hợp đồng triển khai | | | Chưa lên lịch |

Đối tượng `user` – **không bao giờ** có mật khẩu hay hash:
```json
{ "id": "a9ae9a9a-…", "email": "sv@gmail.com", "displayName": "Châu", "role": "user", "emailVerified": false }
```

Quy tắc:
- Các thao tác có băm/kiểm tra mật khẩu (`POST /auth/register`, `POST /auth/login`, `POST /auth/password/reset`, `POST /users/me/password`, `DELETE /users/me`) có thể trả `503 BUSY` với `Retry-After: 5`: máy chủ đang bận, hãy chờ vài giây rồi thử lại. Đây không phải lỗi đăng nhập hay mất kết nối; frontend hiển thị `error`, giữ API online và không tự gửi lại thao tác ghi. Lỗi server 5xx không bị tính vào bộ đếm sai mật khẩu theo (IP, email) hoặc theo tài khoản; giới hạn tổng theo IP vẫn tính mọi request.
- Hàng đợi băm trên **từng tiến trình**: mặc định `PASSWORD_MAX_CONCURRENT=2`, `PASSWORD_MAX_QUEUE=20`, `PASSWORD_MAX_WAIT_MS=8000`. Hash và verify (kể cả dummy hash cho email không tồn tại) dùng chung hàng FIFO; hết chỗ/chờ quá hạn mới từ chối, không ngắt việc đang chạy. Đổi các ngưỡng qua `server/.env.example`; nếu tăng thời gian chờ cần tính cả thời gian chạy scrypt và timeout 15 giây của client.
- Email được cắt khoảng trắng và chuyển chữ thường; không phân biệt hoa/thường khi kiểm tra trùng.
- Đăng ký trùng email giữ `409 EMAIL_TAKEN`: đây là đánh đổi có chủ đích để người dùng biết mình đã có tài khoản và dùng Quên mật khẩu. Phản hồi này có thể tiết lộ email đã đăng ký; rate limit đăng ký và hàng đợi băm mật khẩu hạn chế việc dò hàng loạt, không loại bỏ hoàn toàn khả năng đó. Đăng nhập và Quên mật khẩu vẫn dùng thông báo chung cho email có/không có tài khoản.
- Tên hiển thị được chuẩn hóa Unicode NFC, bỏ ký tự vô hình/điều khiển, gộp khoảng trắng; dài 1–60 ký tự Unicode sau chuẩn hóa. Tên có link/tên miền, dãy từ 9 chữ số (kể cả số điện thoại viết cách), hoặc từ cấm trả `422 CONTENT_REJECTED`; sai kiểu/độ dài trả `400 VALIDATION`. Tên Việt, `An 2k5` và MSSV 8 số vẫn được nhận. Áp dụng khi đăng ký và đổi tên. Tên cũ vi phạm trong tác giả Xin vía/Đồ thất lạc trả `author: null`; tên hợp lệ được chuẩn hóa khi đọc, không sửa dữ liệu gốc.
- Mật khẩu mới (đăng ký, đổi, đặt lại) 10–64 ký tự, không được trùng email. Không ép chữ hoa / ký tự đặc biệt và không tự cắt chuỗi. Đăng nhập, xác nhận mật khẩu cũ khi đổi/xóa tài khoản vẫn nhận tối đa 128 ký tự cho tài khoản đã tạo trước thay đổi này.
- Đăng nhập sai luôn trả **cùng một** thông báo, dù email có tồn tại hay không.
- Giới hạn đăng nhập: 5 lần sai / 15 phút cho mỗi (IP, email), **30 lần sai / giờ cho mỗi email trên tất cả IP**, và 200 lần / 15 phút cho mỗi IP. Hai bộ đếm sai chỉ tính `401 INVALID_CREDENTIALS`; đăng nhập đúng, dữ liệu sai định dạng và lỗi máy chủ không mất lượt sai. Email được chuẩn hóa khoảng trắng/chữ thường, kể cả email chưa tồn tại; `429 RATE_LIMITED` luôn dùng thông báo chung, không xác nhận tài khoản nào đã đăng ký. Đặt lại mật khẩu thành công xóa bộ đếm **theo email** của đúng tài khoản; các giới hạn theo IP và (IP, email) vẫn giữ nguyên.
- Đăng ký **100 lần / giờ cho mỗi IP** (lượt thứ 101 trong cửa sổ trả `429 RATE_LIMITED`).
  Ngưỡng theo IP để rộng vì Wi-Fi trường, ký túc xá, 4G dùng chung IP công khai (NAT). Ngưỡng nằm ở `server/src/middleware/rateLimit.js`.
- Đăng xuất mọi thiết bị (và thu hồi phiên khi đổi/reset mật khẩu) dùng một script Lua nguyên tử trên Redis. Phiên đăng nhập đồng thời hoặc bị thu hồi, hoặc vẫn được theo dõi trong danh sách thiết bị. Cấu trúc khóa hiện tại hỗ trợ Redis đơn/Upstash, chưa hỗ trợ Redis Cluster.
- Cookie `sid`: `HttpOnly`, `SameSite=Lax`, `Secure` ở production; hết hạn sau 7 ngày không dùng, tối đa 30 ngày.

## Hồ sơ – `/users/me` (mọi đường dẫn 🔐)

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính |
|---|---|---|---|---|
| PATCH | `/users/me` | `{ displayName }` (1–60 ký tự sau chuẩn hóa/lọc tên, hoặc `null` để xóa) | `200 { user }` | `400 VALIDATION`, `422 CONTENT_REJECTED` |
| POST | `/users/me/password` | `{ currentPassword, newPassword }` – thiết bị khác bị đăng xuất; thiết bị này vẫn đăng nhập (đổi session id) | `204` | `401 INVALID_CREDENTIALS`, `400 VALIDATION`, `429` (5 lần/giờ) |
| DELETE | `/users/me` | `{ password }` – xóa tài khoản, nhật ký đăng nhập, việc email đang chờ; góp ý giữ lại nhưng ẩn danh; mọi thiết bị đăng xuất | `204` | `401 INVALID_CREDENTIALS`, `429` (5 lần/giờ) |

## Link trong email (frontend xử lý)

- Xác thực email: `APP_URL/#verify=<token>` → frontend gọi `POST /auth/verify-email { token }`.
- Đặt lại mật khẩu: `APP_URL/#reset=<token>` → frontend hiện form mật khẩu mới, gọi `POST /auth/password/reset { token, password }`.
- Token nằm sau `#` nên **không** được gửi lên server khi mở link (không lọt vào log). Xử lý xong, frontend xóa hash khỏi thanh địa chỉ bằng `history.replaceState(null, '', location.pathname)`.
- Link xác thực có hiệu lực 24 giờ, link đặt lại mật khẩu 30 phút; cả hai dùng một lần.
- Đổi/đặt lại mật khẩu thành công xếp việc `email.password_changed` trong **cùng transaction** với cập nhật mật khẩu. Worker gửi cảnh báo tới email của chủ tài khoản, ghi thời điểm sự kiện theo giờ Việt Nam và cách đổi, kèm hướng dẫn dùng Quên mật khẩu nếu không phải chủ tài khoản thao tác. Email không chứa mật khẩu, token hoặc IP; link về trang chủ không kèm token. Sai mật khẩu cũ, dữ liệu đầu vào hoặc token không xếp việc; transaction rollback không giữ lại việc. Xóa tài khoản hủy việc chưa gửi. Phản hồi API không chờ gửi thư; outbox thử lại khi dịch vụ email lỗi (có thể nhận trùng nếu worker chết sau khi gửi nhưng trước commit).

## Quyền quản trị

API 👑 yêu cầu `role = admin` **và email đã xác thực**: thiếu xác thực → `403 EMAIL_NOT_VERIFIED`.
Cấp quyền bằng `npm run make-admin -- email@...` (thư mục `server/`); tài khoản phải xác thực email trước
(máy dev có thể thêm `--mark-verified`).

Trang quản trị tại `/admin/` dùng cookie HttpOnly, không lưu thông tin đăng nhập vào storage. Có các tab Điểm thông tin (thêm/sửa/xóa POI), Góp ý, Kiểm duyệt và Thống kê. Khi đọc POI, client thêm query `adminRead=<UUID mới>` để tránh dữ liệu cache public cũ khi quay lại tab; sau khi ghi vẫn cập nhật trực tiếp từ response. Tab Kiểm duyệt lọc theo `open`/`actioned`/`dismissed`, hiển thị bản xem trước/lý do/ghi chú và hỗ trợ `hide`, `restore`, `delete`, `dismiss`; thao tác phải được xác nhận. Log kiểm duyệt luôn có UUID `adminId`, không còn danh tính token dùng chung.

## Nội dung do người dùng tạo – luật chung (Đồ thất lạc, Xin vía, Study with me)

Chi tiết lý do: `docs/decisions/007-kiem-duyet-noi-dung-nguoi-dung.md`.

- **Đăng** (tin, lượt xin vía, lời chúc, liên hệ, báo cáo) cần 🔐 **và email đã xác thực**: thiếu xác thực → `403 EMAIL_NOT_VERIFIED`.
- **Đọc** công khai: không chạy session, không `Set-Cookie`, `Cache-Control: public, max-age=N` (N ghi ở từng dòng).
- Chữ người dùng gõ đi qua bộ lọc chung (`server/src/shared/text.js`): chuẩn hóa Unicode, bỏ ký tự vô hình, gộp khoảng trắng; độ dài tính theo ký tự.
  Có link / tên miền, số điện thoại / dãy từ 9 chữ số trở lên → `400 VALIDATION`. Có từ cấm (`server/src/config/banned-words.json`) → `422 CONTENT_REJECTED`.
- Không bao giờ trả email hay `userId` của người khác. `author` là tên hiển thị, hoặc `null` (người đăng chọn ẩn danh / chưa đặt tên) → frontend hiện "Ẩn danh".
- Hạn mức đếm **số nội dung đăng được**: lượt bị lỗi dữ liệu không mất hạn mức. Vượt → `429 RATE_LIMITED`.
- Ngày (`examDate`, `happenedOn`) dạng `YYYY-MM-DD`, theo giờ Việt Nam.

## Xin vía qua môn – `/luck`

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/luck/presets` | Câu mẫu `{ wish: [{ id, text }], gift: [...] }` (cache 1 giờ) | `200` | |
| GET | `/luck/courses?q=&limit=20` | Môn kèm số đếm; không có `q` → môn nhiều lượt xin nhất. `q` tìm theo đầu mã (`it31`) hoặc trong tên (cache 60 giây) | `200 { items }` | |
| GET | `/luck/courses/:code` | `{ course, wishes, gifts }` – 30 lượt xin còn hạn + 30 lời chúc mới nhất (cache 30 giây) | `200` | `404`, `400` (mã sai dạng) |
| POST | `/luck/wishes` | `{ courseCode, examDate?, presetId? \| message?, showName? }` – câu mẫu **hoặc** tự viết (2–140 ký tự) | `201 { wish, wishCount }` | `409 ALREADY_WISHED`, `409 WISH_LIMIT` (10 môn), `404` |
| DELETE | `/luck/wishes/:id` | Rút lượt xin (chủ hoặc 👑) | `204` | `403`, `404` |
| POST | `/luck/gifts` | `{ courseCode, wishId?, presetId? \| message?, showName? }` – không có `wishId` = cho cả môn | `201 { gift, luckCount, luckReceived }` | `400 OWN_WISH`, `409 ALREADY_GIVEN`, `404` |
| GET 🔐 | `/users/me/luck` | Lượt xin của tôi, kể cả đã ẩn / hết hạn (`hidden`, `expired`) | `200 { wishes }` | |

- `course`: `{ code, name, nameEn, credits, unit, wishCount, luckCount }`. `wish`: `{ id, courseCode, examDate, presetId, message, author, luckReceived, createdAt, expiresAt }`.
- Lượt xin hết hạn sau ngày thi 3 ngày (tối đa 60 ngày; không nhập ngày thi: 30 ngày). Ngày thi phải từ hôm qua đến 120 ngày tới.
- Hạn mức: xin 30 lần / giờ, cho vía 50 lần / ngày, theo tài khoản. Bị báo cáo và ẩn thì **số đếm giữ nguyên**, chỉ chữ bị ẩn.

## Đồ thất lạc – `/lost-items`

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/lost-items?building=b1&kind=&category=` | Tin đang mở, chưa hết hạn, tối đa 200 (cache 30 giây) | `200 { items }` | `400` |
| GET | `/lost-items/categories` | Danh mục `[{ id, name }]` (cache 1 giờ) | `200 { items }` | |
| POST | `/lost-items` | Xem body dưới | `201 { item }` | `409 LOST_LIMIT` (3 tin mở), `404` tòa nhà, `400` |
| PATCH 🔐 | `/lost-items/:id` | Chủ tin: `{ title?, description?, category?, position?, interiorId?, showName?, resolve?: true, extend?: true }` | `200 { item }` | `403`, `403 HIDDEN`, `409 ALREADY_EXTENDED` |
| DELETE 🔐 | `/lost-items/:id` | Chủ tin hoặc 👑 | `204` | `403`, `404` |
| POST | `/lost-items/:id/contact` | `{ message (10–300), shareEmail? }` → email chuyển tiếp tới người đăng | `202` | `400 OWN_CONTENT`, `409 ALREADY_CONTACTED`, `404` |
| GET 🔐 | `/users/me/lost-items` | Tin của tôi, mọi trạng thái (`status`, `extended`, `showName`) | `200 { items }` | |

Body `POST /lost-items`:

```json
{ "buildingId": "b1", "interiorId": "sanh", "kind": "lost", "category": "vi", "title": "Ví da màu nâu",
  "description": "Rơi gần bàn đá sảnh", "position": [3, 0.8, -4], "happenedOn": "2026-12-02", "showName": true }
```

- `kind`: `lost` (đánh rơi) / `found` (nhặt được). `interiorId`: id trong `interiors` của tòa nhà, hoặc `null` (vỏ ngoài / sân).
- `position`: tọa độ cục bộ của tòa nhà, phải nằm trong `placeholder.size` cộng 20 m. `happenedOn`: trong 30 ngày gần đây.
- Tin hết hạn sau 14 ngày; `extend` gia hạn thêm 14 ngày, **một lần**. `resolve` = đã tìm được / đã trả (tin biến khỏi bản đồ).
- Liên hệ: người đăng nhận email có lời nhắn. Chỉ khi `shareEmail: true`, email người liên hệ được đặt làm `Reply-To`. Email người đăng không bao giờ lộ.
- Link trong email: `APP_URL/#lost=<id>` → frontend mở bản đồ tới ghim đó.
- Hạn mức: đăng 5 tin / ngày, liên hệ 10 lần / ngày, theo tài khoản.

## Study with me – `/study`

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính |
|---|---|---|---|---|
| GET | `/study/spots?building=b1` | Góc học `{ id, interiorId, name, description, view, position, target, defaultSound }` (cache 5 phút) | `200 { items }` | |
| GET | `/study/live?building=b1` | Dự phòng khi websocket không nối được: `{ counts: { spotId: n }, total, at }` (cache 20 giây) | `200` | |
| POST | `/study/sessions` | `{ spotId, plannedMinutes (5–90), visitorId? }` – khách **bắt buộc** `visitorId` | `201 { sessionId, buildingId, endsAt }` | `404`, `400` |
| POST | `/study/sessions/stop` | `{ buildingId, sessionId?, visitorId? }` | `200 { minutes, todayMinutes }` | |
| GET 🔐 | `/users/me/study` | `{ todayMinutes, weekMinutes, dailyLimit, bySpot, active }` | `200` | |

- Đồng hồ Pomodoro và âm thanh nền chạy hoàn toàn ở trình duyệt. Backend chỉ đếm người đang học và ghi số phút.
- `visitorId`: khách tự sinh (`crypto.randomUUID()`), giữ trong `sessionStorage`. Đã đăng nhập thì không cần.
- Mỗi người chỉ có **một** phiên đang chạy: bắt đầu phiên mới thì phiên cũ bị thay (và được chốt số phút).
- **Server tự tính số phút** (thời gian thực, tối đa `plannedMinutes + 5`, tổng tối đa 600 phút / ngày theo ngày bắt đầu phiên). Client không gửi số phút.
- Đóng tab: `navigator.sendBeacon('/api/study/sessions/stop', new Blob([JSON.stringify(body)], { type: 'application/json' }))`.
- Hạn mức: 60 lần bắt đầu / dừng mỗi 10 phút (theo tài khoản; khách theo IP).

## Báo cáo vi phạm – `/reports`

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính |
|---|---|---|---|---|
| POST | `/reports` | `{ targetType: lost_item \| luck_wish \| luck_gift, targetId, reason, note? }` – `reason`: `spam`, `xuc_pham`, `thong_tin_ca_nhan`, `lua_dao`, `khac` | `201 { autoHidden }` | `400 OWN_CONTENT`, `409 ALREADY_REPORTED`, `404` |
| GET 👑 | `/reports?status=open` | Hàng chờ, gộp theo nội dung: `{ targetType, targetId, reports, reasons, notes, firstAt, lastAt, content: { status, text, createdAt } \| null }` | `200 { items }` | |
| POST 👑 | `/reports/resolve` | `{ targetType, targetId, action: hide \| restore \| delete \| dismiss }` – đóng mọi báo cáo đang mở của nội dung đó | `200 { closedReports }` | `404` |

- Từ **3 người khác nhau** báo cáo thì nội dung tự ẩn, chờ admin. `dismiss` = báo cáo sai → nội dung hiện lại.
- Admin xóa lời chúc rác thì số vía nó đã cộng bị trừ lại.
- Hạn mức: 20 báo cáo / ngày, theo tài khoản.

## Thời gian thực – websocket `/ws`

Chi tiết lý do: `docs/decisions/008-dem-nguoi-dang-hoc-va-websocket.md`.

1. `POST /api/realtime/ticket` (qua Vercel như mọi API, khách cũng được) → `{ ticket, path: "/ws", expiresIn: 60 }`. Vé dùng **một lần**.
2. Mở `wss://<tên miền backend>/ws` (biến build `VITE_WS_URL` của frontend). **Không** qua Vercel: rewrite của Vercel không chuyển tiếp websocket.
3. Gửi `{ "type": "auth", "ticket": "..." }` trong 5 giây đầu → nhận `{ "type": "ready" }`.
4. `{ "type": "subscribe", "channel": "study:b1" }`, `"luck:IT3100"`, `"lost:b1"` hoặc `"presence:b1"` (tối đa 5 kênh) → nhận `subscribed`, rồi các tin
   `{ "type": "event", "channel": "...", "events": [ ... ] }`.
   - `study:<tòa nhà>`: `{ type: "counts", counts, total, at }` – gửi ngay khi subscribe, sau đó tối đa 1 lần / 5 giây khi có thay đổi, và mỗi phút.
   - `luck:<mã môn>` (gộp tối đa 1 lần / giây), số đếm luôn là số mới nhất chứ không phải phần cộng thêm:
     - `{ type: "gift", gift, luckCount, luckReceived }`: lời chúc mới, hoặc được admin cho hiện lại.
     - `{ type: "ungift", id, wishId, luckCount, luckReceived }`: lời chúc bị ẩn / xóa.
     - `{ type: "wish", wish, wishCount }`: lượt xin mới, hoặc được cho hiện lại.
     - `{ type: "unwish", id, wishCount, removed }`: lượt xin bị rút / ẩn / xóa; `removed: true` = đã xóa hẳn (kèm các lời chúc cho nó).
   - `lost:<tòa nhà>` (gộp tối đa 1 lần / giây): `{ type: "item", item }` khi tin được đăng, sửa, gia hạn, cho hiện lại
     (`item` cùng hình dạng với `GET /lost-items`); `{ type: "gone", id }` khi tin đóng, bị ẩn, bị xóa.
     Tin tự hết hạn và xóa tài khoản **không** phát sự kiện: frontend tự bỏ tin quá `expiresAt`, phần còn lại thấy ở lần tải lại.
   - `presence:<tòa nhà>`: người đang đi dạo, xem mục dưới.
5. Websocket **chỉ đẩy xuống**; mọi thao tác ghi đi HTTP. Ngoại lệ duy nhất là chỗ đứng khi đi dạo (kênh `presence`).

### Nhìn thấy nhau khi đi dạo – kênh `presence:<tòa nhà>`

Chi tiết lý do: `docs/decisions/009-nguoi-dung-nhin-thay-nhau.md`. Chỉ nằm trong bộ nhớ server, không lưu lại.

| Chiều | Tin nhắn | Khi nào |
|---|---|---|
| Lên | `{ "type": "move", "channel": "presence:b1", "at": [x, y, z, heading], "do": "walk", "showName": true }` | Đang đi dạo và có thay đổi, tối đa 5 lần / giây. Tin đầu tiên = bước vào |
| Lên | `{ "type": "leave", "channel": "presence:b1" }` | Thôi đi dạo (vẫn nghe kênh). Mất kết nối cũng tự rời đi |
| Xuống | `{ type: "people", full: true, you, names, moves, gone: [] }` | Ngay khi subscribe: mọi người đang có mặt; `you` = mã của chính mình |
| Xuống | `{ type: "people", names, moves, gone }` | Mỗi 200 ms, **chỉ khi có thay đổi** và chỉ gồm phần thay đổi (có cả của mình) |

- `at`: tọa độ cục bộ của tòa nhà (m, y = mặt sàn dưới chân) và hướng quay mặt (rad). `do`: `idle`, `walk`, `run`, `wave`.
- `names`: `[[id, tên | null]]`, `moves`: `[[id, x, y, z, heading, do]]`, `gone`: `[id]`. `id` ngẫu nhiên theo kết nối, không phải id tài khoản.
- Tên do **server** lấy từ tài khoản, chỉ khi đã xác thực email và `showName` khác `false`; còn lại là `null` (web hiện "Khách 123").
- Lỗi (`{ type: "error", code }`): `NOT_SUBSCRIBED`, `BAD_MOVE` (tọa độ / động tác sai), `ROOM_FULL` (đủ 60 người, vẫn xem được).

Mã đóng: `4001` chưa auth / quá 5 giây, `4003` vé sai / hết hạn / đã dùng, `4400` tin nhắn sai, `4429` gửi quá 400 tin / 10 giây, `1001` server khởi động lại → nối lại (lấy vé mới).
Bắt tay bị từ chối: `403` Origin không thuộc `APP_ORIGINS`, `429` quá số kết nối mỗi IP, `503` server đầy / đang tắt.
Frontend nối lại với thời gian chờ tăng dần (1, 2, 4… tối đa 60 giây); trong lúc mất kết nối, polling `GET /study/live` mỗi 60 giây.

Frontend đã có `ctx.realtime.subscribe(channel, onEvents)` dùng chung kết nối (tối đa 5 kênh)
và `ctx.realtime.publish(channel, message)` cho kênh `presence`;
`onEvents` nhận mảng sự kiện, hàm trả về dùng để hủy đăng ký khi đổi môn/đóng feature.
Đổi trạng thái auth lấy vé mới và giữ lại các kênh đang nghe. Dev dùng proxy `/ws` của Vite;
production đặt `VITE_WS_URL` theo `web/.env.example`.
