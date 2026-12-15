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

The room's architecture and dressing are in the same file, modelled at a
tenth of the game's size (one unit here is ten in the game), each facing
the room along -Y with its back to the wall:

    wall_0..2           one stretch of wall, 11 long, 8 high, 3 thick: courses
                        of cut stone on a plinth under a cornice; its face at y = 0
    wall_low            the near wall, kept low so it never hides the floor
    wall_cave           a cavern's wall of rough rock
    wall_buttress       a stepped buttress against the wall
    door_arch, door_low a doorway's frame, 16 wide inside; the low one for the near wall
    floor_trim          a border of edge stones along the foot of a wall
    prop_*              what stands along the walls (see PROPS below)

"masonry" carries a shade per stone in its vertex colours, so the game can
tint the whole wall and keep the stones apart; "wood", "bone", "cloth" and
"crystal" take the room's own colours. Empties named "flame" mark where the
game lights a fire.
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


# ---------------------------------------------------------------------------
# Architecture and dressing. One unit is ten of the game's; each faces -Y.

WALL_L, WALL_H, WALL_T = 11.0, 8.0, 3.0


def _tone(o, v):
    """One shade of grey over a whole part, kept in its vertex colours, so stones laid side by side differ as cut stone does."""
    me = o.data
    attr = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
    for d in attr.data:
        d.color = (v, v, v * 1.02, 1)
    return o


def _block(w, d, h, loc, M, tone, bevel=0.06, rot=(0, 0, 0), name="stone"):
    """A cut stone: bevelled, shaded, in masonry."""
    b = _box(w, d, h, loc, rot, name)
    _bevel(b, bevel, 1)
    _mat(b, M["masonry"])
    return _tone(b, tone)


def _prism(pts, y0, y1, name="prism"):
    """A flat shape in the XZ plane, given as points round its edge, made solid from y0 to y1."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new((x, y0, z)) for x, z in pts]
    face = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in ext["geom"]:
        if isinstance(v, bmesh.types.BMVert):
            v.co.y = y1
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return lib.link(bpy.data.objects.new(name, me))


def _ball(r, loc, scale=(1, 1, 1), sub=2, rough=0.0, name="ball"):
    bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=sub, location=loc)
    o = _obj(name)
    o.scale = scale
    lib.select_only(o)
    bpy.ops.object.transform_apply(scale=True)
    if rough:
        _rough(o, rough, 0.5)
    return o


def _rod(r, a, b, verts=8, name="rod"):
    """A round bar from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
    o = _obj(name)
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    lib.select_only(o)
    bpy.ops.object.transform_apply(rotation=True)
    return o


def _loft(rings, n=24, folds=0, name="loft"):
    """
    A closed body through rings across Z: each ring is (z, rx, ry, fold),
    an ellipse whose edge ripples in `folds` folds by `fold` of its radius,
    for draped cloth and turned stone alike.
    """
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    loops = []
    for z, rx, ry, fold in rings:
        loop = []
        for i in range(n):
            a = i / n * math.tau
            k = 1 + fold * math.cos(a * folds)
            loop.append(bm.verts.new((math.cos(a) * rx * k, math.sin(a) * ry * k, z)))
        loops.append(loop)
    for lo, hi in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    bm.faces.new(list(reversed(loops[0])))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return lib.link(bpy.data.objects.new(name, me))


def _flame(root, loc):
    """Mark where the game sets a fire."""
    e = bpy.data.objects.new("flame", None)
    lib.link(e)
    e.location = loc
    e.parent = root
    return e


def _assemble(name, parts, smooth=0.6, flames=()):
    """Join the parts into one mesh (one piece per material in the game), without UVs: none of these take a texture."""
    o = _join(name + "_mesh", parts) if len(parts) > 1 else parts[0]
    o.name = name + "_mesh"
    me = o.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    col = me.color_attributes.get("Col")
    if col:
        # Joining leaves no colour set marked active, and the exporter writes only the active one.
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = me.color_attributes.find("Col")
    lib.select_only(o)
    bpy.ops.object.shade_auto_smooth(angle=smooth)
    root = bpy.data.objects.new(name, None)
    lib.link(root)
    o.parent = root
    for f in flames:
        _flame(root, f)
    return root


def _courses(M, x0, x1, z0, z1, rows, y=0.0, depth=0.6, gap=0.05, widths=(1.3, 2.5), skip=None):
    """
    Stone laid in courses between x0 and x1, z0 and z1, the face at y. The
    joints run round the length, so a stone cut by one end carries on from the
    other end when two stretches stand side by side.
    """
    out = []
    span = x1 - x0
    heights = [random.uniform(0.8, 1.2) for _ in range(rows)]
    k = (z1 - z0) / sum(heights)
    z = z0
    for r, h in enumerate(heights):
        h *= k
        start = random.uniform(0, span)
        joints, at = [start], start
        while True:
            at += random.uniform(*widths)
            if at > start + span - widths[0] * 0.6:
                break
            joints.append(at)
        joints = sorted(j % span for j in joints)
        runs = [(joints[i], joints[i + 1]) for i in range(len(joints) - 1)]
        runs += [(joints[-1], span), (0, joints[0])]
        for i, (a, b) in enumerate(runs):
            if b - a < 0.15:
                continue
            if skip and skip(r, i):
                continue
            ga = gap if a > 0 else 0
            gb = gap if b < span else 0
            w = b - a - ga - gb
            out_by = random.uniform(0, 0.07)
            out.append(_block(w, depth, h - gap, (x0 + a + ga + w / 2, y - out_by + depth / 2, z + h / 2), M, random.uniform(0.5, 0.85), rot=(random.uniform(-0.01, 0.01), 0, random.uniform(-0.012, 0.012)), name=f"course{r}_{i}"))
        z += h
    return out


