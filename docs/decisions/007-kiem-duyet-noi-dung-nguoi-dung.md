# 007 – Nội dung do người dùng tạo: ai được đăng, lọc gì, kiểm duyệt thế nào
**Bối cảnh:** Đồ thất lạc, Xin vía qua môn, Study with me (bình chọn tháng 12/2026) là những tính năng đầu tiên cho người lạ
đăng chữ lên trang công khai. Rủi ro chính không phải tải mà là spam, lời lẽ xấu, lừa đảo và lộ dữ liệu cá nhân.
**Quyết định:**
- Đăng cần tài khoản **đã xác thực email** (`middleware/requireVerified.js`, dùng chung hàm với `requireRole('admin')`). Đọc công khai, cache được.
- Một bộ lọc chung `shared/text.js`: chuẩn hóa Unicode, bỏ ký tự vô hình; **chặn link / tên miền** (kể cả viết lách `abc chấm com`,
  `h t t p`), **chặn dãy ≥ 9 chữ số** (số điện thoại, CCCD – Nghị định 13/2023/NĐ-CP); chặn từ trong `config/banned-words.json`
  (so khớp nguyên từ, nối chữ bị chèn ký tự `đ.m`). Từ cấm → `422 CONTENT_REJECTED`.
- Danh sách từ cấm **cố tình ngắn**: tiếng Việt bỏ dấu và từ ghép dễ chặn nhầm (ví dụ "con chó" trong tin mất thú cưng – đã gỡ).
  Lớp bảo vệ chính là **báo cáo**: một bảng `reports` chung; 3 người khác nhau báo cáo → nội dung tự ẩn chờ admin.
- Ưu tiên **câu mẫu** thay cho gõ tự do (lời xin vía, lời chúc), danh mục cố định (đồ thất lạc), môn học do admin quản lý.
- Không lộ email / `userId` của ai; liên hệ đồ thất lạc qua **email chuyển tiếp** (outbox), `Reply-To` chỉ khi người gửi đồng ý.
- Mọi nội dung có hạn và bị job dọn dữ liệu xóa; xóa tài khoản xóa nội dung của người đó (lời chúc giữ số, mất tên).
- `export-content` **không** xuất bảng UGC: không có bản tĩnh dự phòng cho nội dung người dùng tạo.
- `seed` không bao giờ `DELETE` tòa nhà (upsert + `enabled = false`), khóa ngoại tới tòa nhà / góc học **không** `CASCADE`:
  chạy `seed --force` không được làm mất nội dung người dùng.
**Hệ quả:** tính năng đăng chỉ chạy trên production khi email thật (Brevo) đã hoạt động. Admin cần tab "Kiểm duyệt" trong `web/admin`.
Sửa danh sách từ cấm = sửa file qua PR rồi deploy (sau này có thể chuyển vào bảng để sửa trên web).
