"""Va chạm (COL_*) và điểm đánh dấu (Spawn_*, Portal_*) cho chế độ đi bộ / avatar trên web.

COL_* lấy thẳng từ mesh hiển thị đã dựng (chỉ phần kết cấu: sàn, tường, cửa, lan can...), không vẽ lại bằng tay,
nên đổi kích thước thì va chạm tự theo. Quy ước tên và hướng: docs/CONVENTIONS.md mục 3.
"""
import bpy
from mathutils import Vector


def finish(ob):
    """Biến mesh thành vật va chạm: không vật liệu, không render."""
    ob.data.materials.clear()
    ob.hide_render = True
    ob.display_type = 'WIRE'
    return ob


def pad_floor(ob, pad=0.03):
    """Thêm bản nới rộng `pad` m của mọi mặt ngửa, để các mảnh sàn chồng mí. Nén Draco làm tròn toạ độ vài mm nên giữa
    hai mảnh kề nhau có khe; tia dò sàn của web trúng khe là rơi xuyên xuống tầng dưới."""
    me = ob.data
    verts = [tuple(v.co) for v in me.vertices]
    faces = [list(p.vertices) for p in me.polygons]
    for poly in me.polygons:
        if poly.normal.z < 0.9:
            continue
        pts = [me.vertices[i].co.copy() for i in poly.vertices]        # ngược chiều kim đồng hồ nhìn từ trên
        pts = [p for i, p in enumerate(pts) if (p - pts[i - 1]).length > 1e-4]
        if len(pts) < 3:
            continue
        idx = []
        for i, p in enumerate(pts):
            e0, e1 = (p - pts[i - 1]).to_2d().normalized(), (pts[(i + 1) % len(pts)] - p).to_2d().normalized()
            n0, n1 = Vector((e0.y, -e0.x)), Vector((e1.y, -e1.x))
            m = n0 + n1
            m = m / max(m.length_squared / 2, 0.5)                     # nối mí, chặn góc quá nhọn
            idx.append(len(verts))
            verts.append((p.x + m.x * pad, p.y + m.y * pad, p.z))
        faces.append(idx)
    me.clear_geometry()
    me.from_pydata(verts, [], faces)
    me.update()
    return ob


def rail_panel(p, q, zp, zq, h=1.25):
    """Tấm chắn kín theo lan can p -> q (chân ở zp, zq): tia va chạm của web lọt qua khe song, dưới tay vịn 0.95 m."""
    return [(p.x, p.y, zp), (q.x, q.y, zq), (q.x, q.y, zq + h), (p.x, p.y, zp + h)]


def collect(coll, name, sources, panels=()):
    """Gộp mặt của nhiều object trong coll thành mesh va chạm `name`.
    sources: [(tên object, None | tập vật liệu được lấy)]; panels: tứ giác thêm (rail_panel). Thiếu object hay không ra mặt nào thì báo lỗi ngay."""
    verts, faces = [], []
    for src, mats in sources:
        ob = coll.all_objects.get(src)
        if ob is None:
            raise KeyError(f'{name}: không thấy {src} trong {coll.name}')
        me, n0 = ob.data, len(faces)
        remap = {}
        for poly in me.polygons:
            if mats is not None and me.materials[poly.material_index].name not in mats:
                continue
            idx = []
            for vi in poly.vertices:
                if vi not in remap:
                    remap[vi] = len(verts)
                    verts.append(tuple(me.vertices[vi].co))
                idx.append(remap[vi])
            faces.append(idx)
        if len(faces) == n0:
            raise ValueError(f'{name}: {src} không có mặt nào thuộc {mats}')
    for quad in panels:
        faces.append(list(range(len(verts), len(verts) + len(quad))))
        verts.extend(quad)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    if '_Floor' in name:
        pad_floor(ob)
    return finish(ob)


def marker(coll, name, p, z, heading, **props):
    """Empty trên mặt sàn tại p (2D), cao z, nhìn theo `heading` (trục +Y cục bộ; -Z trong three.js, như camera)."""
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'ARROWS'
    ob.empty_display_size = 0.8
    ob.location = (p.x, p.y, z)
    ob.rotation_euler = Vector((heading.x, heading.y, 0.0)).to_track_quat('Y', 'Z').to_euler()
    for k, v in props.items():
        ob[k] = v
    coll.objects.link(ob)
    return ob
