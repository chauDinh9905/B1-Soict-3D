import bpy
import math
import sys
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
output = args[0]
if len(args) > 1:
    rig = bpy.data.objects['HUST_Humanoid_Rig']
    for track in rig.animation_data.nla_tracks:
        track.mute = True
    rig.animation_data.action = next(action for action in bpy.data.actions if action.name.startswith(args[1] + ' articulated'))
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.render.resolution_x = 800
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = output
scene.world.color = (0.22, 0.22, 0.22)

def area(name, location, energy, size):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = energy
    data.shape = 'DISK'
    data.size = size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    direction = Vector((0, 0, .9)) - obj.location
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

area('Preview key', (2.5, -3.0, 3.5), 500, 4)
area('Preview fill', (-2, -1, 2), 250, 3)
area('Preview rim', (0, 2, 3), 350, 3)

cam_data = bpy.data.cameras.new('Preview camera')
cam = bpy.data.objects.new('Preview camera', cam_data)
scene.collection.objects.link(cam)
cam.location = (2.5, -4.8, 2.2)
cam.rotation_euler = (Vector((0, 0, .88)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam_data.type = 'ORTHO'
cam_data.ortho_scale = 2.18
scene.camera = cam
scene.frame_set(int(args[2]) if len(args) > 2 else 1)
bpy.ops.render.render(write_still=True)