def wall(variant, M):
    """One stretch of wall: a plinth, courses of stone, a cornice; the variants differ in their stones and their wear."""
    random.seed(50 + variant)
    L, Hh, T = WALL_L, WALL_H, WALL_T
    x0, x1 = -L / 2, L / 2
    core = _tone(_mat(_box(L, T - 0.5, Hh, (0, 0.5 + (T - 0.5) / 2, Hh / 2), name="core"), M["masonry"]), 0.18)
    plinth = _block(L, 1.2, 0.7, (0, 0.6 - 0.45, 0.35), M, 0.62, 0.08, name="plinth")
    band = _block(L, T + 0.25, 0.25, (0, T / 2 - 0.125, Hh - 0.6), M, 0.66, 0.04, name="band")
    ledge = _block(L, T + 0.5, 0.35, (0, T / 2 - 0.25, Hh - 0.175), M, 0.7, 0.06, name="ledge")
    parts = [core, plinth, band, ledge]
    if variant == 1:
        # Worn: a stone fallen out of the third course, its pieces at the foot of the wall.
        gone = {(2, 1), (4, 3)}
        parts += _courses(M, x0, x1, 0.7, Hh - 0.73, 6, skip=lambda r, i: (r, i) in gone)
        for i in range(5):
            c = _block(random.uniform(0.3, 0.7), random.uniform(0.3, 0.6), random.uniform(0.2, 0.4), (random.uniform(-3, 0), random.uniform(-0.9, -0.5), 0.15), M, random.uniform(0.45, 0.7), 0.05, (random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), random.uniform(0, 3)), f"chip{i}")
            parts.append(c)
    elif variant == 2:
        # A flat pilaster in the middle, so a long wall has a rhythm to it.
        parts += _courses(M, x0, x1, 0.7, Hh - 0.73, 6)
        for i, z in enumerate((0.7, 2.4, 4.1, 5.8)):
            parts.append(_block(1.6, 0.4, 1.65, (0, -0.25, z + 0.83), M, random.uniform(0.6, 0.8), 0.06, name=f"pilaster{i}"))
        parts.append(_block(2.0, 0.65, 0.4, (0, -0.2, 0.9), M, 0.66, 0.06, name="pilaster_foot"))
    else:
        parts += _courses(M, x0, x1, 0.7, Hh - 0.73, 6)
    return _assemble(f"wall_{variant}", parts)


def wall_low(M):
    """The near wall: low, so the camera looks over it; a course or two under a capping."""
    random.seed(55)
    L = WALL_L
    core = _tone(_mat(_box(L, 2.5, 2.2, (0, 1.75, 1.1), name="core"), M["masonry"]), 0.18)
    parts = [core, _block(L, 1.0, 0.4, (0, 0.2, 0.2), M, 0.6, 0.06, name="plinth")]
    parts += _courses(M, -L / 2, L / 2, 0.4, 1.9, 2, depth=0.6)
    parts.append(_block(L, WALL_T + 0.3, 0.3, (0, WALL_T / 2 - 0.15, 2.05), M, 0.7, 0.06, name="cap"))
    return _assemble("wall_low", parts)


