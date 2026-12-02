"""Tầng 2 và 3 của B1 (sảnh thang máy + hai hành lang cánh nhà): dựng cùng B1_Sanh.blend, xuất ra
web/public/models/buildings/b1/b1_lophoc.glb.

Ý bố cục lấy từ bản của Ninh (2026-12), dựng lại trên footprint tham số (layout.py). Ảnh ref tầng 2–3 nằm ngoài repo
(thư mục "2nd, 3rd" của user, 9 ảnh); mỗi camera ghi tên ảnh nó bám theo.
  - Sảnh thang máy chồng thẳng lên sảnh sau tầng 1 (sanh.Hall): thang 3–4 trên tường đông, thang 1–2 trên tường
    chéo phía tây, cầu thang chữ U góc đông nam (vế thang nối tiếp vế tầng 1), phòng giữa (trên phòng 104) có cửa
    ra lối đi cầu thang, góc tây nam có 2 cửa đôi (ảnh ffd30f6c, a57e602b).
  - Góc tây nam bên trái (nhìn từ cầu thang) được lấp bằng một tường xéo (user vẽ, giải pháp tạm, không theo ref):
    từ góc khối phòng giữa tới tường 2 cửa đôi; 2 cửa dồn sang phần tường còn lại. Phần sau tường không dựng.
  - Tầng 2: sàn gạch xám, ốp đá trắng vân vàng quanh thang (ảnh 1d44bffd, 44deab09). Tầng 3: sàn gạch kem, ốp nâu
    (ảnh a74b6cd4, 27b0651e). Trần thả ô 0.6 m, đèn panel vuông.
  - Phía bắc sảnh: tầng 2 là mảng tường trên lỗ mở của sảnh thông tầng; tầng 3 là tường sân khấu giảng đường.
  - Hành lang chạy dọc mặt trước mỗi cánh tới hết cánh (ARM_LEN), cuối có cửa sổ (cột cửa sổ nhỏ mặt hồi).
    Phòng học chưa dựng bên trong: mỗi nhịp mặt đứng (BAY_W) một cửa đóng. Tầng 3 có cửa vào giảng đường
    cạnh sân khấu (ảnh 6b47fdcc, 80657d0f; lỗ cửa ở auditorium.py).
  - Cầu thang dừng ở tầng 3 (lan can quanh giếng); từ tầng 4 trở lên chưa làm.

Toạ độ dùng chung với sanh.py: Frame (x đông, d dọc trục quạt), side(k, s, q) dọc cạnh quạt / cánh nhà
(q = khoảng cách từ mặt trước cánh vào trong), Hall.r(a, b) khung cầu thang.
"""
import math
import os

import bpy
from mathutils import Vector

from . import layout
from .auditorium import DOOR_H, DOOR_R, fan_of
from .auditorium import WALL_T as AUD_T
from .collision import collect, rail_panel
from .config import FLOOR_H, PIL_W, level_top
from .lobby import BASE_H
from .materials import image_material, principled
from .meshkit import MB, box_uv, collection, prism
from .sanh import (CORR, D_OPEN, DOOR_W1, HALL_S, LIFTS_E, LIFTS_W, LOGO_D, MARBLE_D, MARBLE_W, N_RISE,
                   PASS_A, R104_X, REAR_A, REAR_B, STAIR_A1, STAIR_A2, STAIR_B0, TREAD, UPPER_T, WALL,
                   Geo, Hall, clip, door, inside, lift_wall, make_sanh_materials, quad, seg_rect, stair_panels,
                   wall_run)

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.join(os.path.dirname(HERE), 'textures')

LEVELS = (2, 3)
CEIL_H = 3.0                # trần sảnh trên mặt sàn
CORR_CEIL_H = 2.75          # trần hành lang thấp hơn, có dầm ở miệng (ảnh 44deab09)
SLAB = 0.06                 # mặt sàn từ zf - SLAB (trên trần tầng dưới, không trùng mặt)
SK0, SK1 = 0.05, 0.08       # lớp tường trong dọc mặt trước cánh (q): không chạm mặt kính vỏ ngoài ở q = 0
CLAD_H = {2: 2.85, 3: 2.7}
STYLE = {
    2: dict(wall='B1_LHWall2', floor='B1_LHTileGrey', tile=0.6, clad='B1_SanhMarble'),
    3: dict(wall='B1_LHWall3', floor='B1_LHTileCream', tile=0.5, clad='B1_LHLiftBrown'),
}
ROOM_DOOR = (2.6, 1.3)      # cửa phòng: mép xa cách đường chia nhịp 2.6 m, rộng 1.3 m
R204_DOOR = (-6.35, -5.15)  # cửa đôi khung xám ra lối đi cầu thang (ảnh a57e602b)
SEAL_S = 1.7                # tường xéo lấp góc tây nam gặp tường 2 cửa đôi ở đây (m từ P3, hướng về P4)
LH_WEST_DOORS = [(2.8, 4.1), (5.2, 6.5)]   # 2 cửa đôi tầng 2–3 (m từ P3), chia đều đoạn tường còn lại
PASS_WIN = (-0.25, 1.65)    # cửa sổ cuối lối đi giữa phòng và cầu thang (x)
# đầu tường kem mặt tiền sảnh (lobby.build_f1, cao tới 8.1 m) lấn ~0.5 m vào hành lang tầng 2 chỗ vành gặp cánh:
# bọc bằng một trụ (s tính từ cuối vành, q sâu tới đâu)
PIER = (-2.65, 0.17, 0.55)


