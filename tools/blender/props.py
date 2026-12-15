"""
Pillars and wall blocks for the game's rooms, built in Blender into one file,
props.glb, one named object per shape:

    pillar_drum_0..3    halls, gates, shrines, throne rooms
    pillar_pier_0..3    crypts and armouries
    pillar_cave_0..3    caverns
    wall_block          one block of a low wall

The style number matches `Pillar.style` in src/game/rooms.ts. Each shape is
modelled one unit in radius with its foot at the origin; the game scales it
to the pillar's radius and height. Materials are named for what the game
puts on them: "stone" takes the room's stone texture and colour, "accent"
glows in the gate's colour, "iron" and "dark" keep their own.
"""
import math
import random

import bmesh
import bpy
from mathutils import Vector

import lib
from lib import material

PI = math.pi
TALL = 4.4


def _obj(name):
    o = bpy.context.active_object
    o.name = name
    return o


def _join(name, parts):
    lib.select_only(*parts)
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def _bevel(o, width=0.04, segments=2):
    b = o.modifiers.new("bevel", "BEVEL")
    b.width = width
    b.segments = segments
    b.limit_method = "ANGLE"
    lib.select_only(o)
    bpy.ops.object.modifier_apply(modifier=b.name)


def _rough(o, strength=0.06, scale=0.6, seed=0):
    """Weather the stone: a little noise in the surface."""
    tex = bpy.data.textures.new(f"{o.name}_n", "CLOUDS")
    tex.noise_scale = scale
    d = o.modifiers.new("rough", "DISPLACE")
    d.texture = tex
    d.strength = strength
    d.mid_level = 0.5
    lib.select_only(o)
    bpy.ops.object.modifier_apply(modifier=d.name)


def _mat(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    return o


def _cyl(r1, r2, depth, z, verts=24, name="c"):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, vertices=verts, location=(0, 0, z + depth / 2))
    return _obj(name)


def _box(sx, sy, sz, loc, rot=(0, 0, 0), name="b"):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = _obj(name)
    o.scale = (sx, sy, sz)
    lib.select_only(o)
    bpy.ops.object.transform_apply(scale=True)
    return o


def _flute(o, count=16, depth=0.07):
    """Cut flutes down a round shaft: every other ring of vertices pulled in."""
    me = o.data
    for v in me.vertices:
        a = math.atan2(v.co.y, v.co.x)
        k = 1 - depth * (0.5 + 0.5 * math.cos(a * count))
        v.co.x *= k
        v.co.y *= k


def _subdivide_shaft(o, cuts=8):
    lib.select_only(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.subdivide(number_cuts=cuts)
    bpy.ops.object.mode_set(mode="OBJECT")


def _uv(o):
    """Box-mapped UVs, so the game's stone texture wraps the shape."""
    lib.select_only(o)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=1.5)
    bpy.ops.object.mode_set(mode="OBJECT")


def _finish(name, stone_parts, other_parts=()):
    """Join the stone parts into one mesh, give it UVs, and group everything under one named object."""
    stone = _join(name + "_stone", stone_parts) if len(stone_parts) > 1 else stone_parts[0]
    stone.name = name + "_stone"
    _uv(stone)
    bpy.ops.object.shade_auto_smooth(angle=0.6)
    root = bpy.data.objects.new(name, None)
    lib.link(root)
    for p in [stone, *other_parts]:
        p.parent = root
    return root


