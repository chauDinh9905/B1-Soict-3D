# Chốt phong cách giao diện – Tham quan 3D nhà B1

Bản nháp ngày 2026-12-02, soạn từ ba ảnh mẫu trong `docs/ui/`. **Trạng thái: nháp, chờ nhóm duyệt** (các câu hỏi mở ở mục 10). Mọi người (và AI của họ) đọc file này trước khi viết giao diện; mục nào ghi "chưa có mẫu" thì hỏi Nam trước khi tự quyết.

| Ảnh mẫu | Dùng để chốt |
|---|---|
| [`ui/4-mau-va-font.png`](ui/4-mau-va-font.png) | Màu, font, nút, quy tắc dùng màu |
| [`ui/6-trang-chu.png`](ui/6-trang-chu.png) | Trang chủ, icon điều hướng, nền fade tối, cảnh chiều tối |
| [`ui/7-mobile-di-trong-sanh.png`](ui/7-mobile-di-trong-sanh.png) | Giao diện khi đang đi trong sảnh trên điện thoại |

Font Lato đã nằm trong repo (`web/src/assets/fonts/`). Các file nguồn dựng ảnh mẫu còn lại (HTML mẫu, logo, ảnh nền) **chưa nằm trong repo**; Nam giữ.

---

## 1. Tám nguyên tắc

1. **Không có thanh cố định.** Không thanh tiêu đề, không sidebar, không khung dính ở góc. Giao diện nổi trên cảnh 3D.
2. **Điều hướng = hàng icon tròn kèm nhãn nhỏ**, đặt trên nền **fade tối** (đen xanh mờ dần), không có nền đặc.
3. **Chức năng mở thành bảng khi cần**, mỗi lúc **một bảng**, đóng lại thì trả toàn bộ màn hình cho cảnh 3D.
4. **Xanh đen là nền, đỏ là hành động chính, vàng chỉ để nhấn.** Mỗi màn hình chỉ có **một** nút đỏ.
5. **Một font duy nhất: Lato**, tự chứa trong dự án.
6. **Ưu tiên điện thoại:** chỗ chạm tối thiểu 44 px, tránh tai thỏ và thanh home.
7. **Icon vẽ bằng nét (SVG), không dùng emoji.** Emoji mỗi hệ điều hành vẽ một kiểu, phá phong cách.
8. **Chữ tiếng Việt có dấu, câu ngắn, xưng "bạn".** Nhãn dưới icon tối đa 10 ký tự.

---

## 2. Màu

Lấy trực tiếp từ template PowerPoint HUST (`hust_powerpoint_template_part04`).

| Biến | Mã | Dùng cho |
|---|---|---|
| `--navy` | `#003366` | Nền chính, tiêu đề, mục đang chọn (trên nền sáng) |
| `--red` | `#C02034` | **Nút chính duy nhất** của màn hình, dải nhấn |
| `--gold` | `#E59C0A` | Số đếm, icon đang chọn, nhãn nhỏ, vòng đích trên sàn |
| `--dark` | `#030A1C` | Nền tối nhất (đáy trang, cuối fade) |
| `--ink` | `#1A2433` | Chữ trên nền sáng (trang quản trị) |
| `--muted` | `#5C6778` | Chữ phụ trên nền sáng |
| `--paper` | `#F3F5F8` | Nền trang quản trị |
| `--line` | `#D5DCE6` | Đường kẻ trên nền sáng |
| `--on-dark` | `#C9D6EC` | Chữ phụ trên nền tối |
| `--on-dark-2` | `#B9C8E0` | Nhãn icon trên nền tối |

**Độ tương phản (đã tính):**

| Cặp | Tỉ lệ | Dùng được? |
|---|---|---|
| Trắng trên xanh đen | 12,6 | Có |
| Trắng trên đỏ | 6,0 | Có (chữ nút) |
| **Vàng trên xanh đen** | 5,5 | Có |
| Vàng trên `--dark` | 8,5 | Có |
| **Vàng trên nền trắng** | **2,3** | **Không.** Không bao giờ dùng vàng làm màu chữ trên nền sáng |
| Xanh đen trên vàng | 5,5 | Có (số đếm: nền vàng, chữ xanh đen) |
| `--on-dark` trên `--dark` | 13,5 | Có |

