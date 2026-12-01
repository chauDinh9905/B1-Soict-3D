# B1-Soict-3D – Website 3D tham quan ĐH Bách khoa Hà Nội

Bài tập lớn học phần IT4409 – Công nghệ web và dịch vụ trực tuyến.
Giai đoạn 1: khu vực quanh nhà B1. Kế hoạch: [`docs/PLAN.md`](docs/PLAN.md) · Backend: [`docs/BACKEND_PLAN.md`](docs/BACKEND_PLAN.md).

## Cần cài
Node.js LTS (≥ 22.13), Git + Git LFS, Docker (Windows: Docker Desktop bật WSL2; Linux: Docker Engine + plugin compose).

## Chạy thử (Windows và Linux giống nhau)
```bash
# 1. Hạ tầng: Postgres, Redis, Mailpit (hộp thư giả: http://localhost:8025)
docker compose up -d

# 2. Backend – terminal thứ nhất
cd server
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
npm install
npm run seed                  # tạo bảng + nạp nội dung từ web/public/data
npm run dev                   # http://localhost:3000/readyz

# 3. Frontend – terminal thứ hai
cd web
npm install
npm run dev                   # http://localhost:5173 (gọi /api qua proxy sang :3000)
```
Frontend vẫn chạy được khi chưa bật backend (dùng dữ liệu tĩnh), nhưng khi đó không có đăng nhập.

Tạo tài khoản admin đầu tiên: đăng ký trên web, rồi `cd server && npm run make-admin -- email@cua-ban.com`.

Chạy test backend: `cd server && cp .env.test.example .env.test && npm test` (cần `docker compose up -d`).

Chạy cả API trong Docker: `cp server/.env.docker.example server/.env.docker && docker compose --profile full up --build`.

## Các model 3D đã xuất (`web/public/models/buildings/b1/`)
| File `.glb` | Nội dung | Nguồn (.blend → collection) | Dựng bằng |
|---|---|---|---|
| `b1.glb` | Vỏ ngoài B1: các cánh nhà, tháp thang tròn, sảnh chính (vành, mái đón xe, cửa), mái, camera `Cam_Ref/Aerial/Lobby/Porch` (**không** gồm giảng đường) | `blender/buildings/b1/B1.blend` → `B1_Building`, loại `B1_Auditorium` | `build_b1.py` |
| `b1_sanh.glb` | **Sảnh trong** tầng 1: sảnh thông tầng, quầy lễ tân, cầu thang, thang máy, hành lang cánh nhà, camera `Cam_Sanh*` | `blender/buildings/b1/B1_Sanh.blend` → `B1_Sanh` | `build_sanh.py` |
| `b1_lophoc.glb` | **Tầng 2–3**: sảnh thang máy (chồng lên sảnh sau tầng 1), cầu thang nối tiếp, hai hành lang hết cánh nhà, cửa vào giảng đường ở tầng 3, camera `Cam_LopHoc*` | `blender/buildings/b1/B1_Sanh.blend` → `B1_LopHoc` | `build_sanh.py` (cùng file với sảnh) |
| `b1_giangduong.glb` | **Giảng đường** tầng 3–4 trong vành: ghế bậc thang, ban công, sân khấu, bảng, camera `Cam_Aud*` | `blender/buildings/b1/B1.blend` → `B1_Auditorium` (collection con của `B1_Building`) | `build_b1.py` (cùng file với vỏ ngoài) |

Bốn model **dùng chung một hệ tọa độ** (cùng `layout.py`), web gắn thẳng vào tòa nhà, không cần dịch. Khai báo trong `web/public/data/buildings/b1.json` (`model` và `interiors`); phòng trong (`sanh`, `lophoc`, `giangduong`) nạp nền sau vỏ ngoài và có nút "Vào …" trong bảng xem model.
Khi sửa code Blender phải **xuất lại glb** và commit cùng. `.glb` lưu bằng git thường (không qua LFS).

## Dựng và xuất model (chạy từ thư mục gốc repo)
```bash
# Vỏ ngoài + giảng đường: dựng một lần, xuất ra HAI glb
blender -b blender/buildings/b1/B1.blend -P blender/buildings/b1/build_b1.py --python-expr "import bpy; bpy.ops.wm.save_mainfile()"
blender -b blender/buildings/b1/B1.blend -P blender/tools/export_glb.py -- B1_Building web/public/models/buildings/b1/b1.glb exclude=B1_Auditorium
blender -b blender/buildings/b1/B1.blend -P blender/tools/export_glb.py -- B1_Auditorium web/public/models/buildings/b1/b1_giangduong.glb noextra

# Sảnh trong + tầng 2–3: dựng một lần (tự lưu B1_Sanh.blend), xuất ra HAI glb
blender -b blender/buildings/b1/B1_Sanh.blend -P blender/buildings/b1/build_sanh.py
blender -b blender/buildings/b1/B1_Sanh.blend -P blender/tools/export_glb.py -- B1_Sanh web/public/models/buildings/b1/b1_sanh.glb noextra
blender -b blender/buildings/b1/B1_Sanh.blend -P blender/tools/export_glb.py -- B1_LopHoc web/public/models/buildings/b1/b1_lophoc.glb noextra

# Render kiểm tra (không lưu .blend) -> blender/renders/
blender -b blender/buildings/b1/B1.blend -P blender/tools/render_views.py -- Cam_Ref Cam_Lobby Cam_Porch Cam_Aerial
blender -b blender/buildings/b1/B1_Sanh.blend -P blender/tools/render_views.py -- Cam_SanhEntry Cam_SanhPlan Cam_LopHoc2Lifts34 Cam_LopHoc2Plan
```
Quên `exclude=` thì giảng đường bị xuất trùng vào `b1.glb`.
Thứ tự khi sửa sảnh/giảng đường: sửa code `blender/buildings/b1/b1/` → dựng → xuất glb → xem ảnh render. Quy ước nhóm: `.blend` chỉ một người sửa tại một thời điểm, ưu tiên sửa script Python rồi chạy lại. Ghi chú thiết kế chi tiết: `.claude/CLAUDE.md`.

## Thư mục
| Thư mục | Dùng cho |
|---|---|
| `blender/` | Nguồn 3D: script dựng model, .blend, dữ liệu OSM, công cụ xuất |
| `web/` | Frontend (Vite + Three.js) và trang quản trị |
| `server/` | Backend (Node.js + Express + PostgreSQL + Redis) |
| `compose.yaml`, `deploy/` | Docker compose cho dev; (sau này) k6, Kubernetes |
| `docs/` | Kế hoạch, quy ước, hợp đồng API, quyết định kỹ thuật |
| `.claude/` | Ghi chú thiết kế mô hình B1 cho trợ lý AI |