def drum(style, M):
    random.seed(10 + style)
    if style == 0:
        # A fluted column on a stepped base, under a moulded capital, with a band of light.
        base = _cyl(1.25, 1.2, 0.22, 0, 32, "base")
        base2 = _cyl(1.1, 1.05, 0.14, 0.22, 32, "base2")
        shaft = _cyl(0.92, 0.84, TALL - 0.78, 0.36, 48, "shaft")
        _subdivide_shaft(shaft, 6)
        _flute(shaft, 16, 0.08)
        cap = _cyl(0.9, 1.2, 0.26, TALL - 0.42, 32, "cap")
        top = _cyl(1.22, 1.22, 0.16, TALL - 0.16, 4, "abacus")
        top.rotation_euler.z = PI / 4
        band = _mat(_cyl(0.9, 0.9, 0.12, TALL * 0.72, 32, "band"), M["accent"])
        parts = [base, base2, shaft, cap, top]
        for p in parts:
            _bevel(p, 0.02)
        return _finish("pillar_drum_0", parts, [band])
    if style == 1:
        # A drum broken at half its height, a jagged top, and a piece of it on the floor.
        base = _cyl(1.25, 1.2, 0.22, 0, 32, "base")
        h = TALL * 0.5
        shaft = _cyl(0.92, 0.86, h, 0.22, 40, "shaft")
        _subdivide_shaft(shaft, 4)
        _flute(shaft, 16, 0.08)
        for v in shaft.data.vertices:
            if v.co.z > h + 0.1:
                v.co.z += random.uniform(-0.45, 0.25)
        fallen = _cyl(0.86, 0.86, 1.3, 0, 32, "fallen")
        _flute(fallen, 16, 0.08)
        fallen.rotation_euler = (PI / 2, 0, 0.7)
        fallen.location = (1.4, 0.8, 0.86)
        chips = [_box(0.3, 0.25, 0.2, (random.uniform(-1.4, 1.6), random.uniform(-1.4, 1.4), 0.1), (0, 0, random.uniform(0, 3)), f"chip{i}") for i in range(5)]
        parts = [base, shaft, fallen, *chips]
        for p in parts:
            _rough(p, 0.04)
        return _finish("pillar_drum_1", parts)
    if style == 2:
        # An obelisk on a plinth, three bands of light up its face.
        plinth = _box(2.4, 2.4, 0.4, (0, 0, 0.2), name="plinth")
        step = _box(2.0, 2.0, 0.2, (0, 0, 0.5), name="step")
        bpy.ops.mesh.primitive_cone_add(radius1=0.95, radius2=0.55, depth=TALL - 0.9, vertices=4, location=(0, 0, 0.6 + (TALL - 0.9) / 2), rotation=(0, 0, PI / 4))
        shaft = _obj("shaft")
        bpy.ops.mesh.primitive_cone_add(radius1=0.55, radius2=0, depth=0.6, vertices=4, location=(0, 0, TALL - 0.3 + 0.3), rotation=(0, 0, PI / 4))
        tip = _obj("tip")
        bands = []
        for i in range(3):
            z = 1.4 + i * 0.75
            k = 0.95 - (z - 0.6) / (TALL - 0.9) * 0.4
            b = _box(k * 1.43, k * 1.43, 0.08, (0, 0, z), (0, 0, 0), f"band{i}")
            bands.append(_mat(b, M["accent"]))
        parts = [plinth, step, shaft, tip]
        for p in parts:
            _bevel(p, 0.03)
        return _finish("pillar_drum_2", parts, bands)
    # A hooded figure of stone, head bowed, hands folded on a sword.
    plinth = _box(2.0, 2.0, 0.5, (0, 0, 0.25), name="plinth")
    _bevel(plinth, 0.05)
    mb = bpy.data.metaballs.new("robe")
    mb.resolution = 0.08
    robe_obj = lib.link(bpy.data.objects.new("robe", mb))
    for z, r in ((0.9, 0.75), (1.5, 0.62), (2.1, 0.55), (2.6, 0.6), (3.0, 0.5)):
        el = mb.elements.new()
        el.co = (0, 0, z)
        el.radius = r * 1.3
    hood = mb.elements.new()
    hood.co = (0.12, 0, 3.45)
    hood.radius = 0.55
    lib.select_only(robe_obj)
    bpy.ops.object.convert(target="MESH")
    robe = bpy.context.active_object
    robe.name = "robe"
    _rough(robe, 0.05)
    sword = _box(0.08, 0.12, 1.6, (0.62, 0, 1.6), name="sword")
    guard = _box(0.1, 0.5, 0.08, (0.62, 0, 2.35), name="guard")
    return _finish("pillar_drum_3", [plinth, robe, sword, guard])