Quy tắc phụ: vàng trên nền sáng chỉ được làm **nền** của ô có chữ xanh đen hoặc làm vạch nhấn, không làm chữ.

---

## 3. Chữ

**Lato 2.015** (`Lato-Regular` 400, `Lato-Bold` 700, `Lato-Black` 900), giấy phép OFL.

> **Không dùng link Google Fonts.** Bản Google phục vụ thiếu dải U+1EA0–1EF1 nên ạ, ả, ấ, ầ… rơi sang font khác, nhìn lệch. Đã kiểm tra: file Lato 2.015 trong `nguon/fonts/` đủ 134 ký tự tiếng Việt có dấu.

| Vai trò | Cỡ / dòng | Đậm | Khác |
|---|---|---|---|
| Tiêu đề trang chủ (máy tính) | 84 px / 1,02 | 900 | `letter-spacing: -0.022em`; từ nhấn màu vàng |
| Tiêu đề trang chủ (điện thoại) | `clamp(40px, 11vw, 56px)` | 900 | *đề xuất, chưa có mẫu* |
| Dòng nhỏ phía trên tiêu đề | 12 px | 700 | HOA, `letter-spacing: .42em`, vàng |
| Mô tả | 16 px / 1,55 | 400 | `--on-dark`, rộng tối đa 520 px |
| Tên thương hiệu | 13 px | 900 | HOA, `.24em` |
| Nhãn nút pill | 13 px | 900 | HOA, `.14em` |
| Tiêu đề bảng | 16 px | 900 | |
| Nhãn dưới icon | 12 px (điện thoại 11 px) | 700 | `--on-dark-2` |
| Tên khu vực khi đi dạo | 17 px | 900 | kèm dòng nhỏ vàng 11 px, HOA, `.2em` |
| Nội dung | 15 px / 1,35 | 400 | |
| Ghi chú | 12 px | 400 | |
| Số đếm | 15 px | 900 | `font-variant-numeric: tabular-nums` |

**Đặt file font:** `web/src/assets/fonts/` + `web/src/styles/fonts.css` (`@font-face`, `font-display: swap`, đường dẫn tương đối để Vite xử lý; **không** đặt trong `public/` rồi gọi `/fonts/…` vì `vite.config.js` dùng `base: './'`). **Đã làm (2026-12-04):** 3 file woff2 rút gọn Latin + Việt, tổng ~107 KB (TTF gốc ~1,98 MB), đủ 134 chữ có dấu; lệnh dựng lại ở `web/src/assets/fonts/README.md`.

---

## 4. Biến CSS (dán vào `web/src/styles/tokens.css`)

```css
:root {
  /* màu */
  --navy: #003366;  --red: #C02034;  --gold: #E59C0A;  --dark: #030A1C;
  --ink: #1A2433;   --muted: #5C6778; --paper: #F3F5F8; --line: #D5DCE6;
  --on-dark: #C9D6EC; --on-dark-2: #B9C8E0;
  /* kính mờ tối */
  --glass: rgb(4 18 42 / .42);
  --glass-solid: rgb(4 18 42 / .88);      /* bảng lớn, máy yếu */
  --glass-line: rgb(255 255 255 / .18);
  --blur: blur(10px);
  /* chữ */
  --font: "Lato", system-ui, "Segoe UI", sans-serif;
  /* hình */
  --r-panel: 14px; --r-btn: 10px; --r-pill: 50px; --r-round: 50%;
  --touch: 44px;
  /* tầng */
  --z-fade: 1; --z-hud: 2; --z-panel: 3; --z-toast: 10; --z-loading: 100;
}
```

Biến cũ `--c-accent` (`#b3141b`), `--c-bg`, `--c-line`, `--c-text` trong `global.css` được thay bằng bộ trên; chỉ để lại bí danh tạm cho tới khi mọi feature đã chuyển xong.

