"""Refine the existing rigged male character without changing its animation names.

Run with Blender in background mode, opening HUST_Character.blend first.
Outputs a reviewable .blend and .glb beside this script.
"""

import bpy
import math
import os
from mathutils import Vector

folder = os.path.dirname(os.path.abspath(__file__))
rig = bpy.data.objects['HUST_Humanoid_Rig']
def material(prefix):
    return next(mat for mat in bpy.data.materials if mat.name.startswith(prefix))

skin = material('Warm Vietnamese skin tone')
navy = material('HUST navy trousers')
red = material('HUST deep red polo')
white = material('White fabric and sneaker')
collection = rig.users_collection[0]


def remove_named(prefixes):
    for obj in list(bpy.data.objects):
        if any(obj.name.startswith(prefix) for prefix in prefixes):
            bpy.data.objects.remove(obj, do_unlink=True)


def tube(name, rings, material, side, count=24):
    """One continuous surface with bone weights blended across the joints."""
    vertices = []
    faces = []
    for index, (center, radius_x, radius_y, weights) in enumerate(rings):
        center = Vector(center)
        before = Vector(rings[max(0, index - 1)][0])
        after = Vector(rings[min(len(rings) - 1, index + 1)][0])
        tangent = (after - before).normalized()
        across = tangent.cross(Vector((0, 1, 0))).normalized()
        depth = across.cross(tangent).normalized()
        for step in range(count):
            angle = step * math.tau / count
            point = center + across * (radius_x * math.cos(angle)) + depth * (radius_y * math.sin(angle))
            vertices.append(point)
    for index in range(len(rings) - 1):
        for step in range(count):
            a = index * count + step
            b = index * count + (step + 1) % count
            faces.append((a, b, b + count, a + count))
    faces.append(tuple(reversed(range(count))))
    last = (len(rings) - 1) * count
    faces.append(tuple(last + step for step in range(count)))

    mesh = bpy.data.meshes.new(name + ' mesh')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    mesh.materials.append(material)
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    for ring_index, (_center, _rx, _ry, weights) in enumerate(rings):
        indices = list(range(ring_index * count, (ring_index + 1) * count))
        for bone, weight in weights.items():
            group = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
            group.add(indices, weight, 'REPLACE')
    deform = obj.modifiers.new('Humanoid skin', 'ARMATURE')
    deform.object = rig
    for polygon in mesh.polygons[:-2]:
        polygon.use_smooth = True
    return obj


def bind_mesh(obj, bone, material):
    for current in list(obj.users_collection):
        current.objects.unlink(obj)
    collection.objects.link(obj)
    obj.data.materials.append(material)
    obj.parent = rig
    obj.matrix_parent_inverse = rig.matrix_world.inverted()
    group = obj.vertex_groups.new(name=bone)
    group.add([vertex.index for vertex in obj.data.vertices], 1, 'REPLACE')
    modifier = obj.modifiers.new('Humanoid skin', 'ARMATURE')
    modifier.object = rig
    return obj


def sneaker(letter, sign, foot):
    # Cross sections from heel to rounded toe. A flat bottom sits on the sole.
    profiles = [
        (.087, .052, .040, .095),
        (.062, .070, .039, .117),
        (.012, .078, .038, .132),
        (-.060, .081, .037, .124),
        (-.135, .083, .036, .101),
        (-.190, .065, .035, .076),
        (-.211, .030, .035, .059),
    ]
    vertices = []
    faces = []
    count = 20
    for y, width, bottom, top in profiles:
        middle = (bottom + top) / 2
        radius = (top - bottom) / 2
        for index in range(count):
            angle = math.tau * index / count
            x = sign*.13 + width * math.cos(angle)
            z = max(bottom, middle + radius * math.sin(angle))
            vertices.append((x, y, z))
    for station in range(len(profiles) - 1):
        for index in range(count):
            a = station * count + index
            b = station * count + (index + 1) % count
            faces.append((a, b, b + count, a + count))
    faces.append(tuple(reversed(range(count))))
    last = (len(profiles) - 1) * count
    faces.append(tuple(last + index for index in range(count)))
    mesh = bpy.data.meshes.new('Sneaker upper mesh ' + letter)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new('Shaped sneaker ' + letter, mesh)
    collection.objects.link(obj)
    bind_mesh(obj, foot, white)
    for polygon in mesh.polygons[:-2]:
        polygon.use_smooth = True

    # Sole follows the shoe outline instead of leaving a rectangular slab below it.
    outline = [(sign*.13 + width + .006, y) for y, width, _bottom, _top in profiles]
    outline += [(sign*.13 - width - .006, y) for y, width, _bottom, _top in reversed(profiles)]
    sole_vertices = [(x, y, z) for z in (.041, .029, .017) for x, y in outline]
    sole_faces = []
    perimeter = len(outline)
    for layer in range(2):
        for index in range(perimeter):
            a = layer * perimeter + index
            b = layer * perimeter + (index + 1) % perimeter
            sole_faces.append((a, b, b + perimeter, a + perimeter))
    sole_faces.append(tuple(reversed(range(perimeter))))
    sole_faces.append(tuple(2 * perimeter + index for index in range(perimeter)))
    sole_mesh = bpy.data.meshes.new('Sneaker fitted sole mesh ' + letter)
    sole_mesh.from_pydata(sole_vertices, [], sole_faces)
    sole_mesh.update()
    sole = bpy.data.objects.new('Fitted sneaker sole ' + letter, sole_mesh)
    collection.objects.link(sole)
    bind_mesh(sole, foot, white)
    for polygon in sole_mesh.polygons[:-2]:
        polygon.use_smooth = True

    lace_color = bpy.data.materials.get('Sneaker lace gray')
    if lace_color is None:
        lace_color = bpy.data.materials.new('Sneaker lace gray')
        lace_color.use_nodes = True
        bsdf = next(node for node in lace_color.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        bsdf.inputs['Base Color'].default_value = (.48, .49, .50, 1)
        bsdf.inputs['Roughness'].default_value = .85
    for index, (y, z) in enumerate(((-.095, .114), (-.120, .107), (-.145, .100))):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(sign*.13, y, z))
        lace = bpy.context.object
        lace.name = 'Sneaker lace %s %d' % (letter, index + 1)
        lace.dimensions = (.095, .008, .004)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bind_mesh(lace, foot, lace_color)