def wall_cave(M):
    """A cavern's wall: rock bulging out of the dark, not laid by anyone."""
    random.seed(56)
    L, Hh = WALL_L, WALL_H
    core = _box(L, 2.4, Hh + 0.4, (0, 1.6, (Hh + 0.4) / 2), name="core")
    lib.select_only(core)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.subdivide(number_cuts=7)
    bpy.ops.object.mode_set(mode="OBJECT")
    _rough(core, 0.9, 0.35)
    parts = [core]
    # Ledges and bulges of rock in two rough tiers.
    for i in range(18):
        r = random.uniform(1.3, 2.1)
        x = -L / 2 + (i % 6 + 0.5) * L / 6 + random.uniform(-0.5, 0.5)
        z = (0.9, 3.6, 6.4)[i // 6] + random.uniform(-0.5, 0.5)
        parts.append(_ball(r, (x, 0.9 + r * 0.1, z), (1.1, 0.55, random.uniform(0.7, 1.0)), 3, r * 0.3, f"bulge{i}"))
    for i in range(5):
        r = random.uniform(0.5, 1.0)
        parts.append(_ball(r, (random.uniform(-L / 2, L / 2), random.uniform(-0.6, 0), r * 0.4), (1, 0.8, 0.6), 1, r * 0.2, f"scree{i}"))
    for p in parts:
        _mat(p, M["stone"])
    return _assemble("wall_cave", parts, smooth=0.9)


def buttress(M):
    """A buttress stepped back as it rises, laid in courses like the wall behind it."""
    random.seed(57)
    parts = []
    z = 0.0
    for i, (w, d, h) in enumerate(((3.6, 1.9, 0.6), (3.4, 1.7, 1.2), (3.4, 1.7, 1.2), (3.2, 1.5, 1.1), (3.0, 1.3, 1.1), (3.0, 1.3, 1.1), (2.8, 1.1, 1.1), (2.8, 1.1, 1.0))):
        parts.append(_block(w, d + 0.5, h - 0.05, (0, 0.25 - d / 2, z + h / 2), M, random.uniform(0.55, 0.8), 0.07, name=f"course{i}"))
        z += h
    # A weathered top, sloped so rain (were there any) would run off.
    parts.append(_mat(_prism([(-1.5, z), (1.5, z), (1.5, z + 0.25), (-1.5, z + 0.25)], -1.3, 0.5, "cap"), M["masonry"]))
    _tone(parts[-1], 0.7)
    bpy.ops.mesh.primitive_cone_add(radius1=1.6, radius2=0.0, depth=0.7, vertices=4, location=(0, -0.4, z + 0.6), rotation=(0, 0, PI / 4))
    slope = _obj("slope")
    slope.scale = (1, 0.55, 1)
    lib.select_only(slope)
    bpy.ops.object.transform_apply(scale=True)
    parts.append(_tone(_mat(slope, M["masonry"]), 0.62))
    return _assemble("wall_buttress", parts)


def door_arch(M):
    """
    A doorway's frame for a wall 3 thick: two piers, a flat arch of wedge
    stones with a keystone that holds a little of the gate's light, and the
    wall carried over the top. 16 wide inside, the arch springing at 7, above
    the doorway's field of light.
    """
    random.seed(58)
    parts, lit = [], []
    inner, pier = 8.0, 1.7
    spring, rise, ring = 7.0, 1.6, 1.4
    for side in (-1, 1):
        x = side * (inner + pier / 2)
        parts.append(_block(pier + 0.5, WALL_T + 1.0, 0.6, (x, WALL_T / 2 - 0.5, 0.3), M, 0.6, 0.08, name="pier_foot"))
        z = 0.6
        for i, h in enumerate((1.3, 1.1, 1.3, 1.1, 1.3)):
            w = pier if i % 2 else pier - 0.15
            parts.append(_block(w, WALL_T + 0.6, h - 0.05, (x + side * (pier - w) / 2, WALL_T / 2 - 0.3, z + h / 2), M, random.uniform(0.55, 0.8), 0.07, name=f"pier{i}"))
            z += h
        parts.append(_block(pier + 0.4, WALL_T + 0.9, 0.4, (x, WALL_T / 2 - 0.45, spring + 0.2), M, 0.7, 0.07, name="impost"))
        parts.append(_block(pier, WALL_T + 0.4, 1.6, (x, WALL_T / 2 - 0.2, spring + 0.4 + 0.8), M, 0.62, 0.06, name="skewback"))
    # The arch: wedge stones on a circle through both springs and the crown.
    R = (inner * inner + rise * rise) / (2 * rise)
    cz = spring + 0.4 + rise - R
    a0 = math.asin(inner / R)
    n = 9
    for i in range(n):
        t0 = -a0 + 2 * a0 * i / n + 0.004
        t1 = -a0 + 2 * a0 * (i + 1) / n - 0.004
        out = R + ring + (0.45 if i == n // 2 else 0)
        pts = [(R * math.sin(t0), cz + R * math.cos(t0)), (R * math.sin(t1), cz + R * math.cos(t1)), (out * math.sin(t1), cz + out * math.cos(t1)), (out * math.sin(t0), cz + out * math.cos(t0))]
        v = _prism(pts, -0.35 if i == n // 2 else -0.2, WALL_T + 0.2, f"voussoir{i}")
        _bevel(v, 0.05, 1)
        parts.append(_tone(_mat(v, M["masonry"]), 0.72 if i == n // 2 else random.uniform(0.55, 0.75)))
        if i == n // 2:
            # A cut mark on the keystone, holding a little of the gate's light.
            mx, mz = 0, cz + R + ring * 0.55
            lit.append(_mat(_box(0.36, 0.06, 0.36, (mx, -0.39, mz), (0, PI / 4, 0)), M["accent"]))
    # The wall carried over the arch, up to a cornice.
    top = cz + R + ring + 0.6
    edge = inner + pier
    pts = [(-edge, top), (-edge, spring + 2.0)]
    for i in range(17):
        t = -a0 + 2 * a0 * i / 16
        pts.append(((R + ring) * math.sin(t) * 1.002, cz + (R + ring) * math.cos(t) - 0.02))
    pts += [(edge, spring + 2.0), (edge, top)]
    over = _prism(pts, 0.05, WALL_T, "spandrel")
    parts.append(_tone(_mat(over, M["masonry"]), 0.5))
    parts.append(_block(2 * edge + 0.6, WALL_T + 0.8, 0.45, (0, WALL_T / 2 - 0.4, top + 0.22), M, 0.7, 0.07, name="cornice"))
    return _assemble("door_arch", parts + lit)


def door_low(M):
    """The near wall's doorway: two low posts, so the camera still sees the floor."""
    random.seed(59)
    parts = []
    for side in (-1, 1):
        x = side * 8.85
        parts.append(_block(1.9, WALL_T + 0.8, 0.5, (x, WALL_T / 2 - 0.4, 0.25), M, 0.6, 0.07, name="foot"))
        parts.append(_block(1.6, WALL_T + 0.4, 2.1, (x, WALL_T / 2 - 0.2, 1.55), M, random.uniform(0.55, 0.75), 0.07, name="post"))
        parts.append(_block(2.0, WALL_T + 0.9, 0.35, (x, WALL_T / 2 - 0.45, 2.77), M, 0.7, 0.07, name="cap"))
    return _assemble("door_low", parts)


def floor_trim(M):
    """Edge stones along the foot of a wall: a border, then a dark joint, then the room's flags."""
    random.seed(60)
    parts = []
    L = WALL_L
    at = -L / 2
    while at < L / 2 - 0.2:
        w = min(random.uniform(1.4, 2.6), L / 2 - at)
        parts.append(_block(w - 0.06, 1.9, random.uniform(0.07, 0.11), (at + w / 2, -1.0, 0.05), M, random.uniform(0.5, 0.75), 0.03, name="edge"))
        at += w
    # A kerb at the border's inner edge.
    parts.append(_block(L, 0.3, 0.16, (0, -2.1, 0.08), M, 0.7, 0.04, name="kerb"))
    return _assemble("floor_trim", parts, smooth=0.3)


def sarcophagus(M):
    """A stone coffin on a plinth, panels cut in its sides, an effigy carved on its lid, the lid pushed a little askew."""
    random.seed(61)
    st = M["stone"]
    parts = [_box(7.8, 3.4, 0.35, (0, 0, 0.175), name="plinth"), _box(7.4, 3.0, 1.85, (0, 0, 0.35 + 0.925), name="chest")]
    # Raised frames round three panels on the long side, and one at each end.
    for i in (-1, 0, 1):
        for dz in (0.55, 2.0):
            parts.append(_box(2.2, 0.12, 0.12, (i * 2.35, -1.54, dz), name="rail"))
        for dx in (-1.05, 1.05):
            parts.append(_box(0.12, 0.12, 1.45, (i * 2.35 + dx, -1.54, 1.275), name="stile"))
    for x in (-3.55, 3.55):
        for y in (-1.35, 1.35):
            parts.append(_box(0.45, 0.45, 2.1, (x, y, 1.3), name="post"))
    lid = _box(7.9, 3.4, 0.45, (0, 0, 0), name="lid")
    parts_lid = [lid]
    # The effigy: a figure lying with its hands folded on a sword, its head on a cushion.
    fig = _loft([(-3.45, 0.22, 0.1, 0), (-3.2, 0.42, 0.28, 0), (-2.2, 0.55, 0.3, 0.04), (-0.8, 0.66, 0.3, 0.04), (0.6, 0.78, 0.36, 0.03), (1.6, 0.86, 0.4, 0), (2.2, 0.8, 0.34, 0), (2.45, 0.3, 0.22, 0), (2.5, 0.05, 0.05, 0)], 20, 6, "effigy")
    fig.rotation_euler = (0, PI / 2, 0)
    fig.location = (0, 0, 0.22)
    lib.select_only(fig)
    bpy.ops.object.transform_apply(location=True, rotation=True)
    parts_lid += [
        fig,
        _ball(0.38, (2.85, 0, 0.42), (1.1, 0.95, 0.85), 3, name="head"),
        _box(1.0, 1.6, 0.25, (3.05, 0, 0.3), name="cushion"),
        _ball(0.22, (0.9, 0, 0.62), (1.4, 1.2, 0.6), 2, name="hands"),
        _box(3.6, 0.14, 0.08, (-0.9, 0, 0.6), name="blade"),
        _box(0.14, 0.8, 0.1, (0.95, 0, 0.62), name="guard"),
    ]
    parts_lid.append(fig)
    for p in parts:
        _bevel(p, 0.04, 1)
    _bevel(lid, 0.08, 2)
    lid_obj = _join("lid", parts_lid)
    lid_obj.location = (0.25, 0.15, 2.2 + 0.225)
    lid_obj.rotation_euler.z = 0.07
    lib.select_only(lid_obj)
    bpy.ops.object.transform_apply(location=True, rotation=True)
    for p in parts + [lid_obj]:
        _mat(p, st)
    return _assemble("prop_sarcophagus", parts + [lid_obj])


def bones(M):
    """A scatter of long bones, a few ribs and a skull."""
    random.seed(62)
    parts = []
    for i in range(7):
        ln = random.uniform(1.2, 2.0)
        a = random.uniform(0, PI)
        x, y = random.uniform(-2, 2), random.uniform(-1.1, 1.1)
        dx, dy = math.cos(a) * ln / 2, math.sin(a) * ln / 2
        z = 0.12 + (0.12 if i % 3 == 0 else 0)
        parts.append(_rod(0.07, (x - dx, y - dy, z), (x + dx, y + dy, z), 6, f"shaft{i}"))
        for s in (-1, 1):
            parts.append(_ball(0.13, (x + s * dx, y + s * dy, z), (1, 1, 0.8), 1, name=f"knob{i}"))
    for i in range(4):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.6 - i * 0.06, minor_radius=0.045, major_segments=16, minor_segments=4)
        rib = _obj(f"rib{i}")
        # Keep only half the ring, stood on end: a rib arching off the floor, not a hoop.
        bm = bmesh.new()
        bm.from_mesh(rib.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < -0.02], context="VERTS")
        bm.to_mesh(rib.data)
        bm.free()
        rib.location = (0.9 + i * 0.3, 0.45, 0.0)
        rib.rotation_euler = (PI / 2 - 0.5, 0, 0.25)
        parts.append(rib)
    parts.append(_rod(0.06, (0.7, 0.75, 0.08), (2.0, 0.85, 0.08), 6, "spine"))
    skull = _ball(0.42, (-1.2, -0.5, 0.4), (1.15, 0.95, 0.95), 3, name="skull")
    jaw = _ball(0.26, (-0.9, -0.5, 0.18), (1.1, 1, 0.6), 1, name="jaw")
    parts += [skull, jaw]
    for p in parts:
        _mat(p, M["bone"])
    sockets = [_mat(_ball(0.1, (-0.88, -0.5 + s * 0.17, 0.48), sub=1, name="socket"), M["dark"]) for s in (-1, 1)]
    return _assemble("prop_bones", parts + sockets, smooth=1.0)


def spear_rack(M):
    """A wooden rack against the wall, five spears stood in it."""
    random.seed(63)
    wood, iron = M["wood"], M["iron"]
    frame = []
    for x in (-3.0, 3.0):
        frame.append(_box(0.3, 0.3, 5.0, (x, 0.2, 2.5), name="upright"))
        frame.append(_box(0.4, 1.4, 0.25, (x, -0.1, 0.125), name="foot"))
    for z in (1.8, 4.6):
        frame.append(_box(6.4, 0.35, 0.3, (0, 0.2, z), name="bar"))
    for p in frame:
        _bevel(p, 0.04, 1)
        _mat(p, wood)
    spears = []
    for i in range(-2, 3):
        x = i * 1.2 + random.uniform(-0.1, 0.1)
        tilt = random.uniform(-0.04, 0.04)
        top = (x + tilt * 6.4, -0.05, 6.4)
        spears.append(_mat(_rod(0.07, (x, -0.05, 0.1), top, 6, "shaft"), wood))
        bpy.ops.mesh.primitive_cone_add(radius1=0.2, radius2=0.0, depth=0.9, vertices=4, location=(top[0], top[1], top[2] + 0.45))
        head = _obj("head")
        head.scale = (1, 0.35, 1)
        lib.select_only(head)
        bpy.ops.object.transform_apply(scale=True)
        spears.append(_mat(head, iron))
        spears.append(_mat(_cyl(0.1, 0.09, 0.25, top[2] - 0.2, 6, "socket"), iron))
        spears[-1].location.x, spears[-1].location.y = top[0], top[1]
    return _assemble("prop_spear_rack", frame + spears, smooth=0.3)


def crate(M):
    """A plank crate, 3 on a side: boards, battens at its edges, a brace across each face."""
    random.seed(64)
    wood, iron = M["wood"], M["iron"]
    s = 3.0
    parts = [_box(s - 0.2, s - 0.2, s - 0.2, (0, 0, s / 2), name="body")]
    h = s / 2
    for ax in range(3):
        for a in (-1, 1):
            for b in (-1, 1):
                size = [0.24, 0.24, 0.24]
                size[ax] = s
                loc = [0, 0, 0]
                others = [k for k in range(3) if k != ax]
                loc[others[0]] = a * (h - 0.12)
                loc[others[1]] = b * (h - 0.12)
                loc[2] += h
                parts.append(_box(*size, tuple(loc), name="batten"))
    # A diagonal brace on the front and the sides.
    parts.append(_box(s * 1.25, 0.12, 0.22, (0, -h - 0.02, h), (0, PI / 4, 0), "brace"))
    parts.append(_box(0.12, s * 1.25, 0.22, (h + 0.02, 0, h), (-PI / 4, 0, 0), "brace"))
    parts.append(_box(0.12, s * 1.25, 0.22, (-h - 0.02, 0, h), (PI / 4, 0, 0), "brace"))
    # Board seams on the body, cut as shallow grooves.
    for z in (0.75, 1.5, 2.25):
        parts.append(_box(s - 0.15, s - 0.15, 0.04, (0, 0, z), name="seam"))
    for p in parts:
        _bevel(p, 0.025, 1)
        _mat(p, wood)
    for p in parts[-3:]:
        _mat(p, M["dark"])
    nails = [_mat(_ball(0.06, (x * (h - 0.12), -h - 0.06, z), sub=1, name="nail"), iron) for x in (-1, 1) for z in (0.3, s - 0.3)]
    return _assemble("prop_crate", parts + nails, smooth=0.3)


def barrel(M):
    """A coopered barrel: staves bellied out, three iron hoops, a sunk head."""
    random.seed(65)
    r, h = 1.2, 3.0
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=20, location=(0, 0, h / 2))
    body = _obj("staves")
    _subdivide_shaft(body, 5)
    for v in body.data.vertices:
        t = (v.co.z) / (h / 2)
        k = 1 + 0.12 * (1 - t * t)
        a = math.atan2(v.co.y, v.co.x)
        # Each stave a little proud of its neighbours.
        k *= 1 + 0.012 * math.cos(a * 20)
        if abs(v.co.z) < h / 2 - 1e-3:
            v.co.x *= k
            v.co.y *= k
    # Sink the heads: pull the end caps down into the staves.
    for v in body.data.vertices:
        if abs(abs(v.co.z) - h / 2) < 1e-3 and math.hypot(v.co.x, v.co.y) < r * 0.5:
            v.co.z -= math.copysign(0.08, v.co.z)
    body.location.z = h / 2
    _mat(body, M["wood"])
    hoops = []
    for z in (0.35, h / 2, h - 0.35):
        t = (z - h / 2) / (h / 2)
        rr = r * (1 + 0.12 * (1 - t * t)) + 0.02
        bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=0.06, major_segments=24, minor_segments=4, location=(0, 0, z))
        o = _obj("hoop")
        o.scale = (1, 1, 1.8)
        lib.select_only(o)
        bpy.ops.object.transform_apply(scale=True)
        hoops.append(_mat(o, M["iron"]))
    return _assemble("prop_barrel", [body, *hoops], smooth=0.7)


def brazier(M):
    """An iron bowl of coals on three legs, ringed where the legs meet."""
    random.seed(66)
    iron = M["iron"]
    parts = []
    for i in range(3):
        a = i / 3 * math.tau
        foot = (math.cos(a) * 1.0, math.sin(a) * 1.0, 0.05)
        knee = (math.cos(a) * 0.45, math.sin(a) * 0.45, 1.6)
        top = (math.cos(a) * 0.7, math.sin(a) * 0.7, 3.0)
        parts += [_rod(0.08, foot, knee, 6), _rod(0.08, knee, top, 6), _ball(0.13, foot, (1, 1, 0.6), 1)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.52, minor_radius=0.06, major_segments=16, minor_segments=4, location=(0, 0, 1.6))
    parts.append(_obj("ring"))
    bowl = _cyl(0.7, 1.3, 0.75, 2.95, 20, "bowl")
    bpy.ops.mesh.primitive_torus_add(major_radius=1.3, minor_radius=0.07, major_segments=20, minor_segments=4, location=(0, 0, 3.7))
    parts += [bowl, _obj("lip")]
    for p in parts:
        _mat(p, iron)
    coals = []
    # A bed of dark coals, a few of them still glowing.
    coals.append(_mat(_ball(1.05, (0, 0, 3.45), (1, 1, 0.25), 2, 0.05, "bed"), M["dark"]))
    for i in range(14):
        a, d = random.uniform(0, math.tau), random.uniform(0, 0.9)
        coals.append(_mat(_ball(random.uniform(0.1, 0.2), (math.cos(a) * d, math.sin(a) * d, 3.62), sub=1, name="coal"), M["ember"] if i % 3 == 0 else M["dark"]))
    return _assemble("prop_brazier", parts + coals, smooth=0.7, flames=[(0, 0, 3.7)])


def statue(M):
    """A hooded figure on a plinth against the wall, head bowed, hands folded over a closed book; its face lost in the hood."""
    random.seed(67)
    plinth = _box(3.0, 3.0, 1.0, (0, 0.2, 0.5), name="plinth")
    step = _box(3.4, 3.4, 0.25, (0, 0.2, 0.125), name="step")
    _bevel(plinth, 0.06, 1)
    _bevel(step, 0.05, 1)
    # The robe: turned like a column, flaring at the hem, hanging in folds that fade towards the chest.
    z0 = 1.25
    robe = _loft([(z0, 1.12, 0.95, 0.07), (z0 + 0.35, 1.15, 0.97, 0.07), (z0 + 1.2, 0.98, 0.82, 0.06), (z0 + 2.4, 0.82, 0.68, 0.04), (z0 + 3.4, 0.8, 0.64, 0.02), (z0 + 3.9, 0.92, 0.66, 0), (z0 + 4.25, 0.78, 0.6, 0), (z0 + 4.45, 0.38, 0.36, 0), (z0 + 4.55, 0.1, 0.1, 0)], 28, 9, "robe")
    robe.location.y = 0.2
    # The hood, bowed forward over the face, and the sleeves meeting over a closed book.
    hood = _ball(0.66, (0, 0.12, z0 + 4.5), (1.0, 1.1, 1.15), 3, name="hood")
    # The hood falls over the shoulders as a short cape.
    cape = _loft([(z0 + 3.7, 0.95, 0.72, 0.03), (z0 + 4.1, 0.9, 0.7, 0.02), (z0 + 4.5, 0.62, 0.6, 0)], 24, 7, "cape")
    cape.location.y = 0.2
    sleeves = [_rod(0.24, (side * 0.82, 0.05, z0 + 3.95), (side * 0.22, -0.62, z0 + 2.85), 10, "sleeve") for side in (-1, 1)]
    cuffs = [_ball(0.28, (side * 0.22, -0.62, z0 + 2.85), (1, 1, 0.9), 2, name="cuff") for side in (-1, 1)]
    book = _box(0.75, 0.35, 0.55, (0, -0.86, z0 + 2.8), (0.25, 0, 0), "book")
    _bevel(book, 0.03, 1)
    folds = [hood, cape, *sleeves, *cuffs]
    parts = [step, plinth, robe, book, *folds]
    for p in parts:
        _mat(p, M["stone"])
    face = _mat(_ball(0.36, (0, -0.42, z0 + 4.4), (0.95, 0.55, 1.15), 2, name="shadow"), M["dark"])
    return _assemble("prop_statue", parts + [face], smooth=0.8)


def banner(M):
    """A banner on an iron pole: swallow-tailed, hanging in loose folds, a border and a mark worked in gilt."""
    random.seed(68)
    iron = M["iron"]
    w, top, bottom = 2.8, 7.3, 2.3
    pole = [_mat(_rod(0.09, (-1.8, 0.1, 7.4), (1.8, 0.1, 7.4), 8, "pole"), iron)]
    for x in (-1.85, 1.85):
        pole.append(_mat(_ball(0.16, (x, 0.1, 7.4), sub=1, name="finial"), iron))
        pole.append(_mat(_rod(0.05, (x * 0.8, 0.1, 7.4), (x * 0.8, 0.45, 7.4), 6, "bracket"), iron))
    # The cloth: a grid, cut to a swallowtail at the foot, waved in folds.
    nx, nz = 12, 16
    me = bpy.data.meshes.new("cloth")
    bm = bmesh.new()
    grid = []
    for j in range(nz + 1):
        row = []
        for i in range(nx + 1):
            u = i / nx
            v = j / nz
            x = -w / 2 + u * w
            # The foot is cut in a V; the sides hang a little longer than the middle.
            notch = 0.9 * (1 - abs(u - 0.5) * 2)
            z = top - v * (top - bottom - (notch if v > 0 else 0) * v)
            y = 0.12 * math.sin(u * PI * 3 + 0.5) * v + 0.06 * v * v - 0.02
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bm.to_mesh(me)
    bm.free()
    cloth = _mat(lib.link(bpy.data.objects.new("cloth", me)), M["cloth"])
    lib.select_only(cloth)
    bpy.ops.object.shade_smooth()
    # Gilt: a band across the head, and a mark like an open eye.
    gilt = [_mat(_box(w, 0.04, 0.12, (0, -0.06, 6.85), name="band"), M["gilt"])]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.45, minor_radius=0.045, major_segments=16, minor_segments=4, location=(0, -0.08, 5.3), rotation=(PI / 2, 0, 0))
    eye = _obj("mark")
    eye.scale = (1, 1, 0.55)
    lib.select_only(eye)
    bpy.ops.object.transform_apply(scale=True)
    gilt.append(_mat(eye, M["gilt"]))
    gilt.append(_mat(_ball(0.13, (0, -0.1, 5.3), (1, 0.4, 1), 1, name="pupil"), M["gilt"]))
    return _assemble("prop_banner", pole + [cloth] + gilt, smooth=1.2)