---

## 5. Thành phần

Tên class gợi ý có tiền tố `ui-`, đặt trong `web/src/ui/ui.css`. Số đo lấy đúng từ ảnh mẫu.

### 5.1 Nền fade tối
Dùng thay thanh. Ba loại, đều `pointer-events: none`, nằm dưới icon và trên cảnh 3D.

| Loại | Kích thước | Gradient |
|---|---|---|
| Trên (máy tính) | cao 200 px | `rgb(2 8 24 / .85)` → trong suốt |
| Dưới (máy tính) | cao 270 px | trong suốt → `rgb(3 10 28 / .72)` ở 45% → `rgb(3 10 28 / .97)` |
| Trên (điện thoại) | cao 190 px | `rgb(2 10 28 / .88)` → `.45` ở 55% → trong suốt |
| Dưới (điện thoại) | cao 330 px | trong suốt → `rgb(2 10 28 / .6)` ở 45% → `.93` |
| Phải (điện thoại) | rộng 110 px | `radial-gradient(ellipse 100% 55% at 100% 62%, rgb(2 10 28 / .72), transparent)`, làm nền cho cột icon bên phải |

### 5.2 Kính mờ (`ui-glass`)
`background: var(--glass); border: 1px solid var(--glass-line); backdrop-filter: var(--blur)`.
Chỉ dùng cho **vật nhỏ** (nút tròn, nút phụ, ô đăng nhập). Bảng lớn dùng `--glass-solid` vì làm mờ vùng rộng tốn GPU trên điện thoại yếu.

### 5.3 Icon điều hướng (`ui-nav`)
- Vòng tròn **50 px**, viền `1px rgb(255 255 255 / .2)`, nền `rgb(255 255 255 / .05)`.
- Icon SVG **22 px**, nét 1,7, đầu nét tròn, màu `currentColor`.
- Nhãn bên dưới 12 px, đậm 700, `--on-dark-2`; cách icon 8 px.
- **Đang chọn:** nhãn trắng, icon và viền vàng, vòng sáng `0 0 0 4px rgb(229 156 10 / .16)`.
- Hàng icon đặt giữa, cách đáy 24 px, mỗi mục rộng 82 px, khoảng cách 46 px.
- Bộ icon đề xuất: Trang chủ · Đi dạo · Giảng đường · Cùng học · Xin vía · Thất lạc.

### 5.4 Nút pill (`ui-pill`)
Cao 46 px, bo `--r-pill`, lề ngang 28 px, chữ 13 px / 900 / HOA / `.14em`.
- **Chính:** nền `--red`, chữ trắng, bóng `0 8px 30px rgb(192 32 52 / .5)`. Mỗi màn hình một nút.
- **Phụ:** kính mờ (5.2).
- Có thể kèm icon 17 px phía trước hoặc sau.

### 5.5 Nút tròn (`ui-round`)
44 px, kính mờ, icon 22 px. Dùng cho: quay lại, bản đồ, chạy. Nút chạy trên điện thoại lớn hơn, 64 px.

### 5.6 Cột icon bên phải (điện thoại)
Cách mép phải 14 px, các mục cách nhau 14 px, mỗi mục là nút tròn 44 px + nhãn 11 px (có bóng chữ đen để đọc trên nền 3D).
**Huy hiệu số** (`ui-badge`): nền vàng, chữ xanh đen, 11 px / 900, rộng tối thiểu 20 px, bo 10 px, đặt góc trên phải của nút tròn, `z-index` cao hơn nút.

**Nút đổi chế độ** (`viewer-mode`): trên điện thoại luôn hiện ngay dưới logo, "Đi dạo" khi đang xoay quanh và "Toàn cảnh" khi đang đi dạo. Không giấu chức năng này trong bảng "Địa điểm". Bên cạnh là nút **Bản đồ** (`minimap`), thu gọn sẵn, chạm để mở bản đồ nhỏ (màn ngang: ở góc phải). Khi đi dạo, không đặt gì lâu dài ở 1/3 giữa màn hình theo chiều ngang, trừ hàng nút ở đáy và thanh trên cùng: đó là hướng người chơi đang nhìn.

