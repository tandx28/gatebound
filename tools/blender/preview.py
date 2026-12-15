"""
Render a built model back from its .glb, to check it by eye: one picture per
clip, at that clip's middle, side by side in one sheet.

    blender -b --factory-startup --python tools/blender/preview.py -- public/models/gen/charger.glb out.png
"""
import math
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
src, out = args[0], args[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(src))
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 360
scene.render.resolution_y = 300
scene.render.film_transparent = False
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.03, 0.035, 0.05, 1)
scene.world = world

# Frame the model from the front quarter and above, as the game's camera does.
objs = [o for o in scene.objects if o.type == "MESH"]
lo = Vector((min(min((o.matrix_world @ Vector(c)).x for c in o.bound_box) for o in objs), min(min((o.matrix_world @ Vector(c)).y for c in o.bound_box) for o in objs), 0))
hi = Vector((max(max((o.matrix_world @ Vector(c)).x for c in o.bound_box) for o in objs), max(max((o.matrix_world @ Vector(c)).y for c in o.bound_box) for o in objs), max(max((o.matrix_world @ Vector(c)).z for c in o.bound_box) for o in objs)))
centre = (lo + hi) / 2
size = max((hi - lo).length, 1e-3)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.location = centre + Vector((size * 0.9, -size * 1.3, size * 0.9))
cam.rotation_euler = (centre - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam
for loc, power in (((3, -3, 5), 900), ((-4, 3, 3), 300)):
    light = bpy.data.objects.new("l", bpy.data.lights.new("l", "POINT"))
    light.data.energy = power * size * size
    light.location = centre + Vector(loc) * size
    scene.collection.objects.link(light)

arm = next((o for o in scene.objects if o.type == "ARMATURE"), None)
clips = sorted(bpy.data.actions, key=lambda a: a.name)
frames = []
tmp = os.path.splitext(out)[0]
for i, act in enumerate(clips or [None]):
    if arm and act:
        arm.animation_data_create()
        arm.animation_data.action = act
        for t in arm.animation_data.nla_tracks:
            t.mute = True
        start, end = act.frame_range
        scene.frame_set(int((start + end) / 2))
    path = f"{tmp}_{i}.png"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    frames.append((path, act.name if act else "model"))

# One sheet: the frames in a row.
sheet = bpy.data.images.new("sheet", 360 * len(frames), 300)
pixels = [0.0] * (360 * len(frames) * 300 * 4)
for i, (path, _) in enumerate(frames):
    img = bpy.data.images.load(path)
    px = list(img.pixels)
    for y in range(300):
        row = px[y * 360 * 4:(y + 1) * 360 * 4]
        start = (y * 360 * len(frames) + i * 360) * 4
        pixels[start:start + 360 * 4] = row
    os.remove(path)
sheet.pixels = pixels
sheet.filepath_raw = out
sheet.file_format = "PNG"
sheet.save()
print("PREVIEW", out, [name for _, name in frames])