remove_named((
    'Polo sleeve ', 'Upper arm ', 'Elbow ', 'Forearm ', 'Hand ',
    'Trouser thigh ', 'Trouser knee ', 'Trouser shin ',
    'White outer trouser stripe ', 'White lower stripe ',
    'White running shoe ', 'Sneaker sole ',
))

# A visible neck bridges the collar and the head, with weights shared across
# chest, neck and head so it stays connected while those bones animate.
tube('Anatomical neck', [
    ((0, 0, 1.395), .061, .056, {'Chest': 1}),
    ((0, 0, 1.440), .058, .054, {'Chest': .3, 'Neck': .7}),
    ((0, 0, 1.500), .055, .051, {'Neck': .7, 'Head': .3}),
    ((0, 0, 1.535), .056, .052, {'Head': 1}),
], skin, 1)

for letter, sign in (('L', 1), ('R', -1)):
    upper = 'UpperArm.' + letter
    forearm = 'Forearm.' + letter
    hand = 'Hand.' + letter
    thigh = 'Thigh.' + letter
    shin = 'Shin.' + letter
    foot = 'Foot.' + letter

    sleeve = [
        ((sign*.175, 0, 1.338), .072, .072, {'Chest': 1}),
        ((sign*.225, 0, 1.335), .085, .081, {'Chest': .55, upper: .45}),
        ((sign*.275, 0, 1.287), .079, .075, {upper: 1}),
        ((sign*.319, 0, 1.222), .073, .071, {upper: 1}),
    ]
    tube('Tailored polo sleeve ' + letter, sleeve, red, sign)

    arm = [
        ((sign*.309, 0, 1.255), .049, .050, {upper: 1}),
        ((sign*.340, 0, 1.190), .052, .052, {upper: 1}),
        ((sign*.357, 0, 1.165), .049, .049, {upper: .85, forearm: .15}),
        ((sign*.366, 0, 1.143), .047, .048, {upper: .5, forearm: .5}),
        ((sign*.377, 0, 1.115), .046, .047, {upper: .15, forearm: .85}),
        ((sign*.390, 0, 1.080), .047, .045, {forearm: 1}),
        ((sign*.421, 0, 1.000), .040, .039, {forearm: 1}),
        ((sign*.447, -.005, .945), .029, .030, {forearm: .6, hand: .4}),
        ((sign*.458, -.012, .910), .039, .028, {hand: 1}),
        ((sign*.466, -.022, .867), .038, .026, {hand: 1}),
        ((sign*.468, -.025, .845), .034, .024, {hand: 1}),
    ]
    tube('Continuous arm and hand ' + letter, arm, skin, sign)
    for finger in range(4):
        offset = (finger - 1.5) * .018
        x = sign*.468 + offset
        length = .045 if finger in (1, 2) else .036
        tube('Finger %s %d' % (letter, finger + 1), [
            ((x, -.027, .850), .009, .009, {hand: 1}),
            ((x, -.032, .850 - length*.65), .008, .008, {hand: 1}),
            ((x, -.036, .850 - length), .005, .005, {hand: 1}),
        ], skin, sign, 12)
    tube('Thumb ' + letter, [
        ((sign*.434, -.045, .885), .013, .012, {hand: 1}),
        ((sign*.419, -.058, .860), .011, .010, {hand: 1}),
        ((sign*.413, -.062, .848), .006, .006, {hand: 1}),
    ], skin, sign, 12)

    trouser = [
        ((sign*.105, 0, .900), .088, .095, {thigh: 1}),
        ((sign*.111, 0, .815), .110, .108, {thigh: 1}),
        ((sign*.117, 0, .650), .101, .100, {thigh: 1}),
        ((sign*.121, 0, .545), .090, .092, {thigh: .85, shin: .15}),
        ((sign*.123, 0, .500), .087, .089, {thigh: .5, shin: .5}),
        ((sign*.124, 0, .465), .085, .088, {thigh: .15, shin: .85}),
        ((sign*.125, 0, .440), .084, .088, {shin: 1}),
        ((sign*.129, 0, .300), .080, .084, {shin: 1}),
        ((sign*.130, 0, .115), .069, .074, {shin: 1}),
    ]
    tube('Continuous trouser leg ' + letter, trouser, navy, sign)

    sneaker(letter, sign, foot)