**Đi dạo ở màn ngang:** cột / hàng chức năng gom thành một nút "Chức năng" cạnh nút chạy; chạm để bung, chọn xong hoặc chạm ra ngoài thì gom lại. Đang chạy đồng hồ Cùng học thì nút này hiện giờ còn lại.

### 5.7 Nhãn gắn vào vật trong cảnh (pin)
Viên thuốc nền `rgb(0 51 102 / .92)`, viền trắng `.25`, chữ 12 px / 700; dây trắng 1 px dài 22 px; chấm vàng 11 px có vòng `0 0 0 5px rgb(229 156 10 / .3)`. Đặt **phía trên** vật, không đè lên chữ hoặc logo của vật. Dùng cho quầy lễ tân, bảng môn, góc học, tin thất lạc (qua `Anchor3D`).

**Nhãn trên đầu nhân vật:** bot dùng nền kính tối và luôn có chữ "Bot"; **người thật** dùng nền `--gold`, chữ `--navy`, viền trắng, chữ là tên hiển thị hoặc "Khách 123". Trên bản đồ nhỏ, người thật là chấm `--red`, số người là huy hiệu trên nút "Bản đồ".

### 5.8 Cần điều khiển và vòng đích (điện thoại)
- **Cần:** vòng 132 px, viền `1,5px rgb(255 255 255 / .42)`, nền thoải trắng `.04 → .13`; núm trắng 54 px có vòng vàng `0 0 0 6px rgb(229 156 10 / .45)`; bốn mũi tên chỉ hướng. Đặt cách trái 34 px, cách đáy 60 px.
- **Vòng đích trên sàn:** ellipse bẹt theo phối cảnh, viền vàng 3,5 px, ruột vàng `.28`, vòng ngoài trắng `.55`, chấm trắng giữa, mũi tên vàng phía trên. Nối với chân người chơi bằng **đường chấm vàng** (nét 5 px, `dasharray 2 17`).
- Dòng gợi ý dưới cùng 12 px `--on-dark-2`: "Kéo cần để đi · chạm sàn để tới đó · vuốt để nhìn". Chỉ hiện vài lần đầu, sau đó ẩn.

---

## 6. Bố cục từng màn hình

### 6.1 Trang chủ – có mẫu (`6-trang-chu.png`)
Từ trên xuống, tất cả căn giữa trừ hai góc:
- Góc trái trên: huy hiệu nhỏ + chữ `BÁCH KHOA 3D` (13 px, 900, `.24em`). Góc phải trên: ô kính "Đăng nhập" cao 36 px, bo pill. **Chỉ hai thứ này ở góc.**
- Dòng nhỏ vàng → tiêu đề hai dòng (từ nhấn màu vàng) → mô tả → hai nút pill (chính đỏ "Vào tham quan", phụ kính "Xem toàn cảnh").
- Hàng icon điều hướng ở đáy, trên nền fade dưới.
- Nền: cảnh 3D B1 lúc chập tối (mục 7), kèm **vòng chấm đỏ rất mờ** lấy từ template HUST ở hai bên tiêu đề. Ba tầng: cảnh → fade → chữ.
- Tiêu đề trong ảnh ("Bách khoa, ghé lúc nào cũng được.") chỉ là nội dung tạm.

### 6.2 Đang đi dạo trên điện thoại – có mẫu (`7-mobile-di-trong-sanh.png`)
- Trên: nút tròn quay lại (trái), tên khu vực ở giữa, nút tròn bản đồ (phải), trên nền fade trên.
- Giữa: cảnh 3D chiếm toàn bộ. Pin gắn vào vật quan trọng. Vòng đích khi người chơi chạm sàn.
- Phải: cột icon Cùng học, Xin vía, Thất lạc (có huy hiệu số).
- Dưới: cần điều khiển trái, nút chạy phải, dòng gợi ý, tất cả trên nền fade dưới.
- Chừa `env(safe-area-inset-*)` cho tai thỏ và thanh home.