# ---------------------------------------------------------------- vật liệu, ảnh
def make_tile(path, base, joint, jw, var, size=256, seed=3):
    """Một viên gạch / ô trần (lặp liền mép): nền lốm đốm nhẹ, ron ở hai mép."""
    import numpy as np
    rng = np.random.default_rng(seed)
    low = rng.random((9, 9))
    t = np.linspace(0, 8, size, endpoint=False)
    i0 = t.astype(int)
    f = t - i0
    a = low[i0][:, i0] * (1 - f)[None, :] + low[i0][:, i0 + 1] * f[None, :]
    b = low[i0 + 1][:, i0] * (1 - f)[None, :] + low[i0 + 1][:, i0 + 1] * f[None, :]
    mot = (a * (1 - f)[:, None] + b * f[:, None] - 0.5) * var + (rng.random((size, size)) - 0.5) * var * 0.5
    rgb = np.stack([np.full((size, size), c) + mot for c in base], axis=-1)
    w = max(1, int(round(jw * size / 2)))
    for c in range(3):
        rgb[:w, :, c] = rgb[-w:, :, c] = rgb[:, :w, c] = rgb[:, -w:, c] = joint[c]
    rgba = np.concatenate([rgb.clip(0, 1), np.ones((size, size, 1))], axis=-1).astype(np.float32)
    img = bpy.data.images.new(os.path.basename(path), size, size)
    img.pixels.foreach_set(rgba[::-1].ravel())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.filepath_raw = path
    img.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 90
    img.save()
    bpy.data.images.remove(img)


def make_lophoc_materials():
    make_sanh_materials()
    principled('B1_LHWall2', (0.86, 0.85, 0.78), 0.85)
    principled('B1_LHWall3', (0.84, 0.74, 0.52), 0.85)
    principled('B1_LHLiftBrown', (0.17, 0.055, 0.03), 0.2, coat=0.6)
    principled('B1_LHLed', (1.0, 1.0, 1.0), 0.3, emission=((1.0, 1.0, 0.97), 8.0))
    tiles = (('B1_LHTileGrey', 'tile_grey.jpg', (0.40, 0.43, 0.46), (0.55, 0.57, 0.60), 0.012, 0.05, 0.25),
             ('B1_LHTileCream', 'tile_cream.jpg', (0.78, 0.71, 0.60), (0.64, 0.58, 0.48), 0.014, 0.04, 0.2),
             ('B1_LHCeiling', 'ceiling_grid.jpg', (0.92, 0.92, 0.90), (0.66, 0.67, 0.67), 0.03, 0.03, 0.9))
    for name, fname, base, joint, jw, var, rough in tiles:
        path = os.path.join(TEX, fname)
        if not os.path.exists(path):
            make_tile(path, base, joint, jw, var)
        image_material(name, path, rough=rough, coat=0.3 if rough < 0.5 else 0.0)


def plan_uv(ob, origin, e1, e2, size):
    """UV mặt nằm ngang theo hệ trục e1, e2 (gạch thẳng hàng với tường sảnh / hành lang), mỗi `size` m = 1 ô ảnh."""
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            p = Vector((co.x, co.y)) - origin
            uv.data[li].uv = (p.dot(e1) / size, p.dot(e2) / size) if abs(poly.normal.z) > 0.5 else (0.0, 0.0)


# ---------------------------------------------------------------- hình học phụ
def solid(mb, poly, z0, z1, mat):
    if len(poly) >= 3 and abs(sum((poly[i - 1].x * poly[i].y - poly[i].x * poly[i - 1].y)
                                  for i in range(len(poly)))) > 1e-4:
        prism(mb, poly, z0, z1, mat)


def clip_disc(poly, c, r, n=144):
    """Phần đa giác nằm trong đường tròn (c, r), xấp xỉ bằng đa giác đều nội tiếp n cạnh."""
    for i in range(n):
        a = c + Vector((math.cos(math.tau * i / n), math.sin(math.tau * i / n))) * r
        b = c + Vector((math.cos(math.tau * (i + 1) / n), math.sin(math.tau * (i + 1) / n))) * r
        e = b - a
        poly = clip(poly, a, Vector((-e.y, e.x)))      # pháp tuyến trái = hướng vào tâm (đi ngược chiều kim đồng hồ)
        if len(poly) < 3:
            return []
    return poly