# The original head and hair use flat shaded low resolution spheres.
for obj in bpy.data.objects:
    if obj.type != 'MESH':
        continue
    if obj.name.startswith(('Face', 'Ear', 'Nose', 'Black styled hair', 'Hair side', 'Eye')):
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        if obj.name.startswith(('Face', 'Black styled hair')):
            subdivision = obj.modifiers.new('Smoother profile', 'SUBSURF')
            subdivision.levels = 1
            subdivision.render_levels = 1


def locomotion(name, length, thigh_swing, knee_lift, arm_swing, elbow_bend, bob, lean):
    """Looping gait with articulated knees, elbows, wrists and ankles."""
    for track in list(rig.animation_data.nla_tracks):
        if track.name == name:
            rig.animation_data.nla_tracks.remove(track)
    action = bpy.data.actions.new(name + ' articulated')
    rig.animation_data.action = action
    bones = rig.pose.bones
    for step in range(13):
        phase = math.tau * step / 12
        swing = math.sin(phase)
        bounce = (1 - math.cos(2 * phase)) * .5
        frame = 1 + round(length * step / 12)
        bpy.context.scene.frame_set(frame)
        for bone in bones:
            bone.rotation_mode = 'XYZ'
            bone.rotation_euler = (0, 0, 0)
            bone.location = (0, 0, 0)

        bones['Hips'].location = (.008 * math.cos(phase), 0, bob * bounce)
        bones['Hips'].rotation_euler = (0, 0, .045 * swing)
        bones['Spine'].rotation_euler = (lean, 0, -.030 * swing)
        bones['Chest'].rotation_euler = (.012, 0, -.035 * swing)
        bones['Head'].rotation_euler = (-lean * .4, 0, .018 * swing)
        for letter, direction in (('L', 1), ('R', -1)):
            leg_swing = swing * direction
            thigh = thigh_swing * leg_swing
            # Bend most while the foot is in the air; straighten for contact.
            knee = (.12 if name == 'Walk' else .18) + knee_lift * max(0, -direction * math.cos(phase))
            bones['Thigh.' + letter].rotation_euler = (thigh, 0, direction * .015)
            bones['Shin.' + letter].rotation_euler = (knee, 0, 0)
            bones['Foot.' + letter].rotation_euler = (-(thigh + knee) * .72, 0, 0)
            bones['UpperArm.' + letter].rotation_euler = (-arm_swing * leg_swing, 0, 0)
            elbow_lift = .16 if name == 'Walk' else .20
            bones['Forearm.' + letter].rotation_euler = (-elbow_bend - elbow_lift * max(0, -leg_swing), 0, 0)
            bones['Hand.' + letter].rotation_euler = (.06 * leg_swing, 0, 0)

        for bone in bones:
            bone.keyframe_insert(data_path='rotation_euler', frame=frame, group=bone.name)
        bones['Hips'].keyframe_insert(data_path='location', frame=frame, group='Hips')

    track = rig.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, action)
    strip.action_frame_start = 1
    strip.action_frame_end = length + 1
    rig.animation_data.action = None


locomotion('Walk', 24, .32, .78, .32, .40, .018, .025)
locomotion('Run', 18, .60, .95, .56, .50, .040, .075)

bpy.context.scene.frame_set(1)
for bone in rig.pose.bones:
    bone.rotation_euler = (0, 0, 0)
    bone.location = (0, 0, 0)
bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
bpy.context.view_layer.objects.active = rig

blend_path = os.path.join(folder, 'HUST_Character_refined.blend')
glb_path = os.path.join(folder, 'HUST_Character_refined.glb')
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
bpy.ops.export_scene.gltf(
    filepath=glb_path,
    export_format='GLB',
    export_yup=True,
    export_animations=True,
    export_apply=True,
    export_animation_mode='NLA_TRACKS',
)
print('REFINED', blend_path, glb_path)