def rubble(M):
    """A heap of broken stone fallen from the wall."""
    random.seed(69)
    parts = []
    for i in range(9):
        big = i < 4
        w, d, h = (random.uniform(1.0, 1.8), random.uniform(0.8, 1.3), random.uniform(0.6, 0.9)) if big else (random.uniform(0.3, 0.7),) * 3
        b = _box(w, d, h, (random.uniform(-2.4, 2.4), random.uniform(-1.0, 1.0), h * 0.4 + (0.35 if i == 3 else 0)), (random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), random.uniform(0, 3)), f"chunk{i}")
        _subdivide_shaft(b, 1)
        _rough(b, 0.08 if big else 0.04, 0.4)
        _bevel(b, 0.04, 1)
        parts.append(_mat(b, M["stone"]))
    return _assemble("prop_rubble", parts, smooth=0.5)


def crystals(M):
    """Crystals grown from a fold of rock: six-sided, pointed, leaning out from one root."""
    random.seed(70)
    foot = _mat(_ball(1.2, (0, 0, 0.1), (1.5, 1, 0.5), 2, 0.2, "foot"), M["stone"])
    parts = [foot]
    for i in range(6):
        h = random.uniform(2.0, 5.0) if i else 5.4
        r = random.uniform(0.35, 0.6)
        lean = (random.uniform(-0.45, 0.45), random.uniform(-0.35, 0.15))
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, vertices=6, location=(0, 0, h / 2))
        c = _obj(f"crystal{i}")
        # A point at the top: pull the top ring in to its centre.
        bm = bmesh.new()
        bm.from_mesh(c.data)
        tops = [f for f in bm.faces if f.normal.z > 0.9]
        bmesh.ops.poke(bm, faces=tops)
        for v in bm.verts:
            if abs(v.co.x) < 1e-4 and abs(v.co.y) < 1e-4 and v.co.z > 0:
                v.co.z += r * 1.4
        bm.to_mesh(c.data)
        bm.free()
        c.location = (random.uniform(-0.9, 0.9), random.uniform(-0.3, 0.4), 0.2 + h / 2)
        c.rotation_euler = (lean[1], lean[0], random.uniform(0, PI))
        lib.select_only(c)
        bpy.ops.object.transform_apply(location=True, rotation=True)
        parts.append(_mat(c, M["crystal"]))
    return _assemble("prop_crystals", parts, smooth=0.3)