def pier(style, M):
    random.seed(20 + style)

    def blocks(h, side=1.5, z0=0.3):
        """A square pier laid in courses of stone, each a little out of true."""
        out = []
        n = max(2, int(h / 0.55))
        for i in range(n):
            ch = h / n
            b = _box(side + random.uniform(-0.04, 0.04), side + random.uniform(-0.04, 0.04), ch - 0.03, (random.uniform(-0.02, 0.02), random.uniform(-0.02, 0.02), z0 + ch * (i + 0.5)), (0, 0, random.uniform(-0.03, 0.03)), f"course{i}")
            _bevel(b, 0.05)
            out.append(b)
        return out

    if style == 0:
        plinth = _box(2.0, 2.0, 0.3, (0, 0, 0.15), name="plinth")
        cap = _box(2.0, 2.0, 0.25, (0, 0, TALL - 0.12), name="cap")
        _bevel(plinth, 0.05)
        _bevel(cap, 0.05)
        return _finish("pillar_pier_0", [plinth, cap, *blocks(TALL - 0.55)])
    if style == 1:
        # Bound in iron, a chain hanging from it.
        iron = []
        for z in (1.0, TALL - 1.0):
            b = _box(1.62, 1.62, 0.16, (0, 0, z), name="strap")
            iron.append(_mat(b, M["iron"]))
        for i in range(8):
            bpy.ops.mesh.primitive_torus_add(major_radius=0.12, minor_radius=0.035, location=(0.82, 0, TALL - 1.25 - i * 0.2), rotation=(0, PI / 2 if i % 2 else 0, PI / 2 if i % 2 else 0))
            iron.append(_mat(_obj(f"link{i}"), M["iron"]))
        plinth = _box(2.0, 2.0, 0.3, (0, 0, 0.15), name="plinth")
        _bevel(plinth, 0.05)
        return _finish("pillar_pier_1", [plinth, *blocks(TALL - 0.3)], iron)
    if style == 2:
        # Broken off: a few courses left standing, the rest fallen beside it.
        plinth = _box(2.0, 2.0, 0.3, (0, 0, 0.15), name="plinth")
        _bevel(plinth, 0.05)
        standing = blocks(TALL * 0.45)
        fallen = []
        for i in range(4):
            b = _box(1.4, 1.4, 0.5, (1.3 + i * 0.35, -0.6 + i * 0.5, 0.25 + (i % 2) * 0.3), (random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), random.uniform(0, 1.5)), f"fallen{i}")
            _bevel(b, 0.06)
            _rough(b, 0.05)
            fallen.append(b)
        return _finish("pillar_pier_2", [plinth, *standing, *fallen])
    # A pedestal holding a bowl of light.
    plinth = _box(2.0, 2.0, 0.3, (0, 0, 0.15), name="plinth")
    _bevel(plinth, 0.05)
    shaft = _cyl(0.5, 0.38, 2.0, 0.3, 16, "shaft")
    _flute(shaft, 8, 0.12)
    bowl = _mat(_cyl(0.5, 1.0, 0.35, 2.3, 24, "bowl"), M["iron"])
    orb = bpy.ops.mesh.primitive_ico_sphere_add(radius=0.42, subdivisions=3, location=(0, 0, 2.85))
    orb = _mat(_obj("orb"), M["accent"])
    return _finish("pillar_pier_3", [plinth, shaft], [bowl, orb])