def guard(mb, p, q, z, panels, h=0.95):
    """Lan can thép sơn tối, 3 thanh ngang, tay vịn gỗ (ảnh 44030907, a57e602b). panels: nhận tấm chắn va chạm."""
    panels.append(rail_panel(p, q, z, z))
    L = (q - p).length
    d = (q - p) / L
    n = max(1, int(L / 0.7))
    nrm = Vector((-d.y, d.x))
    for i in range(n + 1):
        c = p + d * (L * i / n)
        prism(mb, [c - d * 0.02 - nrm * 0.02, c + d * 0.02 - nrm * 0.02, c + d * 0.02 + nrm * 0.02,
                   c - d * 0.02 + nrm * 0.02], z, z + h, 'B1_SanhSteelDark')
    for zz in (z + 0.2, z + 0.5, z + 0.8):
        seg_rect(mb, p, q, 0.025, zz - 0.012, zz + 0.012, 'B1_SanhSteelDark')
    seg_rect(mb, p, q, 0.06, z + h, z + h + 0.05, 'B1_SanhWood')


# ---------------------------------------------------------------- cầu thang
def u_flights(stair, rails, h, z0, story):
    """Một tầng cầu thang chữ U (bậc treo, bản thang nghiêng), cùng vị trí với vế tầng 1 (sanh.build_stair)."""
    fn, ua = h.r, h.ua
    mat = 'B1_SanhStairStone'
    rise = story / 2 / N_RISE
    b1 = STAIR_B0 + N_RISE * TREAD
    zl = z0 + story / 2
    (a0, a1), (c0, c1) = STAIR_A1, STAIR_A2
    for i in range(N_RISE):
        top = z0 + (i + 1) * rise
        prism(stair, quad(fn, a0, a1, STAIR_B0 + i * TREAD, STAIR_B0 + (i + 1) * TREAD), top - 0.4, top, mat)
        top = zl + (i + 1) * rise
        prism(stair, quad(fn, c0, c1, b1 - (i + 1) * TREAD, b1 - i * TREAD), top - 0.4, top, mat)
    prism(stair, quad(fn, a0, c1, b1, REAR_B), zl - 0.3, zl, mat)                       # chiếu nghỉ

    def soffit(x0, x1, bA, zA, bB, zB):
        p = [fn(x0, bA), fn(x1, bA), fn(x1, bB), fn(x0, bB)]
        stair.face([(p[0].x, p[0].y, zA), (p[1].x, p[1].y, zA), (p[2].x, p[2].y, zB), (p[3].x, p[3].y, zB)],
                   mat, (0, 0, -1))
        for pa, pb, sg in ((p[0], p[3], -1), (p[1], p[2], 1)):
            stair.face([(pa.x, pa.y, zA), (pb.x, pb.y, zB), (pb.x, pb.y, zB + 0.4), (pa.x, pa.y, zA + 0.4)],
                       mat, (ua.x * sg, ua.y * sg, 0))
    soffit(a0, a1, STAIR_B0, z0 - 0.3, b1, zl - 0.4)
    soffit(c0, c1, b1, zl - 0.4, STAIR_B0, z0 + story - 0.4)

    # lan can giữa hai vế: song thép mỗi bậc, tay vịn gỗ dốc theo vế
    am = (a1 + c0) / 2
    for i in range(N_RISE):
        for bb, z in ((STAIR_B0 + (i + 0.5) * TREAD, z0 + (i + 1) * rise), (b1 - (i + 0.5) * TREAD, zl + (i + 1) * rise)):
            prism(rails, quad(fn, am - 0.015, am + 0.015, bb - 0.015, bb + 0.015), z, z + 0.9, 'B1_SanhSteelDark')
    for (bA, zA), (bB, zB) in (((STAIR_B0, z0 + 0.9), (b1, zl + 0.9)), ((b1, zl + 0.9), (STAIR_B0, z0 + story + 0.9))):
        pa, pb = fn(am, bA), fn(am, bB)
        side = ua * 0.03
        q = [pa - side, pa + side, pb + side, pb - side]
        zs = [zA, zA, zB, zB]
        rails.face([(q[i].x, q[i].y, zs[i] + 0.06) for i in range(4)], 'B1_SanhWood', (0, 0, 1))
        rails.face([(q[i].x, q[i].y, zs[i]) for i in range(4)], 'B1_SanhWood', (0, 0, -1))
        for i in range(4):
            j = (i + 1) % 4
            nrm = (q[i] + q[j]) / 2 - (pa + pb) / 2
            rails.face([(q[i].x, q[i].y, zs[i]), (q[j].x, q[j].y, zs[j]), (q[j].x, q[j].y, zs[j] + 0.06),
                        (q[i].x, q[i].y, zs[i] + 0.06)], 'B1_SanhWood', (nrm.x, nrm.y, 0))


