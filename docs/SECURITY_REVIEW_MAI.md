# Kiểm tra bảo mật auth và client WebSocket

Ngày kiểm tra: 2026-12-04. Nhánh `dtm`, baseline `56b24e3`, so với working tree chưa commit.

## Kết quả

Không xác nhận được lỗ hổng Critical/High mới trong phạm vi thay đổi đã đọc. Đây là review thủ công theo `differential-review` và `sharp-edges`, có chạy test; không phải pentest toàn hệ thống hay kết quả CodeQL/Semgrep.

| Phân loại | Kết quả |
| --- | --- |
| Lỗ hổng mới Critical/High được xác nhận | 0 |
| Lỗ hổng mới Medium/Low được xác nhận | 0 |
| Cơ chế cũ cần theo dõi khi triển khai | `ADMIN_TOKEN` dùng chung |

Có thể tiếp tục kiểm thử local. Việc triển khai vẫn cần kiểm tra cấu hình HTTPS, proxy, Origin, khóa và quy trình chuyển trang quản trị sang tài khoản admin. Báo cáo này không thay thế hai người duyệt PR auth/session/password theo quy ước nhóm.

## Phạm vi và lịch sử

- Đọc diff 13 file tracked: schema auth/users/shared và test schema; API/backend plan; package web; App/config/ApiClient/EventBus/AuthFeature; Vite proxy.
- Đọc thêm các file mới liên quan: `RealtimeClient.js`, `auth.css`, `.env.example`, các test web và checklist prototype.
- Theo luồng backend qua password/token, auth/users service/repository/routes, public user DTO, session Redis, Origin, rate limit, logger, mailer và realtime server. Không audit toàn bộ lost/luck/study/reports, dependency tree hay hạ tầng staging.
- Baseline đã có password hashing và session; thay đổi hiện tại bổ sung UI/client, hạ giới hạn mật khẩu mới từ 128 xuống 64, không thay thuật toán băm.
- `git blame` xác nhận schema mật khẩu và nhánh `ADMIN_TOKEN` có từ `3bf6655b`; kiểm tra email của admin được bổ sung ở `ae5af956`, tiếp tục cập nhật ở `6d9335d9`. Không có bằng chứng thay đổi Mai gỡ bỏ các lớp bảo vệ này.

## Mật khẩu và dữ liệu tài khoản

- `server/src/shared/password.js:14`: băm bằng Node `crypto.scrypt`, tham số `N=32768, r=8, p=3`, salt ngẫu nhiên 16 byte, kết quả 32 byte. Định dạng lưu: `scrypt$N$r$p$salt$hash`.
- `server/src/shared/password.js:21`: so sánh bằng `timingSafeEqual`; có kiểm tra cần băm lại khi tham số cũ. Đăng nhập email không tồn tại vẫn thực hiện dummy hash và trả cùng lỗi với sai mật khẩu.
- `server/src/modules/auth/service.js:20` và `server/src/modules/users/service.js:14`: đăng ký, reset và đổi mật khẩu đều băm trước khi ghi `users.password_hash`; SQL dùng tham số thay vì nối chuỗi đầu vào.
- Kiểm tra chỉ đọc CSDL dev local `tour`: 3 user, 3 có mật khẩu, cả 3 giá trị khớp định dạng scrypt. Chỉ xuất số lượng, không xuất email, hash hay bí mật. Kiểm tra định dạng không phải thử bẻ khóa hash.
- Email và tên hiển thị lưu dạng thường để tra cứu/hiển thị; không phải thông tin nào của tài khoản cũng được hash. API chỉ trả DTO công khai, không trả `password_hash`.
- Mật khẩu mới nhận 10–64 ký tự ở đăng ký/reset/đổi mật khẩu; đăng nhập và xác nhận mật khẩu hiện tại vẫn nhận tối đa 128 để giữ khả năng dùng tài khoản cũ. Có test biên 9/10/64/65 và 128/129.

Phạm vi ảnh hưởng: schema password có 2 module nhập trực tiếp, áp dụng cho 3 thao tác tạo mật khẩu mới. Có 4 vị trí gọi hash trong auth/users (đăng ký, rehash khi đăng nhập, reset, đổi mật khẩu), 4 vị trí verify (dummy login, login, đổi, xóa). Tất cả vẫn dùng helper chung.

## Các luồng đã rà

