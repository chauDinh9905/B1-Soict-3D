# 009 – Người dùng nhìn thấy nhau khi đi dạo: vị trí gửi qua websocket, chỉ giữ trong bộ nhớ
**Bối cảnh:** cảnh 3D mới chỉ có bot, mỗi máy tự sinh một đám khác nhau. Cần người thật thấy nhau đi lại và chào nhau ngay lập tức.
Vị trí thay đổi liên tục và chỉ có giá trị trong khoảnh khắc đó. Upstash Redis gói miễn phí tính tiền theo số lệnh, host chỉ có 0,1 CPU.
**Quyết định:**
- Dùng lại websocket `/ws`, thêm kênh `presence:<tòa nhà>`. Đây là **ngoại lệ duy nhất** cho quy tắc "websocket chỉ đẩy xuống" (008):
  HTTP 5 lần / giây / người quá tốn, và tin này không ghi xuống đâu nên không cần các lớp bảo vệ của đường ghi.
- Vị trí nằm trong **bộ nhớ tiến trình** (`infra/presence.js`), không qua Postgres hay Redis. Một người đi 1 giờ là 18 nghìn tin:
  đưa qua Redis pub/sub sẽ ăn hết hạn mức của các tính năng khác.
- Trình duyệt gửi tối đa 5 lần / giây và chỉ khi có thay đổi. Server gộp theo nhịp 200 ms, chỉ phát phần thay đổi. Web vẽ trễ 300 ms để nội suy.
- Chặn lạm dụng: kiểm tra tọa độ và động tác, tối đa 60 người mỗi tòa nhà, quá 400 tin / 10 giây thì ngắt (`4429`), người nhận chậm bị bỏ nhịp.
- **Riêng tư:** mã trên kênh là ngẫu nhiên theo kết nối. Tên lấy từ tài khoản phía server (không giả tên được), chỉ khi đã xác thực email
  vì tên là chữ người dùng tự gõ (007), và tắt được bằng ô "Hiện tên tôi". Xem toàn cảnh thì không ai thấy mình.
- **Tương tác bằng động tác, không có chat chữ.** Chat tự do cần lọc, báo cáo và người duyệt theo 007; chưa đủ người làm.
- Người thật **đi xuyên qua nhau** được (khác bot): nếu chặn thì một người đứng ở cửa là khóa lối của cả phòng.
**Hệ quả:** chạy nhiều bản sao server thì chỉ thấy người nối vào cùng bản sao. Hiện production có một bản sao nên không ảnh hưởng.
Khi cần nhân bản: cho mỗi bản sao phát **một** gói gộp mỗi nhịp qua Redis, thay vì mỗi người một tin.
Server không kiểm tra tốc độ đi: sửa mã trình duyệt thì dịch chuyển được, chấp nhận vì không có gì để gian lận.
