# Hợp đồng API (frontend ↔ backend)

Gốc: `/api`. Dữ liệu JSON, UTF-8. Lỗi luôn có dạng `{ "error": "thông báo cho người dùng", "code": "MA_LOI" }` – frontend so `code`, không so chuỗi thông báo.
Lỗi kiểm tra đầu vào (`400 VALIDATION`) có thêm `fields: [{ path, message }]`.

🔐 = cần đăng nhập (cookie `sid`). 👑 = cần vai trò `admin`. Thiếu đăng nhập → `401 UNAUTHENTICATED`; sai vai trò → `403 FORBIDDEN`.
*Tạm thời đến tuần 8:* API 👑 vẫn nhận header `Authorization: Bearer <ADMIN_TOKEN>` cũ.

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
| POST | `/auth/register` | `{ email, password, displayName? }` – tạo tài khoản **và đăng nhập luôn** | `201 { user }` + cookie | `400 VALIDATION`, `409 EMAIL_TAKEN`, `429 RATE_LIMITED` | xong |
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
- Email được cắt khoảng trắng và chuyển chữ thường; không phân biệt hoa/thường khi kiểm tra trùng.
- Mật khẩu 10–128 ký tự, không được trùng email. Không ép chữ hoa / ký tự đặc biệt.
- Đăng nhập sai luôn trả **cùng một** thông báo, dù email có tồn tại hay không.
- Giới hạn: đăng nhập sai 5 lần / 15 phút cho mỗi (IP, email) – **chỉ đếm lần sai**; 200 lần / 15 phút cho mỗi IP; đăng ký 30 lần / giờ cho mỗi IP.
  Ngưỡng theo IP để rộng vì Wi-Fi trường, ký túc xá, 4G dùng chung IP công khai (NAT). Ngưỡng nằm ở `server/src/middleware/rateLimit.js`.
- Cookie `sid`: `HttpOnly`, `SameSite=Lax`, `Secure` ở production; hết hạn sau 7 ngày không dùng, tối đa 30 ngày.

## Hồ sơ – `/users/me` (mọi đường dẫn 🔐)

| Phương thức | Đường dẫn | Mô tả | Thành công | Lỗi chính |
|---|---|---|---|---|
| PATCH | `/users/me` | `{ displayName }` (1–60 ký tự, hoặc `null` để xóa) | `200 { user }` | `400` |
| POST | `/users/me/password` | `{ currentPassword, newPassword }` – thiết bị khác bị đăng xuất; thiết bị này vẫn đăng nhập (đổi session id) | `204` | `401 INVALID_CREDENTIALS`, `400 VALIDATION`, `429` (5 lần/giờ) |
| DELETE | `/users/me` | `{ password }` – xóa tài khoản, nhật ký đăng nhập, việc email đang chờ; góp ý giữ lại nhưng ẩn danh; mọi thiết bị đăng xuất | `204` | `401 INVALID_CREDENTIALS`, `429` (5 lần/giờ) |

## Link trong email (frontend xử lý)

- Xác thực email: `APP_URL/#verify=<token>` → frontend gọi `POST /auth/verify-email { token }`.
- Đặt lại mật khẩu: `APP_URL/#reset=<token>` → frontend hiện form mật khẩu mới, gọi `POST /auth/password/reset { token, password }`.
- Token nằm sau `#` nên **không** được gửi lên server khi mở link (không lọt vào log). Xử lý xong, frontend xóa hash khỏi thanh địa chỉ bằng `history.replaceState(null, '', location.pathname)`.
- Link xác thực có hiệu lực 24 giờ, link đặt lại mật khẩu 30 phút; cả hai dùng một lần.

## Quyền quản trị

API 👑 yêu cầu `role = admin` **và email đã xác thực**: thiếu xác thực → `403 EMAIL_NOT_VERIFIED`.
Cấp quyền bằng `npm run make-admin -- email@...` (thư mục `server/`); tài khoản phải xác thực email trước
(máy dev có thể thêm `--mark-verified`).