def cave(style, M):
    random.seed(30 + style)

    def spike(r, h, loc, tilt=(0, 0), name="s"):
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r * 0.08, depth=h, vertices=10, location=(loc[0], loc[1], h / 2), rotation=(tilt[0], tilt[1], 0))
        o = _obj(name)
        _subdivide_shaft(o, 3)
        _rough(o, r * 0.25, 0.4)
        return o

    if style == 0:
        parts = [spike(1.0, TALL + 0.6, (0, 0), name="main"), spike(0.5, 2.2, (0.7, 0.35), (0.15, -0.2), "side1"), spike(0.4, 1.6, (-0.6, -0.5), (-0.2, 0.15), "side2")]
        gem = bpy.ops.mesh.primitive_ico_sphere_add(radius=0.25, subdivisions=1, location=(0.55, -0.45, 1.9))
        return _finish("pillar_cave_0", parts, [_mat(_obj("gem"), M["accent"])])
    if style == 1:
        # A spire of crystal grown from a stone foot.
        bpy.ops.mesh.primitive_ico_sphere_add(radius=0.95, subdivisions=2, location=(0, 0, 0.4))
        foot = _obj("foot")
        _rough(foot, 0.2, 0.5)
        crystals = []
        for i in range(5):
            h = TALL * (0.95 - i * 0.15)
            bpy.ops.mesh.primitive_cone_add(radius1=0.42 - i * 0.05, radius2=0.04, depth=h, vertices=6, location=(random.uniform(-0.35, 0.35), random.uniform(-0.35, 0.35), h / 2 + 0.2), rotation=(random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), random.uniform(0, 3)))
            crystals.append(_mat(_obj(f"crystal{i}"), M["accent"]))
        return _finish("pillar_cave_1", [foot], crystals)
    if style == 2:
        # Boulders stacked by no hand.
        parts, z = [], 0
        for i in range(4):
            r = 1.05 - i * 0.18
            bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=3, location=(random.uniform(-0.1, 0.1), random.uniform(-0.1, 0.1), z + r * 0.85))
            o = _obj(f"boulder{i}")
            o.scale = (1, 1, 0.8)
            _rough(o, r * 0.3, 0.5)
            parts.append(o)
            z += r * 1.45
        return _finish("pillar_cave_2", parts)
    parts = []
    for i in range(6):
        a = i / 6 * math.tau + random.uniform(0, 0.5)
        h = random.uniform(1.8, TALL)
        parts.append(spike(random.uniform(0.35, 0.6), h, (math.cos(a) * 0.5, math.sin(a) * 0.5), (random.uniform(-0.2, 0.2), random.uniform(-0.2, 0.2)), f"spike{i}"))
    return _finish("pillar_cave_3", parts)


def wall_block(M):
    """One block of a low wall: rough-cut, a little out of true; side by side they make the wall."""
    random.seed(40)
    b = _box(1.9, 1.9, 1.2, (0, 0, 0.6), (0, 0, 0.05), "block")
    _subdivide_shaft(b, 3)
    _rough(b, 0.08, 0.5)
    _bevel(b, 0.04)
    top = _box(1.2, 1.1, 0.25, (0.05, 0, 1.32), (0, 0, -0.08), "capstone")
    _rough(top, 0.05)
    return _finish("wall_block", [b, top])


def build_props():
    M = {
        "stone": material("stone", 0x9a9fac, rough=0.95),
        "iron": material("iron", 0x2c2f36, rough=0.5, metal=0.8),
        "accent": material("accent", 0x5ee6ff, emit=0x5ee6ff, strength=2),
    }
    made = []
    for style in range(4):
        made += [drum(style, M), pier(style, M), cave(style, M)]
    made.append(wall_block(M))
    # Any mesh without a material yet is stone.
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.data.materials:
            o.data.materials.append(M["stone"])
    # Spread out so the preview shows them side by side; the game re-centres each.
    for i, root in enumerate(made):
        root.location = ((i % 6) * 3.2, (i // 6) * 3.2, 0)
    return made