### 6.3 Đang tham quan trên máy tính – **chưa có mẫu**
Áp dụng nguyên tắc 1–4: hàng icon (5.3) ở đáy, cảnh 3D toàn màn hình, nút tròn quay lại / bản đồ ở góc trên. Cần dựng mẫu và duyệt trước khi làm.

### 6.4 Bảng chức năng (Cùng học, Xin vía, Thất lạc, Xem model) – **chưa có mẫu**
Tạm chốt hướng: bảng **kính tối** (`--glass-solid`), bo `--r-panel`, tiêu đề 16 px / 900, viền dưới mảnh đỏ, nút bên trong theo 5.4, số đếm nền vàng chữ xanh đen. Mở từ icon, **một bảng một lúc**, nút đóng ở góc bảng.
Trên máy tính bảng nằm cạnh phải; trên điện thoại trượt lên từ đáy, cao tối đa 70% để còn thấy cảnh. Bản hiện tại (`study`, `via`, `viewer`) đang là bảng trắng và phải đổi theo.

### 6.5 Màn hình chờ – **chưa chốt**
Mẫu cũ đã bị bỏ. Hướng nhất quán: nền `--navy` + vòng chấm HUST, thanh tiến độ vàng, một dòng chữ. Dựng lại mẫu nếu muốn chốt.

---

## 7. Cảnh 3D chiều tối (trang chủ)

Đã thử và chụp trên chính model; các số dưới đây tái tạo đúng ảnh `6-trang-chu.png`.

| Thành phần | Giá trị |
|---|---|
| Trời | Gradient dọc (texture canvas): `#030b1f` 0 → `#0b2552` .35 → `#3b3566` .6 → `#a63a52` .76 → `#e8894a` .86 → `#f6bd63` 1 |
| Sương mù | màu `#4a3a62`, gần 130, xa 700 |
| Nắng | màu `#ff9a5c`, cường độ 1,5, vị trí (110, 45, −70) |
| Trời phản chiếu (hemi) | trời `#6f86c8`, đất `#241c2c`, cường độ 0,9 |
| Môi trường | `environmentIntensity = 0.18` |
| Mặt đất | `#2b2a3a` |
| Cửa kính (mọi vật liệu tên `*Glass*`) | `emissive #ffb45a`, cường độ 0,55 → cửa sổ sáng đèn |
| Camera | vị trí (−7, 5, −112), nhìn (0, 37, 0), fov 52 |

Sửa ở `web/src/world/Lighting.js` (tạo hàm riêng, ví dụ `applyDusk(world)` / `applyDay(world)`, không ghi cứng đè bản ban ngày). **Chưa quyết** chiều tối chỉ dành cho trang chủ hay cả lúc tham quan (xem mục 10).

Góc mobile trong sảnh: lấy `Cam_SanhEntry`, hạ độ cao mắt về 2,4 m, fov 72 cho khung dọc.

---

## 8. Quy tắc viết code

1. **Không viết mã màu (`#...`, `rgb(...)`) trong CSS của feature.** Dùng biến ở mục 4. Ngoại lệ duy nhất: dải gradient fade ở `ui.css`.
2. **Dùng lại thành phần chung** (`ui-glass`, `ui-pill`, `ui-round`, `ui-nav`, `ui-badge`, `ui-fade--*`); không chép lại số đo vào CSS của feature.
3. **Icon** nằm trong `web/src/ui/icons.js` (chuỗi SVG nét, 24×24, `stroke: currentColor`). Không emoji, không icon font, không thư viện icon mới (muốn thêm phải hỏi nhóm).
4. **Một bảng một lúc:** feature mở bảng phát `ui:panel { id }`; mọi feature khác nghe và tự đóng bảng của mình (feature không import nhau).
5. **Thứ tự tầng** dùng đúng biến `--z-*`, không tự đặt số.
6. **Chữ người dùng nhập** luôn gán bằng `textContent`. Số hiển thị dùng `toLocaleString('vi-VN')`.
7. **Điện thoại:** điểm ngắt duy nhất `max-width: 700px`; chỗ chạm ≥ `--touch` (44 px); chừa `env(safe-area-inset-*)`.
8. **Chuyển động** tôn trọng `prefers-reduced-motion`.
9. **Hạ cấp kính mờ** khi máy yếu: bảng lớn dùng `--glass-solid`, không dùng `backdrop-filter`.
10. Trang quản trị (`web/admin/`) dùng bản **sáng**: nền `--paper`, chữ `--ink`, nút chính đỏ, mục chọn xanh đen. Cùng font, cùng nút.

