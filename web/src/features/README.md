# features/ – module chức năng

Mỗi thư mục = 1 chức năng, có 1 file `XxxFeature.js` export class với:
```js
init(ctx)    // ctx = { config, bus, engine, assets, api, auth, realtime, world, uiRoot }
update(dt)   // tùy chọn, gọi mỗi khung hình
dispose()    // gỡ sự kiện, xóa DOM
```
Không import feature khác. Cần phối hợp → phát/nghe sự kiện trên `ctx.bus` (danh sách ở `core/EventBus.js`).
CSS riêng của feature để cạnh nó (`hotspots.css`) và import trong file JS.

| Feature | Trạng thái | Phụ trách |
|---|---|---|
| loading | chạy được (bản tối thiểu) | |
| navigation | orbit; đi bộ WASD với nhân vật nam, animation và góc nhìn thứ nhất/thứ ba | |
| hotspots | TODO | |
| info-panel | TODO | |
| study | chạy được: nút "Cùng học", chọn góc, Pomodoro + âm thanh nền, số người mỗi góc (hỏi lại mỗi 60 giây), ghim 3D | Nam |
| via | chạy được: nút "Xin vía", danh sách môn, xin / cho vía, lượt của tôi, ghim trên bảng giảng đường | Nam |
| crowd | chạy được: bot đi quanh B1, trong sảnh, tầng 2–3; bot có việc riêng (giảng bài, ghi bài, tự học, đợi thang...); có nhãn "Bot", vẫy tay khi người chơi tới gần hoặc vẫy trước (phím C); cả đám đông vẽ bằng vài lệnh (`character.js`, `poseBank.js`), chỉnh số lượng ở `CONFIG.CROWD` | Nam |
| people | chạy được: người thật đang đi dạo thấy nhau theo thời gian thực (kênh `presence`), có tên, vẫy tay thì người đứng gần nhận thông báo và chào lại được; chấm đỏ và số người trên bản đồ nhỏ | |
| tour | TODO | |
| minimap | TODO | |
| feedback | TODO (cần backend) | |
| lost-items | chạy được: nút "Thất lạc", bảng danh sách / đăng tin / tin của tôi, ghim 3D | Ninh |
| auth | nối `AuthSession` với `auth:changed`; form ở `HomeFeature`, màn tài khoản ở `account/` | |