# ---------------------------------------------------------------- một tầng
class Floor:
    def __init__(self, g, h, fan, lv):
        self.g, self.h, self.fan, self.lv = g, h, fan, lv
        self.panels = []          # tấm chắn va chạm theo lan can (COL_LopHoc*_Wall)
        self.st = STYLE[lv]
        self.zf = level_top(lv - 1)
        self.zc = self.zf + CEIL_H
        self.zcc = self.zf + CORR_CEIL_H
        self.zw0, self.zw1 = self.zf - SLAB, self.zc + 0.08
        self.top = lv == LEVELS[-1]
        # giếng thang: tầng trên cùng đậy ở trần, tầng dưới tường giếng cao tới đáy sàn tầng trên
        self.zwell = self.zw1 if self.top else level_top(lv) - SLAB
        n = f'B1_LopHoc{lv}_'
        self.mb = {k: MB(n + k) for k in ('FloorHall', 'FloorCorr0', 'FloorCorr1', 'CeilingHall', 'CeilingCorr0',
                                          'CeilingCorr1', 'Walls', 'Clad', 'Lifts', 'Doors', 'Windows', 'Stair',
                                          'Rails', 'CeilingLed')}

    # ---- vùng sàn / trần
    def regions(self, cut_well):
        """Các đa giác sảnh (toạ độ thế giới 2D), không chồng nhau."""
        g, h, fr = self.g, self.h, self.g.fr
        x_out = [fr.loc(p)[0] for p in h.corner_out]
        hexf = [h.mouth_in[0], h.corner_out[0], fr.w(x_out[0], HALL_S - WALL), fr.w(x_out[1], HALL_S - WALL),
                h.corner_out[1], h.mouth_in[1]]
        east = h.east_of_104(hexf)
        polys = [self.west_poly()]
        if cut_well:
            pw = fr.w(h.XS, h.D_WELL)
            polys += [clip(east, pw, fr.ax), clip(clip(east, pw, -fr.ax), pw, -fr.rt)]
        else:
            polys.append(east)
        if self.lv == 2:     # dải từ miệng hành lang tới mảng tường trên lỗ mở sảnh thông tầng
            da = D_OPEN - UPPER_T
            polys.append([g.osm(0, da), g.osm(1, da), h.mouth_in[1], h.mouth_in[0]])
            return polys
        # tầng 3: bỏ phần giảng đường (trong quạt, ngoài tường sân khấu)
        out = []
        A, O = g.A, g.O
        e0, e1 = A + O[0] * SK1, A + O[1] * SK1
        for p in polys:
            out.append(clip(p, e0, O[0]))
            out.append(clip(clip(p, e1, O[1]), e0, -O[0]))
            out.append(clip_disc(clip(clip(p, e0, -O[0]), e1, -O[1]), self.fan.C, self.r_stage - 0.03))
        return out

    def seal(self):
        """Hai đầu mặt ngoài của tường xéo: góc tây bắc khối phòng giữa và điểm trên tường 2 cửa đôi."""
        h = self.h
        return self.g.fr.w(R104_X[0], LOGO_D + WALL), h.P3 + h.D1 * SEAL_S

    def west_poly(self):
        """Phần tây sảnh (như Hall.west_poly) nhưng cắt theo tường xéo."""
        h = self.h
        c, e = self.seal()
        return [h.top, h.mouth_in[1], self.g.side(1, h.s0[1], h.Q4 + 0.12), e + h.O1 * 0.12, c]

    @property
    def r_stage(self):
        return self.fan.R_CUT - AUD_T          # mặt sau tường sân khấu (nhìn từ sảnh tầng 3)

    def s_door(self, k):
        fan, g = self.fan, self.g
        return sorted((fan.edge_pt(k, fan.R_CUT + r) - g.A).dot(g.dir[k]) for r in DOOR_R)

    # ---- dựng
    def build(self, coll):
        g, h, fr, st, mb = self.g, self.h, self.g.fr, self.st, self.mb
        zf, zc = self.zf, self.zc
        for poly in self.regions(True):
            solid(mb['FloorHall'], poly, zf - SLAB, zf, st['floor'])
        for poly in self.regions(not self.top):
            solid(mb['CeilingHall'], poly, zc, zc + 0.08, 'B1_LHCeiling')
        self.build_stair()
        self.build_hall_walls()
        self.build_north()
        for k in (0, 1):
            self.build_corridor(k)
        self.build_leds()
        obs = {k: m.build(coll) for k, m in mb.items()}
        for key, ob in obs.items():
            if ob is None:
                continue
            if key.startswith(('FloorHall', 'CeilingHall')):
                plan_uv(ob, g.A, fr.rt, fr.ax, st['tile'] if key.startswith('Floor') else 0.6)
            elif key.startswith(('FloorCorr', 'CeilingCorr')):
                k = int(key[-1])
                plan_uv(ob, g.A, g.dir[k], g.O[k], st['tile'] if key.startswith('Floor') else 0.6)
            elif key == 'Clad' and st['clad'] == 'B1_SanhMarble':
                box_uv(ob, 1.6)
        return obs

    def build_stair(self):
        h, mb, st, zf = self.h, self.mb, self.st, self.zf
        fn = h.r
        if self.lv == 2:
            # sàn tầng 2 ở đầu giếng: phần a ∈ (STAIR_A2[0], REAR_A) sát mép là "sàn tầng 2" của sanh.build_stair
            prism(mb['FloorHall'], quad(fn, PASS_A, STAIR_A2[0], 0.0, STAIR_B0), zf - 0.3, zf, st['floor'])
            prism(mb['FloorHall'], quad(fn, STAIR_A2[0], REAR_A, 0.0, WALL), zf - 0.3, zf, st['floor'])
        else:
            prism(mb['FloorHall'], quad(fn, PASS_A, REAR_A, 0.0, STAIR_B0), zf - 0.3, zf, st['floor'])
        if not self.top:
            u_flights(mb['Stair'], mb['Rails'], h, zf, level_top(self.lv) - zf)
            self.panels += stair_panels(h, zf, level_top(self.lv) - zf)
            # mép giếng phía sảnh và phía lối đi: dầm che khoảng giữa trần và sàn tầng trên
            zc = self.zc
            prism(mb['Walls'], quad(fn, PASS_A, REAR_A, 0.0, 0.1), zc, self.zwell, st['wall'])
            prism(mb['Walls'], quad(fn, PASS_A, PASS_A + 0.1, 0.0, STAIR_B0 + 1.8), zc, self.zwell, st['wall'])
        # lan can: cạnh lối đi (ảnh a57e602b); tầng trên cùng thêm mép đầu giếng (vế đi lên chưa làm)
        guard(mb['Rails'], fn(PASS_A - 0.04, STAIR_B0), fn(PASS_A - 0.04, STAIR_B0 + 1.8), zf, self.panels)
        if self.top:
            guard(mb['Rails'], fn(PASS_A - 0.04, STAIR_B0 - 0.04), fn(STAIR_A2[0] - 0.05, STAIR_B0 - 0.04), zf, self.panels)
            for a in (PASS_A - 0.04, STAIR_A2[0] - 0.05):      # bịt kẽ 4 cm ở hai đầu lan can này
                self.panels.append(rail_panel(fn(a, STAIR_B0 - 0.04), fn(a, STAIR_B0 + 0.3), zf, zf))

    def build_hall_walls(self):
        g, h, fr, st, mb = self.g, self.h, self.g.fr, self.st, self.mb
        zf, zw0, zw1, wall = self.zf, self.zw0, self.zw1, st['wall']
        walls, doors = mb['Walls'], mb['Doors']
        clad = dict(Z0=zf, ZC=zf + CLAD_H[self.lv], mat=st['clad'])
        # tường đông: thang 3–4; đoạn cạnh giếng thang cao tới đáy sàn tầng trên
        holes_e = [(sc - 0.55, sc + 0.55, zf - 0.01, zf + 2.2) for _, sc in LIFTS_E]
        wall_run(walls, h.fe, HALL_S, h.D_WELL, 0.0, WALL, zw0, self.zwell, wall)
        wall_run(walls, h.fe, h.D_WELL, h.dE, 0.0, WALL, zw0, zw1, wall, holes_e)
        lift_wall(mb['Lifts'], mb['Clad'], h.fe, LIFTS_E, -fr.ax, -fr.rt, MARBLE_D, **clad)
        # tường thang 1–2 (góc lồi 90° với tường ngoài hành lang tây), cửa đơn gần P4
        s0w = h.s0[1]
        fl = lambda t, w: g.side(1, s0w + w, t)
        holes_w = [(sc - 0.55, sc + 0.55, zf - 0.01, zf + 2.2) for _, sc in LIFTS_W]
        holes_w.append((DOOR_W1[0], DOOR_W1[1], zf - 0.01, zf + 2.2))
        wall_run(walls, fl, CORR, h.Q4 + WALL, 0.0, WALL, zw0, zw1, wall, holes_w)
        lift_wall(mb['Lifts'], mb['Clad'], fl, LIFTS_W, Vector((h.D1.y, -h.D1.x)), -h.D1, MARBLE_W, **clad)
        door(doors, fl, DOOR_W1[0], DOOR_W1[1], -0.02, zf, zf + 2.2, leaves=1)
        # góc tây nam: tường P3 -> P4 có 2 cửa đôi trắng; phần phía P3 bị tường xéo lấp (mặt ngoài c -> e)
        f34 = lambda s, q: h.P3 + h.D1 * s + h.O1 * q
        wall_run(walls, f34, SEAL_S - 0.3, h.L34 + WALL, 0.0, WALL, zw0, zw1, wall,
                 [(a, b, zf - 0.01, zf + 2.3) for a, b in LH_WEST_DOORS])
        for a, b in LH_WEST_DOORS:
            door(doors, f34, a, b, -0.02, zf, zf + 2.3)
        c, e = self.seal()
        d = (e - c).normalized()
        n = Vector((-d.y, d.x))
        if n.dot(h.P2 - c) < 0:                      # bề dày tường nằm về phía bị lấp
            n = -n
        prism(walls, [c, e + d * 0.15, e + d * 0.15 + n * WALL, c + n * WALL], zw0, zw1, wall)
        # tường sau: cửa sổ cuối lối đi; đoạn giếng thang có cửa sổ chiếu nghỉ (khi có vế lên tầng trên)
        wall_run(walls, h.fb, R104_X[0], h.XS, 0.0, WALL, zw0, zw1, wall, [(*PASS_WIN, zf + 0.9, zf + 2.5)])
        door(doors, h.fb, *PASS_WIN, 0.0, zf + 0.9, zf + 2.5, 'B1_SanhAluGrey', 'B1_SanhDaylight', 3)
        zl = zf + FLOOR_H / 2
        win = [] if self.top else [(h.XB + 2.4, h.XB + 5.2, zl + 0.5, zl + 1.6)]
        wall_run(walls, h.fb, h.XS, h.XE + WALL, 0.0, WALL, zw0, self.zwell, wall, win)
        for a, b, za, zb in win:
            door(doors, h.fb, a, b, 0.0, za, zb, 'B1_SanhAluGrey', 'B1_SanhDaylight', 3)
        # tường giếng thang phía lối đi (đầu tường = trụ trong ảnh a57e602b)
        prism(walls, quad(h.r, PASS_A, PASS_A + 0.15, STAIR_B0 + 1.8, REAR_B), zw0, self.zwell, wall)
        # phòng giữa (trên phòng 104): cửa đôi ra lối đi cầu thang; tường tây đặc (nằm sau tường xéo)
        x0r, x1r = R104_X
        f_e = lambda s, q: fr.w(x1r - q, s)
        f_w = lambda s, q: fr.w(x0r + q, s)
        wall_run(walls, f_e, HALL_S, LOGO_D + WALL, 0.0, WALL, zw0, zw1, wall, [(*R204_DOOR, zf - 0.01, zf + 2.3)])
        door(doors, f_e, *R204_DOOR, 0.0, zf, zf + 2.3, 'B1_SanhAluGrey', 'B1_SanhFrosted', 2)
        wall_run(walls, f_w, HALL_S, LOGO_D + WALL, 0.0, WALL, zw0, zw1, wall)
        prism(walls, [fr.w(x0r, LOGO_D), fr.w(x1r, LOGO_D), fr.w(x1r, LOGO_D + WALL), fr.w(x0r, LOGO_D + WALL)],
              zw0, zw1, wall)

    def build_north(self):
        """Lớp tường trong phía bắc sảnh (không trùng mặt với tường sảnh thông tầng / giảng đường)."""
        g, fr, mb, st = self.g, self.g.fr, self.mb, self.st
        A, O = g.A, g.O
        e0, e1 = A + O[0] * SK1, A + O[1] * SK1
        z0, z1 = self.zw0, self.zw1
        if self.lv == 2:
            da = D_OPEN - UPPER_T
            band = [fr.w(-12, da - 0.03), fr.w(12, da - 0.03), fr.w(12, da), fr.w(-12, da)]
        else:
            fan = self.fan
            r0, r1 = self.r_stage - 0.03, self.r_stage
            band = fan.arc(r1, -1.3, 1.3, 0.2) + fan.arc(r0, 1.3, -1.3, 0.2)
        solid(mb['Walls'], clip(clip(band, e0, -O[0]), e1, -O[1]), z0, z1, st['wall'])

    def side_start(self, k):
        """s nơi lớp tường dọc mặt trước cánh k bắt đầu (gặp lớp tường phía bắc sảnh)."""
        g = self.g
        if self.lv == 2:
            return g.s_at_d(k, D_OPEN - UPPER_T - 0.03, SK1)
        p0 = g.A + g.O[k] * SK1 - self.fan.C
        b = g.dir[k].dot(p0)
        return -b + math.sqrt(b * b - (p0.length_squared - (self.r_stage - 0.03) ** 2))

    def build_corridor(self, k):
        g, h, mb, st = self.g, self.h, self.mb, self.st
        zf, zw0, zw1, zcc, wall = self.zf, self.zw0, self.zw1, self.zcc, st['wall']
        f = lambda s, q: g.side(k, s, q)
        s0 = h.s0[k]
        end = layout.ARM_LEN
        s_fan = (self.fan.edge_pt(k, self.fan.R) - g.A).dot(g.dir[k])     # cuối vành sảnh: từ đây là mặt đứng cánh
        prism(mb[f'FloorCorr{k}'], quad(f, s0, end - SK0, 0.0, CORR + WALL), zf - SLAB, zf, st['floor'])
        prism(mb[f'CeilingCorr{k}'], quad(f, s0 + 0.2, end - SK1, 0.0, CORR), zcc, zcc + 0.08, 'B1_LHCeiling')
        prism(mb['Walls'], quad(f, s0, s0 + 0.2, 0.0, CORR), zcc, self.zc + 0.08, wall)         # dầm miệng hành lang
        # tường ngoài hành lang (phía phòng học): mỗi nhịp mặt đứng một cửa
        grid = [layout.STATIONS[0] + i * layout.BAY_W for i in range(1, 8)]
        holes = []
        for e in grid:
            if s0 + 3.0 < e <= end + 0.01:
                a = min(e, end - SK1) - ROOM_DOOR[0]
                holes.append((a, a + ROOM_DOOR[1], zf - 0.01, zf + 2.3))
        wall_run(mb['Walls'], f, s0, end - SK1, CORR, CORR + WALL, zw0, zw1, wall, holes)
        for a, b, _, zb in holes:
            door(mb['Doors'], f, a, b, CORR, zf, zb)
        # lớp tường mặt trước (sảnh thông tầng / giảng đường / mặt đứng cánh) và mặt hồi cuối hành lang
        holes = [(*self.s_door(k), zf - 0.01, zf + DOOR_H)] if self.lv == 3 else []
        wall_run(mb['Walls'], f, self.side_start(k), end - SK1, SK0, SK1, zw0, zw1, wall, holes)
        if self.zf < BASE_H:                            # trụ bọc đầu tường kem mặt tiền sảnh (PIER)
            prism(mb['Walls'], quad(f, s_fan + PIER[0], s_fan + PIER[1], SK0, PIER[2]), zw0, zw1, wall)
        for ta, tb, _, zb in holes:                     # má cửa giảng đường che khe giữa hai lớp tường
            prism(mb['Walls'], quad(f, ta - 0.06, ta, 0.0, SK0), zw0, zb + 0.06, wall)
            prism(mb['Walls'], quad(f, tb, tb + 0.06, 0.0, SK0), zw0, zb + 0.06, wall)
            prism(mb['Walls'], quad(f, ta, tb, 0.0, SK0), zb, zb + 0.06, wall)
        fg = lambda q, t: g.side(k, end - SK1 - t, q)
        prism(mb['Walls'], quad(fg, 0.0, CORR + WALL, -(SK1 - SK0), 0.0), zw0, zw1, wall)
        # cửa sổ (ánh sáng ngoài trời): cột cửa sổ mặt hồi, cụm cửa sổ mặt đứng cánh theo vị trí vỏ ngoài
        qc, hw = layout.GABLE_WIN_T * layout.ARM_W, 0.65
        self.window(fg, qc - hw, qc + hw, zf + 1.0, zf + 2.6, [], 0.62)
        ft = level_top(self.lv)
        z0w, z1s = zf + 0.95, ft - 0.35
        z1w = min(z1s, zcc - 0.02)
        zt = z1s - (z1s - z0w) * 0.26
        ff = lambda s, t: g.side(k, s, SK1 + t)
        sb = layout.STATIONS[0] + layout.LOBBY_BAYS * layout.BAY_W
        while sb < end - 1.0:
            if sb >= s_fan - 0.5:
                ww = (layout.BAY_W - PIL_W - 2 * 0.5) / 3
                for j in range(3):
                    w0 = sb + PIL_W / 2 + j * (ww + 0.5)
                    self.window(ff, w0, w0 + ww, z0w, z1w, [w0 + ww / 2], None, zt)
            sb += layout.BAY_W

    def window(self, f, s0, s1, z0, z1, mullions, transom_f, zt=None):
        """Ô cửa sổ nhìn từ trong: tấm sáng (trời) + khung nhôm xám, trên lớp tường f(s, t) (t vào phòng)."""
        mb = self.mb['Windows']
        prism(mb, quad(f, s0, s1, 0.0, 0.01), z0, z1, 'B1_SanhDaylight')
        fw = 0.06
        for a, b in ((s0, s0 + fw), (s1 - fw, s1)):
            prism(mb, quad(f, a, b, 0.0, 0.04), z0, z1, 'B1_SanhAluGrey')
        for za, zb in ((z0, z0 + fw), (z1 - fw, z1)):
            prism(mb, quad(f, s0, s1, 0.0, 0.04), za, zb, 'B1_SanhAluGrey')
        if zt is None and transom_f is not None:
            zt = z0 + (z1 - z0) * transom_f
        if zt is not None and z0 < zt < z1:
            prism(mb, quad(f, s0, s1, 0.0, 0.04), zt - 0.03, zt + 0.03, 'B1_SanhAluGrey')
        for m in mullions:
            prism(mb, quad(f, m - 0.03, m + 0.03, 0.0, 0.04), z0, zt if zt else z1, 'B1_SanhAluGrey')

    def build_leds(self):
        """Đèn panel vuông 0.6 m âm trần: lưới 2.4 m trong sảnh, mỗi 3 m dọc giữa hành lang."""
        g, h, fr, mb = self.g, self.h, self.g.fr, self.mb['CeilingLed']
        polys = [p for p in self.regions(True) if len(p) >= 3]
        zc = self.zc
        x0r, x1r = R104_X
        for i in range(-3, 4):
            for j in range(-5, 3):
                x, d = i * 2.4, j * 2.4 + 1.2
                c = fr.w(x, d)
                sq = [fr.w(x - 0.3, d - 0.3), fr.w(x + 0.3, d - 0.3), fr.w(x + 0.3, d + 0.3), fr.w(x - 0.3, d + 0.3)]
                in_room = x0r - 0.4 < x < x1r + 0.4 and d < LOGO_D + 0.6
                ok = any(all(inside(p, c + (v - c) * 1.6) for v in sq) for p in polys)     # lề 0.18 m
                if ok and not in_room:
                    prism(mb, sq, zc - 0.01, zc, 'B1_LHLed')
        for k in (0, 1):
            s = h.s0[k] + 1.6
            while s < layout.ARM_LEN - 1.0:
                prism(mb, quad(lambda s_, q_, k=k: g.side(k, s_, q_), s - 0.3, s + 0.3, CORR / 2 - 0.3, CORR / 2 + 0.3),
                      self.zcc - 0.01, self.zcc, 'B1_LHLed')
                s += 3.0