| Tình huống tấn công | Biện pháp và kiểm chứng |
| --- | --- |
| Đọc mật khẩu từ response hoặc browser storage | DTO không trả hash; UI không lưu auth vào localStorage/sessionStorage; session cookie HttpOnly. |
| Brute force đăng nhập | Rate limit theo IP và cặp IP/email; integration test lần sai thứ 6 trả 429. Không coi đây là bảo vệ tuyệt đối trước tấn công phân tán. |
| CSRF và session fixation | Origin allowlist, request có body phải là JSON, cookie SameSite=Lax; login regenerate session. Integration test chặn Origin thiếu/lạ và cookie cũ sau logout. |
| Giữ quyền khi session bị thu hồi hoặc user đổi role | Session Redis, đọc user/role từ DB; test phân quyền, hết hạn, đăng xuất từ xa và đổi/reset/xóa tài khoản. |
| Dùng lại hoặc đua token xác thực/reset | Token ngẫu nhiên, DB lưu SHA-256; consume có điều kiện purpose/expiry/used trong UPDATE nguyên tử. Test replay, hết hạn và hai reset đồng thời. |
| Chèn HTML bằng tên/email/thông báo lỗi | Các giá trị động trong AuthFeature dùng textContent; innerHTML chỉ chứa template tĩnh và icon nội bộ. Test trình duyệt trước đó có ca XSS; lần rà này không chạy lại browser suite. |
| Rò token link/email qua URL sau xử lý | Link dùng fragment; AuthFeature xóa fragment bằng replaceState khi nhận xử lý. Token chỉ giữ trong bộ nhớ cho request/retry, không ghi storage/DOM. |
| Lộ vé WebSocket qua query hoặc dùng lại vé | Client lấy vé qua HTTP, gửi trong message auth; Redis lưu hash TTL 60 giây, dùng getDel. Test vé sai/replay, Origin lạ, chưa auth, JSON lỗi và giới hạn 5 kênh. |

Client realtime có một điểm khởi tạo trong App, các feature dùng chung instance. Auth thay đổi làm kết nối lại với vé mới; thao tác ghi vẫn qua HTTP. Các kênh hiện tại là dữ liệu public `study`/`luck`; chưa đánh giá thiết kế kênh riêng tư trong tương lai.

## Điểm tồn tại từ backend cũ

`server/src/middleware/requireRole.js:11–13` vẫn chấp nhận `ADMIN_TOKEN` dùng chung trước khi kiểm tra user và email đã xác thực. Ai có token hợp lệ có thể dùng quyền admin mà không cần session của tài khoản admin; không có thu hồi theo từng cá nhân như session. Đây là cơ chế tương thích được thiết kế sẵn, không phải lỗi mới do UI.

Khuyến nghị: hoàn tất trang admin dùng tài khoản đã xác thực, kiểm tra luồng đó, sau đó bỏ nhánh token và biến cấu hình. `AGENTS.md` yêu cầu giữ cơ chế cũ cho đến khi chuyển đổi xong; lần kiểm tra này không tự bỏ hay đổi khóa.

Hai lựa chọn cấu hình/hợp đồng cũng cần hiểu đúng:

- Đăng ký email trùng trả `409 EMAIL_TAKEN`, nên endpoint đăng ký có thể tiết lộ email đã tồn tại. Đây là quyết định có sẵn trong kế hoạch; lỗi login chung không che được thông tin từ endpoint đăng ký.
- `MAIL_TRANSPORT=log` ở dev ghi nội dung email có link token. Production chỉ ghi tiêu đề nhưng vẫn không gửi thư nếu cấu hình log. Không chia sẻ log dev chứa link xác thực/reset còn hiệu lực. Không cấu hình Gmail/provider trong lượt kiểm tra này.

## Bằng chứng chạy test

Đã xác nhận `NODE_ENV=test`, PostgreSQL local `tour_test`, Redis local DB `1` trước integration test có TRUNCATE/FLUSHDB. Không chạy reset/seed trên DB dev.

| Lệnh | Kết quả lần kiểm tra này |
| --- | --- |
| `cd server; npm run test:unit` | 34/34 pass |
| `cd web; npm test` | 10/10 pass |
| `cd server; node --env-file-if-exists=.env.test --test --test-concurrency=1 tests/integration/auth.test.js tests/integration/email.test.js tests/integration/account.test.js tests/integration/realtime.test.js` | 36/36 pass |
| `git diff --check` | Pass |

Tổng 80 test pass. Lần đầu unit/frontend test bị sandbox chặn spawn EPERM; chạy lại ngoài sandbox thành công. Test email sử dụng môi trường kiểm thử, không chứng minh thư được gửi tới Gmail thật. Không chạy lại browser suite, không scan dependencies, không kiểm chứng cấu hình staging/production hay tải tấn công thực tế. Không commit/push, không sửa thêm logic ứng dụng trong lượt review này.
