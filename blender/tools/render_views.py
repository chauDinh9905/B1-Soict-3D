"""Dựng lại rồi render các camera vào blender/renders/.

Chạy từ thư mục gốc repo (Windows và Linux như nhau):
    blender -b blender/buildings/b1/B1.blend -P blender/tools/render_views.py -- Cam_Ref Cam_Lobby Cam_Porch Cam_Aerial
    blender -b blender/buildings/b1/B1_Sanh.blend -P blender/tools/render_views.py -- Cam_SanhEntry Cam_SanhHust
    blender -b blender/buildings/b1/B1_Sanh.blend -P blender/tools/render_views.py -- Cam_LopHoc2Lifts34 Cam_LopHoc2Plan
File đang mở quyết định dựng gì: B1_Sanh.blend -> build_sanh.py, còn lại -> build_b1.py.
Có thể đặt một file .osm ngay sau "--" nếu không dùng blender/data/map.osm.
Script này không lưu .blend.
"""
import os
import sys

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
BLENDER_DIR = os.path.dirname(HERE)
SANH = os.path.basename(bpy.data.filepath).lower() == 'b1_sanh.blend'
SRC = os.path.join(BLENDER_DIR, 'buildings', 'b1', 'build_sanh.py' if SANH else 'build_b1.py')
exec(compile(open(SRC, encoding='utf-8').read(), SRC, 'exec'),
     {'__file__': SRC, '__name__': '__main__', 'NO_SAVE': True})

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
cams = [a for a in args if not a.endswith('.osm')] or (['Cam_SanhEntry'] if SANH else ['Cam_Ref'])
scene = bpy.context.scene
out_dir = os.path.join(BLENDER_DIR, 'renders')
os.makedirs(out_dir, exist_ok=True)
for name in cams:
    if SANH:
        plan = name.endswith('Plan')
        lv = int(name[10]) if name.startswith('Cam_LopHoc') else 1     # tầng của camera (Cam_LopHoc2..., Cam_LopHoc3...)
        ref = bpy.data.collections['B1_Sanh_Ref']
        ref.hide_render = False
        aud = set(bpy.data.collections['B1_Auditorium'].all_objects)
        for ob in ref.all_objects:   # mặt tiền, vành, giảng đường: hiện khi nhìn trong nhà; mặt bằng tầng 3 giữ giảng đường
            ob.hide_render = plan and not (lv == 3 and ob in aud and 'Ceiling' not in ob.name)
        for ob in bpy.data.collections['B1_Sanh'].objects:
            if 'Ceiling' in ob.name or ob.name in ('B1_SanhLights', 'B1_SanhReception'):
                ob.hide_render = plan and lv == 1 and ob.name != 'B1_SanhReception'
        for ob in bpy.data.collections['B1_LopHoc'].objects:            # mặt bằng tầng n: bỏ tầng trên và trần tầng n
            if ob.name.startswith('B1_LopHoc'):
                olv = int(ob.name[9])
                ob.hide_render = plan and (olv > lv or (olv == lv and 'Ceiling' in ob.name))
        scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0 if plan else 0.35
    else:
        inside = name.startswith('Cam_Aud')   # interior shots: hide the exterior shell
        for ch in bpy.data.collections['B1_Building'].children:
            ch.hide_render = inside and ch.name != 'B1_Auditorium'
        bpy.data.collections['B1_Context'].hide_render = inside
        bpy.data.objects['B1_AudCeiling'].hide_render = name == 'Cam_AudPlan'
        scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.3 if inside else 1.0
    scene.camera = bpy.data.objects[name]
    scene.render.filepath = os.path.join(out_dir, name + '.png')
    bpy.ops.render.render(write_still=True)
scene.camera = bpy.data.objects['Cam_SanhEntry' if SANH else 'Cam_Ref']