def rocks(M):
    """Fallen rock: a few boulders split and settled."""
    random.seed(71)
    parts = []
    for i in range(6):
        r = random.uniform(0.6, 1.4) if i < 4 else random.uniform(0.3, 0.5)
        parts.append(_mat(_ball(r, (random.uniform(-2.5, 2.5), random.uniform(-1.1, 1.1), r * 0.45), (1, random.uniform(0.7, 1), random.uniform(0.6, 0.8)), 2, r * 0.25, f"rock{i}"), M["stone"]))
    return _assemble("prop_rocks", parts, smooth=0.9)


CANDLES = ((0.0, 0.0, 1.6), (0.55, 0.35, 1.1), (-0.5, 0.3, 0.9), (0.35, -0.45, 0.7), (-0.4, -0.4, 1.3), (0.95, -0.15, 0.5))


def candles(M):
    """Candles of every height stood together, wax run down them and pooled at their feet."""
    random.seed(72)
    parts, flames = [], []
    pool = _ball(1.1, (0.1, 0, 0), (1.15, 1, 0.12), 2, 0.02, "pool")
    parts.append(pool)
    for x, y, h in CANDLES:
        r = 0.16 + h * 0.03
        parts.append(_cyl(r, r * 0.95, h, 0.0, 10, "candle"))
        parts[-1].location.x, parts[-1].location.y = x, y
        # Drips down the side.
        for k in range(2):
            a = random.uniform(0, math.tau)
            parts.append(_ball(r * 0.22, (x + math.cos(a) * r * 0.95, y + math.sin(a) * r * 0.95, h * random.uniform(0.5, 0.9)), (1, 1, 3), 2, name="drip"))
        parts.append(_mat(_rod(0.02, (x, y, h - 0.02), (x, y, h + 0.12), 4, "wick"), M["dark"]))
        flames.append((x, y, h + 0.12))
    for p in parts:
        if not p.data.materials:
            _mat(p, M["wax"])
    return _assemble("prop_candles", parts, smooth=0.8, flames=flames)


