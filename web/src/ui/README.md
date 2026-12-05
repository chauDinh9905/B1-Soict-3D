UI dùng chung, không gắn với chức năng cụ thể nào:
- `components/` – `Panel.js`, sau này `Button.js`, `Toolbar.js`…
- `ui.css` – thành phần giao diện dùng chung theo `docs/UI.md` mục 5: `ui-fade--*`, `ui-glass`, `ui-nav`, `ui-pill`,
  `ui-round`, `ui-side` + `ui-badge`, `ui-pin`, `ui-panel` (tạm), chữ `ui-eyebrow`/`ui-brand`/`ui-area`/`ui-count`/`ui-note`/`ui-hint`.
- `components/FuncBar.js` – `addFunc(uiRoot, { icon, label, order, onClick })`: hàng icon chức năng chung (đáy màn hình; điện thoại: cột phải).
- `dom.js` – `h(tag, props, ...con)` dựng DOM, chữ luôn là text node.
- `icons.js` – icon nét SVG: `icon('study')` trả chuỗi `<svg>`. Thêm icon mới thì thêm vào `ICONS`.
- Biến màu, chữ, bo góc, tầng: `styles/tokens.css`. Font Lato: `styles/fonts.css` + `assets/fonts/`.
- Xem tất cả trên một trang: `npm run dev` rồi mở `/ui-kit.html` (chỉ khi dev, không vào bản build); thêm `#panel` để mở bảng.

Feature nào cũng có thể dùng; ngược lại `ui/` không được import feature.
