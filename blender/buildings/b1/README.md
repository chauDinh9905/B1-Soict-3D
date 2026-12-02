Mọi thứ riêng của nhà B1.

| Đường dẫn | Nội dung |
|---|---|
| `B1.blend` | Vỏ ngoài (`B1_Building`) → `b1.glb`; giảng đường (`B1_Auditorium`, nằm trong `B1_Building`) → `b1_giangduong.glb` |
| `B1_Sanh.blend` | Sảnh trong (collection `B1_Sanh`) → `b1_sanh.glb`; tầng 2–3 (`B1_LopHoc`) → `b1_lophoc.glb` |
| `build_b1.py`, `build_sanh.py` | Entry dựng hai file trên |
| `b1/` | Package Python: `layout` (footprint), `wings`, `lobby`, `tower`, `rooftop`, `auditorium`, `sanh`, `lophoc`, ... |
| `ref/` | Ảnh tham chiếu, sketch |
| `textures/` | Texture sảnh và tầng 2–3 (đá hoa `marble.jpg`, gạch `tile_*.jpg`, trần `ceiling_grid.jpg`; tự sinh nếu thiếu) |
| `_backup/` | Bản cũ trước các lần đổi lớn |

File glb xuất ra: `web/public/models/buildings/b1/` (xem `README.md` gốc repo).
Va chạm `COL_*`, `Spawn_*`, `Portal_*`: `b1/collision.py` (xem `docs/CONVENTIONS.md` mục 3). Chưa có Empty `POI_*` cho hotspot.