def sconce(M):
    """A torch in an iron sconce: a plate on the wall, a bent arm, a cup, a torch of bound cloth."""
    random.seed(73)
    iron = M["iron"]
    plate = _box(0.5, 0.12, 1.1, (0, -0.06, 0), name="plate")
    _bevel(plate, 0.03, 1)
    parts = [plate, _rod(0.06, (0, -0.1, -0.35), (0, -0.55, 0.05), 6, "arm"), _rod(0.06, (0, -0.1, 0.3), (0, -0.55, 0.15), 6, "stay")]
    cup = _cyl(0.12, 0.24, 0.35, 0.0, 10, "cup")
    cup.location = (0, -0.6, 0.0)
    parts.append(cup)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.24, minor_radius=0.03, major_segments=12, minor_segments=4, location=(0, -0.6, 0.35))
    parts.append(_obj("cup_lip"))
    for p in parts:
        _mat(p, iron)
    stick = _mat(_rod(0.07, (0, -0.6, 0.1), (0, -0.68, 0.75), 6, "stick"), M["wood"])
    head = _mat(_ball(0.13, (0, -0.68, 0.8), (1, 1, 1.4), 1, name="wrap"), M["dark"])
    return _assemble("prop_sconce", parts + [stick, head], smooth=0.8, flames=[(0, -0.68, 0.9)])


