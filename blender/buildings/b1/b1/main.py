"""Assemble B1 from its modules into the B1_OSM collection tree."""
import bpy

from . import config, layout
from .auditorium import build_auditorium
from .collision import collect, finish
from .config import B1_WAY
from .context import build_context, build_ground
from .lobby import build_lobby
from .materials import make_materials
from .meshkit import MB, collection
from .osm import load_osm, make_projector
from .rooftop import build_rooftop
from .scene import setup_scene
from .tower import build_tower
from .wings import build_wings


def reset_root(name='B1_OSM'):
    old = bpy.data.collections.get(name)
    if old:
        for ob in list(old.all_objects):
            bpy.data.objects.remove(ob, do_unlink=True)
        for ch in list(old.children_recursive):
            bpy.data.collections.remove(ch)
        bpy.data.collections.remove(old)
    for block in (bpy.data.meshes, bpy.data.curves, bpy.data.cameras, bpy.data.lights):
        for d in list(block):
            if d.users == 0 and d.name.startswith(('B1_', 'COL_', 'Ctx_', 'Cam_', 'Lobby_', 'Tower_', 'Roof_')):
                block.remove(d)
    root = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(root)
    return root


def run(osm_path):
    osm = load_osm(osm_path)
    nodes, ways = osm
    proj = make_projector(nodes, ways[B1_WAY]['refs'][:-1])

    root = reset_root()
    c_b1 = collection(root, 'B1_Building')
    c_ctx = collection(root, 'B1_Context')
    c_rig = collection(root, 'B1_CamerasLights')

    ob = bpy.data.objects.get('Cube')  # default startup cube sits inside the footprint
    if ob:
        ob.hide_set(True)
        ob.hide_render = True

    make_materials()
    info = layout.build_parts()          # parametric, symmetric footprint; OSM only planned it
    col = MB('COL_Ngoai_Wing')
    build_wings(info, collection(c_b1, 'B1_Wings'), layout, col)
    arc = build_lobby(c_b1)
    build_tower(arc, info, c_b1)
    build_rooftop(info, c_b1)

    # collision proxies of the shell (what a walker can touch from the ground; doors stay open, see lobby.build_f1)
    finish(col.build(c_b1))
    collect(c_b1, 'COL_Ngoai_Floor', [('Lobby_Steps', None)])
    collect(c_b1, 'COL_Ngoai_Wall', [('Lobby_F1_Walls', None), ('Lobby_F1_Glass', {'B1_GlassLobby'}),
                                     ('Lobby_F1_EntranceWalls', None), ('Lobby_Columns', None),
                                     ('Lobby_F1_EntranceFrame', {'B1_GlassLobby', 'B1_FrameDark'})])

    # the lobby interior is its own model: build_sanh.py -> B1_Sanh.blend -> b1_sanh.glb
    build_auditorium(c_b1, info)

    build_ground(c_ctx)
    if config.BUILD_CONTEXT:
        b1_outline = [proj(r) for r in ways[B1_WAY]['refs'][:-1]]
        build_context(osm, proj, c_ctx, b1_outline)
    setup_scene(c_rig, arc)
    for ob in c_rig.objects:                 # the view buttons of the web: export_glb.py only takes B1_Building
        if ob.type == 'CAMERA':
            c_b1.objects.link(ob)

    def tree(c, depth=0):
        mesh = [o for o in c.objects if o.type in ('MESH', 'FONT')]
        faces = sum(len(o.data.polygons) for o in mesh if o.type == 'MESH')
        print('  ' * depth + f'{c.name}: {len(c.objects)} objects, {faces} faces')
        for o in c.objects:
            if depth >= 1 and c.name != 'B1_Context':
                print('  ' * (depth + 1) + '- ' + o.name)
        for ch in c.children:
            tree(ch, depth + 1)
    tree(root)