---

## 9. Chuyển đổi code hiện tại (đề xuất thứ tự và người làm)

| # | Việc | Người đề xuất | Ghi chú |
|---|---|---|---|
| 1 | `tokens.css`, `fonts.css`, `ui.css`, `icons.js`; thay biến cũ trong `global.css` | Nam, **Ninh duyệt** | **Đã làm** (nhánh `feature/ui-tokens`). Xem thử: `/ui-kit.html` khi `npm run dev`. Biến cũ `--c-*` còn là bí danh tạm |
| 2 | Đổi `study`, `via` sang bảng kính tối + hàng icon | Nam | Hiện là bảng trắng, chiếm góc |
| 3 | Đổi `viewer` (bảng "Xem model") | Nam | Gom vào icon "Đi dạo" / "Giảng đường" thay cho bảng dài bên trái. **Điện thoại: đã làm** (nút Địa điểm trong cột phải, bảng trượt từ đáy); máy tính vẫn là bảng bên trái |
| 4 | Trang chủ (landing) + `applyDusk` | Nam | Hiện web mở thẳng vào cảnh 3D, chưa có trang chủ |
| 5 | Cần điều khiển, vòng đích | **Toàn** | **Đã làm cần, nút chạy, vuốt để nhìn** (`features/navigation/TouchControls.js`). Vòng đích (chạm sàn để tới đó) chưa làm, chờ chốt mục 10.2 |
| 6 | Pin gắn vật (lễ tân, bảng môn, góc học, tin thất lạc) | Ninh | Qua `Anchor3D` |
| 7 | Mẫu máy tính khi đang tham quan + mẫu bảng chức năng | cần dựng mẫu, rồi duyệt | Mục 6.3, 6.4 |

---

## 10. Chưa chốt – cần hỏi nhóm

1. **Góc nhìn khi đi dạo:** mẫu 7 là góc nhìn thứ nhất, còn file phân công ghi avatar **góc nhìn thứ ba** (thấy nhân vật giữa màn hình). Chọn một, vì ảnh hưởng vị trí cần điều khiển và vòng đích.
2. **Chạm sàn để tới đó** (vòng đích) chưa có trong kế hoạch tuần này. Làm hay bỏ?
3. **Chiều tối** chỉ cho trang chủ hay cả khi tham quan? Trong giảng đường và sảnh, ánh sáng ban ngày nhìn dễ hơn.
4. **Màn hình chờ** (mục 6.5) và **mẫu máy tính khi đang tham quan** (6.3, 6.4) chưa có mẫu.
5. **Nhãn chức năng:** "Cùng học" (thay cho "Study with me" trên icon) có ổn không?
6. **Logo và vòng chấm** lấy từ template HUST trong Downloads, đang chỉ dùng trong dự án của trường. Nếu đưa web ra ngoài trường, cần xem quy định nhận diện thương hiệu của trường.

---

## Phụ lục – thư mục `nguon/` (chưa đưa vào repo)

| Đường dẫn | Nội dung |
|---|---|
| `mock-trang-chu-va-mobile.html` | Mẫu 6 và 7. Thêm `?v=home` hoặc `?v=walk` |
| `mock-manh-A-B-C.html` | Ba kiểu cũ (A, B, C), màn hình chờ cũ, tờ màu (`?v=kit`). Đã bỏ, giữ để tham khảo |
| `fonts/` | Lato Regular, Bold, Black (2.015, OFL) |
| `hinh/` | Logo HUST, vòng chấm, ba ảnh nền 3D chụp từ web |