# ---------------------------------------------------------------- đèn render, camera
def add_lights_and_cameras(g, h, fan, coll):
    fr = g.fr

    def area(name, p, z, size, energy):
        ld = bpy.data.lights.new(name, 'AREA')
        ld.energy, ld.shape, ld.size = energy, 'SQUARE', size
        ob = bpy.data.objects.new(name, ld)
        ob.location = (p.x, p.y, z)
        coll.objects.link(ob)

    def cam(name, p, z, t, tz, lens):
        cd = bpy.data.cameras.new(name)
        cd.lens = lens
        ob = bpy.data.objects.new(name, cd)
        ob.location = (p.x, p.y, z)
        ob.rotation_euler = (Vector((t.x, t.y, tz)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
        coll.objects.link(ob)

    for lv in LEVELS:
        zf = level_top(lv - 1)
        zc = zf + CEIL_H
        for i, (x, d) in enumerate(((0.5, 0.5), (3.0, -2.5), (-4.0, -0.5), (0.7, -6.5))):
            area(f'B1_LopHoc{lv}_Light{i}', fr.w(x, d), zc - 0.2, 3, 420)
        for k in (0, 1):
            s = h.s0[k] + 3.0
            while s < layout.ARM_LEN:
                area(f'B1_LopHoc{lv}_LightCorr{k}_{int(s)}', g.side(k, s, CORR / 2), zf + CORR_CEIL_H - 0.2, 2, 160)
                s += 7.0

    e2, e3 = level_top(1) + 1.6, level_top(2) + 1.6
    west = (h.P3 + h.P4) / 2
    # giữa sảnh nhìn về thang 3–4 và miệng hành lang đông (ảnh 1d44bffd) – camera vào tầng trên web
    cam('Cam_LopHoc2Lifts34', fr.w(-2.6, -2.2), e2, g.side(0, h.s0[0] + 4.0, CORR * 0.45), e2 - 0.1, 14)
    # nhìn tường thang 1–2 và hành lang tây (ảnh 44deab09)
    cam('Cam_LopHoc2Lifts12', g.side(1, h.s0[1] - 5.5, CORR * 0.9), e2, g.side(1, h.s0[1] + 8.0, CORR * 0.4), e2, 16)
    # đầu cầu thang tầng 1 lên, nhìn ra sảnh (ảnh 44030907)
    cam('Cam_LopHoc2Stair', h.r(5.3, 0.5), e2, fr.w(-4.5, 1.5), e2 - 0.3, 14)
    # lối đi giữa cầu thang và phòng, cửa sổ cuối (ảnh a57e602b)
    cam('Cam_LopHoc2Pass', fr.w(0.6, 1.0), e2, fr.w(0.7, HALL_S), e2 - 0.2, 14)
    # góc tây nam: tường xéo bên trái, 2 cửa đôi, thang 1–2 bên phải
    cam('Cam_LopHoc2West', fr.w(1.2, 1.6), e2, west, e2 - 0.2, 16)
    cam('Cam_LopHoc2Corr', g.side(0, h.s0[0] + 1.0, CORR * 0.5), e2, g.side(0, layout.ARM_LEN, CORR * 0.55), e2, 20)
    cam('Cam_LopHoc3Lifts12', g.side(1, h.s0[1] - 5.5, CORR * 0.9), e3, g.side(1, h.s0[1] + 8.0, CORR * 0.4), e3, 16)
    cam('Cam_LopHoc3Hall', fr.w(-1.5, 1.8), e3, fr.w(1.0, HALL_S), e3 - 0.3, 14)            # ảnh 27b0651e
    da = sum((fan.edge_pt(0, fan.R_CUT + r) - g.A).dot(g.dir[0]) for r in DOOR_R) / 2   # cửa giảng đường (ảnh 6b47fdcc)
    cam('Cam_LopHoc3Door', g.side(0, da + 2.6, CORR - 0.5), e3, g.side(0, da, 0.0), e3 - 0.3, 16)
    for lv in LEVELS:
        p = fr.w(0.0, 9.0)
        cam(f'Cam_LopHoc{lv}Plan', p, level_top(lv - 1) + 70.0, p, 0.0, 30)


def build_lophoc(parent, info, arc):
    """Dựng tầng 2–3 vào collection B1_LopHoc (thứ được xuất ra web)."""
    make_lophoc_materials()
    fan = fan_of(info)
    g = Geo(fan, arc)
    h = Hall(g)
    coll = collection(parent, 'B1_LopHoc')
    floors = {lv: Floor(g, h, fan, lv) for lv in LEVELS}
    for fl in floors.values():
        fl.build(coll)
    for lv in LEVELS:
        n = f'B1_LopHoc{lv}_'
        stair = [(n + 'Stair', None)] if n + 'Stair' in coll.objects else []      # tầng 3: hết cầu thang
        collect(coll, f'COL_LopHoc{lv}_Floor', [(n + k, None) for k in ('FloorHall', 'FloorCorr0', 'FloorCorr1')] + stair)
        collect(coll, f'COL_LopHoc{lv}_Wall', [(n + k, None) for k in ('Walls', 'Clad', 'Doors', 'Windows')] +
                [(n + 'Lifts', {'B1_Steel'})], panels=floors[lv].panels)
    add_lights_and_cameras(g, h, fan, coll)
    return coll
