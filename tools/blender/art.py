"""
Pre-rendered art for the site: the social card (public/og.jpg, 1200 x 630)
and the README's picture (docs/hero.jpg, 1600 x 900), staged in Blender with
the game's own models: the hunter facing the Brood Queen and a warden among
broken columns.

    npm run art
"""
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import lib  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")


def place(path, loc, turn=0.0, scale=1.0, clip=None, frame=None):
    """Bring in a model, set it down, and pose it at one frame of a clip."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    for r in roots:
        r.location = Vector(loc)
        r.rotation_euler = (0, 0, turn)
        r.scale = (scale, scale, scale)
    arm = next((o for o in new if o.type == "ARMATURE"), None)
    if arm and clip and clip in bpy.data.actions:
        arm.animation_data_create()
        for t in arm.animation_data.nla_tracks:
            t.mute = True
        arm.animation_data.action = bpy.data.actions[clip]
        if frame is not None:
            arm.animation_data.action_extrapolation = "HOLD"
    return new


def floor(size=40):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, 0))
    f = bpy.context.active_object
    m = lib.material("floor", 0x1a1418, rough=0.6, metal=0.1)
    f.data.materials.append(m)
    # A worn runner down the hall, in the throne room's red.
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0.005))
    r = bpy.context.active_object
    r.scale = (30, 2.2, 1)
    r.data.materials.append(lib.material("runner", 0x3a0c10, rough=0.9))


def title(text, z, size, colour, strength):
    bpy.ops.object.text_add(location=(0, 0, 0))
    t = bpy.context.active_object
    t.data.body = text
    t.data.align_x = "CENTER"
    t.data.size = size
    t.data.extrude = 0.02
    t.data.materials.append(lib.material(f"title_{text[:4]}", colour, emit=colour, strength=strength))
    return t


def stage():
    lib.reset()
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Punchy"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.008, 0.01, 0.018, 1)
    scene.world = world
    floor()

    gen = os.path.join(MODELS, "gen")
    # The Brood Queen ahead, a warden to her side, the hunter in the foreground.
    place(os.path.join(gen, "queen.glb"), (4.2, 0.4, 0), turn=math.pi, scale=1.6, clip="windup")
    place(os.path.join(gen, "warden.glb"), (5.2, -3.2, 0), turn=math.pi * 0.85, scale=1.5, clip="idle")
    hunter = place(os.path.join(MODELS, "knight.glb"), (-1.2, 0.2, 0), turn=-math.pi / 2, scale=1.1)
    # Dressed as the game dresses the hunter: no helmet, no shield, one sword,
    # and the whole figure a dark shape with the face left bare.
    coat = lib.material("hunter", 0x191c2c, rough=0.7)
    for o in hunter:
        if o.type != "MESH":
            continue
        if o.name in ("Knight_Helmet", "Rectangle_Shield", "Round_Shield", "Spike_Shield", "Badge_Shield", "2H_Sword", "1H_Sword_Offhand"):
            o.hide_render = True
        elif o.name not in ("Knight_Head", "1H_Sword"):
            o.data.materials.clear()
            o.data.materials.append(coat)
    # Broken columns down both sides of the hall.
    bpy.ops.import_scene.gltf(filepath=os.path.join(gen, "props.glb"))
    keep = {"pillar_drum_0": [(2, 3.4), (7.5, 3.6)], "pillar_drum_1": [(1, -3.6), (8, -3.8)], "pillar_drum_3": [(10.5, 0)]}
    roots = [o.name for o in bpy.data.objects if o.parent is None and o.name.startswith(("pillar_", "wall_", "door_", "floor_", "prop_"))]
    for name in roots:
        o = bpy.data.objects[name]
        if True:
            spots = keep.get(o.name)
            if not spots:
                for child in o.children_recursive:
                    bpy.data.objects.remove(child, do_unlink=True)
                bpy.data.objects.remove(o, do_unlink=True)
                continue
            o.location = (spots[0][0], spots[0][1], 0)
            o.scale = (0.55, 0.55, 0.75)
            for x, y in spots[1:]:
                twin = o.copy()
                bpy.context.scene.collection.objects.link(twin)
                for child in o.children:
                    c = child.copy()
                    bpy.context.scene.collection.objects.link(c)
                    c.parent = twin
                twin.location = (x, y, 0)

    # Light: a cold key from behind the hunter, warm fire behind the queen, a blue rim.
    def light(kind, loc, energy, colour, size=1.0):
        l = bpy.data.objects.new(kind, bpy.data.lights.new(kind, kind))
        l.data.energy = energy
        l.data.color = colour
        if kind == "AREA":
            l.data.size = size
        l.location = loc
        l.rotation_euler = (Vector((4, 0, 0.8)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(l)

    light("AREA", (-6, -4, 7), 1800, (0.62, 0.75, 1.0), 4)
    light("POINT", (8, 1, 2.5), 2400, (1.0, 0.45, 0.18))
    light("POINT", (3, 4, 2), 700, (1.0, 0.55, 0.25))
    light("POINT", (2, -5, 3), 900, (0.25, 0.5, 1.0))
    return scene


def shoot(scene, path, width, height, cam_loc, aim, lens, words):
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    cam.rotation_euler = (Vector(aim) - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    scene.camera = cam
    made = []
    if words:
        # The name floats above the hall, facing the camera.
        t = title("UNTITLED LEVELLING GAME", 0, 0.55, 0x9fd2ff, 6)
        t.location = Vector(aim) + Vector((1.0, 0, 2.5))
        t.rotation_euler = (cam.location - t.location).to_track_quat("Z", "Y").to_euler()
        s = title("free  ·  open source  ·  plays in your browser", 0, 0.2, 0xd8c8a8, 1.5)
        s.location = t.location + Vector((0, 0, -0.42))
        s.rotation_euler = t.rotation_euler
        made += [t, s]
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    for o in made:
        bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    print("RENDERED", path)


scene = stage()
shoot(scene, os.path.join(ROOT, "public", "og.jpg"), 1200, 630, (-6.5, -5.5, 4.2), (3.4, 0, 1.2), 30, True)
shoot(scene, os.path.join(ROOT, "docs", "hero.jpg"), 1600, 900, (-5.5, -6.5, 3.4), (3.4, 0, 1.2), 28, False)