PROPS = (
    sarcophagus, bones, spear_rack, crate, barrel, brazier, statue,
    banner, rubble, crystals, rocks, candles, sconce,
)


def build_props():
    M = {
        "stone": material("stone", 0x9a9fac, rough=0.95),
        "iron": material("iron", 0x2c2f36, rough=0.5, metal=0.8),
        "accent": material("accent", 0x5ee6ff, emit=0x5ee6ff, strength=2),
        "masonry": masonry_material(),
        "dark": material("dark", 0x0a0b0e, rough=1.0),
        "wood": material("wood", 0x5a3d24, rough=0.9),
        "bone": material("bone", 0xcfc8b4, rough=0.8),
        "cloth": material("cloth", 0x3a5aa0, rough=0.95),
        "gilt": material("gilt", 0xb08a3a, rough=0.4, metal=0.8),
        "crystal": material("crystal", 0x5ad0ff, rough=0.15, emit=0x5ad0ff, strength=1.5),
        "ember": material("ember", 0x3a1a10, rough=0.9, emit=0xff5a1a, strength=0.6),
        "wax": material("wax", 0xe8e0c8, rough=0.7),
    }
    made = []
    for style in range(4):
        made += [drum(style, M), pier(style, M), cave(style, M)]
    made.append(wall_block(M))
    # The architecture and dressing in rows of their own below the pillars.
    rest = [wall(0, M), wall(1, M), wall(2, M), wall_low(M), wall_cave(M), buttress(M), door_arch(M), door_low(M), floor_trim(M)]
    rest += [f(M) for f in PROPS]
    # Any mesh without a material yet is stone.
    for o in bpy.data.objects:
        if o.type == "MESH" and not o.data.materials:
            o.data.materials.append(M["stone"])
    # Spread out so the preview shows them side by side; the game re-centres each.
    for i, root in enumerate(made):
        root.location = ((i % 6) * 3.2, (i // 6) * 3.2, 0)
    for i, root in enumerate(rest):
        root.location = ((i % 5) * 13.0, 14.0 + (i // 5) * 9.0, 0)
    return made + rest


def masonry_material():
    """Stone whose shade per block comes from the vertex colours (see _tone)."""
    m = material("masonry", 0xffffff, rough=0.95)
    nodes = m.node_tree.nodes
    col = nodes.new("ShaderNodeVertexColor")
    col.layer_name = "Col"
    m.node_tree.links.new(col.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])
    return m
