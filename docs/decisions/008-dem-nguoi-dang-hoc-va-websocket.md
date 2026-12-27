# 008 – Đếm "người đang học" trên Redis, đẩy thời gian thực bằng websocket + Redis pub/sub (không Kafka)
**Bối cảnh:** Study with me hiện số người đang học ở từng góc; Xin vía cần thấy vía mới ngay. Frontend gọi API qua rewrite
`/api/*` của Vercel, rewrite này **không** chuyển tiếp websocket. Upstash Redis gói miễn phí tính tiền theo số lệnh.
**Quyết định – đếm người:**
- Không heartbeat. Mỗi phiên **đăng ký một lần kèm giờ kết thúc dự kiến**: sorted set `study:{b1}:live`, member `<spot>|<hash>`,
  score = giờ kết thúc; khóa `study:{b1}:who:<hash>` giữ phiên hiện tại của người đó (một người một phiên). Bắt đầu / dừng =
  1 lệnh `EVAL`; đọc cả tòa nhà = 1 `ZRANGEBYSCORE`, cache 10 giây trong bộ nhớ + 20 giây ở CDN.
- Đóng tab: `sendBeacon` gửi dừng phiên; nếu không tới, phiên tự hết đúng giờ kết thúc (sai lệch tối đa một phiên).
- Redis chỉ giữ HMAC(`PRESENCE_SECRET`, id) – không có id thật. Số phút học ghi Postgres **do server tự tính**.
**Quyết định – websocket:**
- Endpoint `/ws` trong chính tiến trình API (thư viện `ws`), trình duyệt nối thẳng tên miền backend.
- Xác thực bằng **vé dùng một lần** lấy qua HTTP (`POST /api/realtime/ticket`, đi qua Vercel nên vẫn qua `originSecret`, rate limit):
  cookie `sid` thuộc tên miền Vercel nên không đi theo kết nối websocket. Vé gửi trong tin nhắn đầu, không nằm trên URL (không vào log).
- Kiểm tra `Origin` lúc bắt tay; giới hạn kết nối mỗi IP và mỗi bản sao; ping 30 giây; đóng `1001` khi tắt.
- Websocket **chỉ đẩy xuống**; thao tác ghi vẫn đi HTTP – không mở thêm đường ghi nào phải bảo vệ.
  (Ngoại lệ từ quyết định 009: chỗ đứng của người đang đi dạo.)
- Đồng bộ nhiều bản sao bằng **Redis pub/sub** (kết nối riêng cho subscribe). Không cần sticky session.
- Kênh `luck` và `lost` gửi **nội dung công khai mới nhất** (đọc lại sau COMMIT) thay vì chỉ báo "có thay đổi": trình duyệt khỏi
  tải lại danh sách, không vướng cache CDN. Web giữ thay đổi vừa nhận 3 phút để bản GET còn cache không ghi đè.
- Mất websocket → polling `GET /api/study/live` mỗi 60 giây.
**Vì sao không Kafka để đồng bộ:** sự kiện ở đây chỉ có giá trị vài giây, không cần lưu lâu hay đọc lại; Redis pub/sub có sẵn và đủ
cho vài bản sao; Kafka thêm một hệ phân tán phải vận hành (ADR 006). Nếu làm giai đoạn C, có thể ghi thêm `study.session.v1`,
`luck.gift.v1` sang Kafka cho consumer thống kê mà không đổi đường websocket.
**Hệ quả:** cần biến `PRESENCE_SECRET` (production bắt buộc), `VITE_WS_URL` cho frontend, Redis hỗ trợ `EVAL`, `GETDEL`, pub/sub.
Kiểm tra lại giới hạn thời gian kết nối / chế độ ngủ của gói host khi deploy.
