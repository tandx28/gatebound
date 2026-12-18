"""
The city of Veyra's plaza, built in Blender into one file, city.glb, one
named object per piece, modelled at a tenth of the game's size (one unit
here is ten in the game, as in props.py):

    bld_<id>        one per building in BUILDINGS (src/game/hub.ts): its
                    footprint centred on the origin, its front along -Y
                    (the game turns it to the building's facing); the lodge
                    and trophy hall are modelled as they stand, door corner
                    toward the plaza, and are not turned
    portal          the gate portal: an upright oval stone ring on a dais
                    of 70, its opening toward the plaza (-Y)
    lantern_post    a lantern on an iron post (TOWN_PROPS "lantern")
    stall_0, stall_1  market stalls (TOWN_PROPS "stall", and the rank's extras)
    tree            a tree in a round stone bed (TOWN_PROPS "tree")
    fountain        a basin of 100 across (TOWN_PROPS "fountain", if one is placed)
    city_wall       20 long, its face at y = 0 toward the plaza (-Y)
    wall_tower      a round tower on the wall's line
    house_0..3      the town's houses round the plaza, fronts along -Y
    spire           a far tower for the skyline

Everything is painted (vertex colours on the "paint" and "metal"
materials), so a whole building is one or two draws. Materials named for
what the game does with them: "window" glows warm and flickers, "accent"
glows the Ledger's blue (capped), "violet" the echoes' colour, "forge" the
coals' orange, "water" is moved by the game. Empties mark where the game
adds what Blender cannot: "flame" (a fire and a lent light), "smoke" (a
chimney's smoke), "sign" (the Association's rank letter), "plaque" (its
name board), "rack0..3" (the lodge's weapons), "trophy0..7" (the trophy
hall's pieces), "surface" (a portal's swirl), "spout" (the fountain's
water). Objects named "sway..." are banners the game moves in the wind;
"rank<n>..." show only from that hunter rank up (0 = E ... 5 = S);
"lock..." shows only to a hunter who is not a Caller.
"""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

import lib
from lib import material

PI = math.pi
M = {}
_seed = [0]

# The dusk palette: warm plaster and timber, terracotta and slate roofs, pale stone.
PLASTER = 0xd8c49e
PLASTER_WARM = 0xcfa676
OCHRE = 0xc8945a
ROSE = 0xc98f7a
TIMBER = 0x4a3020
TIMBER_LIGHT = 0x6e4a2e
STONE = 0xb5aa94
STONE_GREY = 0x8f8b84
STONE_DARK = 0x4a4850
TERRACOTTA = 0xa4503a
SLATE = 0x4d5868
MOSS_ROOF = 0x5d6448
IRON = 0x2a2b30
GILT = 0xd0a444
CLOTH_RED = 0xa8322c
CLOTH_BLUE = 0x2c5aa0
CLOTH_GOLD = 0xdca63c
CLOTH_GREEN = 0x3c7a4a
CLOTH_PURPLE = 0x5a3a8a
CREAM = 0xe8dcc0
# Weathered canvas, darker than cream, for awnings.
LINEN = 0xb8a88c


def _rnd():
    _seed[0] += 1
    return random.Random(_seed[0] * 7919 + 13)


def _obj(name):
    o = bpy.context.active_object
    o.name = name
    return o


def _apply(o):
    lib.select_only(o)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


def paint(o, hexc, var=0.06, ao=0.3, top=None, fn=None):
    """
    Colour a part: its base colour, each face a little different (cut stone,
    tiles, boards), darker toward the ground and underneath, as light
    gathers there less. `top` colours faces that look up (moss, snow of
    dust); `fn(point, normal, face, colour)` changes the colour any other way.
    """
    rnd = _rnd()
    base = lib.srgb(hexc)
    tops = lib.srgb(top) if top is not None else None
    jit = {}

    def at(p, n, f):
        if f not in jit:
            jit[f] = 1 + rnd.uniform(-var, var)
        c = tops if (tops and n.z > 0.7) else base
        if fn:
            c = fn(p, n, f, c)
        k = jit[f] * (1 - ao * max(0.0, 1 - p.z / 3.0))
        if n.z < -0.6:
            k *= 0.55
        return tuple(x * k for x in c)

    for poly in o.data.polygons:
        poly.use_smooth = False
    lib.paint(o, at)
    return o


def _set(o, mat):
    o.data.materials.clear()
    o.data.materials.append(M[mat])
    return o


class Kit:
    """The parts of one piece as it is built, and what is joined, kept apart or marked."""

    def __init__(self):
        self.parts = []
        self.live = []
        self.marks = []
        self.frame = Matrix.Identity(4)

    def _take(self, o, hexc, mat, var, ao, top, fn, live):
        # The basis, not matrix_world: a scale just set is not in matrix_world until the scene updates.
        o.matrix_basis = self.frame @ o.matrix_basis
        _apply(o)
        _set(o, mat)
        paint(o, hexc, var, ao, top, fn)
        (self.live if live else self.parts).append(o)
        if live:
            o.name = live
        return o

    def box(self, sx, sy, sz, loc, hexc, mat="paint", rot=(0, 0, 0), var=0.06, ao=0.3, top=None, fn=None, live=None):
        bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
        o = _obj("box")
        o.scale = (sx, sy, sz)
        return self._take(o, hexc, mat, var, ao, top, fn, live)

    def cyl(self, r1, r2, h, loc, hexc, verts=12, mat="paint", rot=(0, 0, 0), var=0.06, ao=0.3, top=None, fn=None, live=None):
        """A round (or many-sided) post or drum standing on `loc`, or turned by `rot` about its foot."""
        bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=h, vertices=verts, location=(0, 0, h / 2))
        o = _obj("cyl")
        o.matrix_basis = Matrix.Translation(loc) @ _euler(rot) @ o.matrix_basis
        return self._take(o, hexc, mat, var, ao, top, fn, live)

    def rod(self, r, a, b, hexc, verts=6, mat="metal", live=None):
        a, b = Vector(a), Vector(b)
        d = b - a
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
        o = _obj("rod")
        o.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
        return self._take(o, hexc, mat, 0.04, 0.0, None, None, live)

    def ball(self, r, loc, hexc, scale=(1, 1, 1), sub=1, mat="paint", var=0.08, ao=0.2, jitter=0.0, live=None):
        bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=sub, location=loc)
        o = _obj("ball")
        o.scale = scale
        if jitter:
            rnd = _rnd()
            for v in o.data.vertices:
                v.co *= 1 + rnd.uniform(-jitter, jitter)
        return self._take(o, hexc, mat, var, ao, None, None, live)

    def mesh(self, verts, faces, hexc, want=None, mat="paint", var=0.08, ao=0.2, fn=None, live=None):
        """
        A mesh from points and faces. `want` gives, per face, a direction its
        front should face; a face wound the other way is turned round, so open
        sheets (roofs, cloth) are seen from the side they are meant to be.
        """
        me = bpy.data.meshes.new("m")
        bm = bmesh.new()
        vs = [bm.verts.new(v) for v in verts]
        for i, f in enumerate(faces):
            face = bm.faces.new([vs[k] for k in f])
            face.normal_update()
            if want is not None and face.normal.dot(Vector(want[i])) < 0:
                face.normal_flip()
        bm.to_mesh(me)
        bm.free()
        o = lib.link(bpy.data.objects.new("m", me))
        return self._take(o, hexc, mat, var, ao, None, fn, live)

    def mark(self, name, loc):
        self.marks.append((name, self.frame @ Vector(loc)))

    def at(self, loc=(0, 0, 0), turn=0.0):
        """Build what follows moved to `loc` and turned `turn` about the vertical; returns the old frame."""
        old = self.frame
        self.frame = old @ Matrix.Translation(loc) @ Matrix.Rotation(turn, 4, "Z")
        return old

    def done(self, name, smooth=0.5):
        parts = self.parts
        lib.select_only(*parts)
        bpy.ops.object.join()
        o = bpy.context.active_object
        o.name = name + "_mesh"
        me = o.data
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        col = me.color_attributes.get("Col")
        if col:
            # Joining leaves no colour set marked active, and the exporter writes only the active one.
            me.color_attributes.active_color = col
            me.color_attributes.render_color_index = me.color_attributes.find("Col")
        root = bpy.data.objects.new(name, None)
        lib.link(root)
        o.parent = root
        for lv in self.live:
            lm = lv.data
            while lm.uv_layers:
                lm.uv_layers.remove(lm.uv_layers[0])
            c = lm.color_attributes.get("Col")
            if c:
                lm.color_attributes.active_color = c
            lv.parent = root
        for mname, loc in self.marks:
            e = bpy.data.objects.new(mname, None)
            lib.link(e)
            e.location = loc
            e.parent = root
        return root


def _euler(rot):
    from mathutils import Euler
    return Euler(rot).to_matrix().to_4x4()


# ---------------------------------------------------------------- pieces


def roof(k, w, d, rise, z0, hexc, along="x", c=(0, 0), over=0.7, rows=7, segs=9, ends=None, single=False, var=0.13):
    """
    A pitched roof of tile courses over a w × d plan (w along the ridge when
    along is "x"), from eaves at z0 up `rise` to the ridge. Each course sits
    proud of the one above its foot, so the roof has the stepped edge of
    real tiles from above; every tile run is its own shade. `ends` paints
    the gable triangles in that colour (None leaves them open, for hips
    hidden by other walls). `single` makes a lean-to sloping toward -Y only.
    """
    half = d / 2 + over
    span = half * (2 if single else 1)
    L = math.hypot(span, rise)
    ang = math.atan2(rise, span)
    x0, x1 = -w / 2 - over, w / 2 + over
    verts, faces, want = [], [], []

    def put(a, b, z):
        # Plan coordinates (a along the ridge, b across it) to the piece's own.
        return (c[0] + a, c[1] + b, z) if along == "x" else (c[0] + b, c[1] + a, z)

    def dirn(a, b, z):
        return (a, b, z) if along == "x" else (b, a, z)

    sides = (-1,) if single else (-1, 1)
    lip = 0.16
    for side in sides:
        top_b = -side * (half - span) if single else 0.0
        for r in range(rows):
            s0 = r / rows * L
            s1 = min(L, (r + 1) / rows * L + 0.28)

            def pt(x, s, dz):
                return put(x, side * half - side * s * math.cos(ang) if not single else side * half - side * s * math.cos(ang), z0 + s * math.sin(ang) + dz)

            stagger = 0.5 if r % 2 else 0.0
            cuts = [x0] + [x0 + (i + stagger) * (x1 - x0) / segs for i in range(1, segs)] + [x1]
            cuts = sorted(set(min(x1, max(x0, cx)) for cx in cuts))
            for a, b in zip(cuts, cuts[1:]):
                i = len(verts)
                verts += [pt(a, s0, lip), pt(b, s0, lip), pt(b, s1, 0.02), pt(a, s1, 0.02)]
                faces.append((i, i + 1, i + 2, i + 3))
                want.append(dirn(0, side * math.sin(ang), math.cos(ang)))
                # The course's lip: its foot, seen from below the slope.
                i = len(verts)
                verts += [pt(a, s0, lip), pt(b, s0, lip), pt(b, s0, -0.02), pt(a, s0, -0.02)]
                faces.append((i, i + 1, i + 2, i + 3))
                want.append(dirn(0, side, 0))
        _ = top_b
    o = k.mesh(verts, faces, hexc, want, var=var, ao=0.0)
    # The ridge: a capping of rounded tiles.
    if not single:
        k.box(w + over * 2 + 0.2, 0.7, 0.45, put(0, 0, z0 + rise + 0.12), _shade(hexc, 0.8), rot=(0, 0, 0 if along == "x" else PI / 2), var=0.05, ao=0)
    if ends is not None:
        for e in (-1, 1):
            a = e * w / 2
            if single:
                tri = [put(a, -d / 2, z0), put(a, d / 2, z0), put(a, d / 2, z0 + rise * (d / span))]
            else:
                tri = [put(a, -d / 2, z0), put(a, d / 2, z0), put(a, 0, z0 + rise * (d / 2) / half)]
            k.mesh(tri, [(0, 1, 2)], ends, [dirn(e, 0, 0)], var=0.03, ao=0)
    return o


def _shade(hexc, f):
    r, g, b = (hexc >> 16) & 255, (hexc >> 8) & 255, hexc & 255
    return (min(255, int(r * f)) << 16) | (min(255, int(g * f)) << 8) | min(255, int(b * f))


def window(k, u, z, w, h, side_loc, turn, lit=True, shutters=None, box=None):
    """A window on a wall: a frame, lit or dark panes with a cross bar, a sill, and shutters if coloured."""
    old = k.at(side_loc, turn)
    k.box(w + 0.35, 0.3, h + 0.35, (u, -0.05, z), TIMBER, var=0.04, ao=0)
    k.box(w, 0.3, h, (u, -0.12, z), 0xffd59a if lit else 0x202630, mat="window" if lit else "paint", var=0.0 if lit else 0.05, ao=0)
    k.box(0.12, 0.32, h, (u, -0.2, z), TIMBER, ao=0)
    k.box(w, 0.32, 0.12, (u, -0.2, z + h * 0.15), TIMBER, ao=0)
    k.box(w + 0.6, 0.5, 0.18, (u, -0.25, z - h / 2 - 0.12), STONE, ao=0)
    if shutters is not None:
        for e in (-1, 1):
            k.box(w / 2 + 0.05, 0.14, h + 0.1, (u + e * (w * 0.75 + 0.25), -0.18, z), shutters, var=0.05, ao=0)
    if box is not None:
        # A flower box under the sill, flowers in it.
        k.box(w + 0.5, 0.6, 0.45, (u, -0.55, z - h / 2 - 0.45), TIMBER_LIGHT, ao=0)
        rnd = _rnd()
        for i in range(5):
            k.ball(0.28, (u - w / 2 + 0.1 + i * (w / 4), -0.6 + rnd.uniform(-0.1, 0.1), z - h / 2 - 0.1), box if i % 2 else 0x4a7a38, sub=1, ao=0)
    k.frame = old


def face_of(D, W, side):
    """Where a wall face is and how far to turn a feature built facing -Y onto it."""
    if side == "front":
        return (0, -D / 2, 0), 0.0
    if side == "back":
        return (0, D / 2, 0), PI
    if side == "right":
        return (W / 2, 0, 0), PI / 2
    return (-W / 2, 0, 0), -PI / 2


def timber_frame(k, x0, x1, z0, z1, y, posts=4, braces=True):
    """Dark beams on a plaster wall: a sole plate, a head beam, posts and a brace in each bay."""
    k.box(x1 - x0 + 0.2, 0.3, 0.35, ((x0 + x1) / 2, y - 0.1, z0 + 0.17), TIMBER, ao=0)
    k.box(x1 - x0 + 0.2, 0.3, 0.35, ((x0 + x1) / 2, y - 0.1, z1 - 0.17), TIMBER, ao=0)
    step = (x1 - x0) / posts
    for i in range(posts + 1):
        k.box(0.32, 0.3, z1 - z0, (x0 + i * step, y - 0.1, (z0 + z1) / 2), TIMBER, ao=0)
    if braces:
        for i in range(posts):
            a = x0 + i * step
            ln = math.hypot(step, z1 - z0) * 0.55
            ang = math.atan2(z1 - z0, step) * (1 if i % 2 else -1)
            k.box(ln, 0.24, 0.24, (a + step / 2, y - 0.08, (z0 + z1) / 2), TIMBER, rot=(0, ang, 0), ao=0)


def door(k, u, w, h, side_loc, turn, colour=TIMBER_LIGHT, arch=STONE, lamp=True):
    old = k.at(side_loc, turn)
    k.box(w + 0.8, 0.4, h + 0.5, (u, -0.05, h / 2 + 0.25), arch, var=0.05, ao=0.2)
    k.box(w, 0.4, h, (u, -0.15, h / 2), colour, var=0.03)
    for i in range(4):
        k.box(0.06, 0.42, h - 0.2, (u - w / 2 + (i + 0.5) * w / 4, -0.17, h / 2), _shade(colour, 0.7), ao=0)
    k.box(0.22, 0.2, 0.22, (u + w * 0.3, -0.42, h * 0.48), GILT, mat="metal", ao=0)
    k.box(w + 1.0, 0.6, 0.3, (u, -0.3, 0.15), STONE_GREY, ao=0)
    if lamp:
        k.rod(0.07, (u + w / 2 + 0.7, -0.1, h * 0.8), (u + w / 2 + 0.7, -0.9, h * 0.8), IRON)
        k.box(0.55, 0.55, 0.75, (u + w / 2 + 0.7, -0.95, h * 0.8 - 0.45), 0xffd59a, mat="window", var=0, ao=0)
        k.box(0.7, 0.7, 0.12, (u + w / 2 + 0.7, -0.95, h * 0.8), IRON, mat="metal", ao=0)
        k.mark("flame", (u + w / 2 + 0.7, -0.95, h * 0.8 - 0.45))
    k.frame = old


def banner(k, x, y, z, w, h, cloth, mark=GILT, name="sway", turn=0.0):
    """A hanging banner: a cloth with a swallowtail, a gilt band and a mark, kept apart so the game can sway it."""
    nx, nz = 4, 6
    verts, faces, want = [], [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / nz
            notch = 0.35 * h / 3 * (1 - abs(u - 0.5) * 2) if j == nz else 0
            verts.append((-w / 2 + u * w, 0.05 * math.sin(u * PI * 2) * v, -v * h + notch))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
            want.append((0, -1, 0))

    def stripe(p, n, f, c):
        # A gilt border near the head and the foot, the mark in the middle.
        row = f // nx
        col = f % nx
        if row == 0 or (row == 3 and col in (1, 2)):
            return lib.srgb(mark)
        return c

    old = k.at((x, y, z), turn)
    k.mesh(verts, faces, cloth, want, var=0.04, ao=0, fn=stripe, live=name)
    k.frame = old


def column(k, x, y, z0, h, r, hexc=STONE, fluted=True):
    k.box(r * 2.6, r * 2.6, 0.45, (x, y, z0 + 0.22), hexc, var=0.04)
    k.cyl(r * 1.1, r * 1.1, 0.3, (x, y, z0 + 0.45), hexc, verts=12)
    k.cyl(r, r * 0.88, h - 1.4, (x, y, z0 + 0.75), hexc, verts=12 if fluted else 8, var=0.05, ao=0)
    k.cyl(r * 0.9, r * 1.3, 0.45, (x, y, z0 + h - 0.65), hexc, verts=12, ao=0)
    k.box(r * 2.8, r * 2.8, 0.3, (x, y, z0 + h - 0.15), hexc, var=0.03, ao=0)


def crate(k, x, y, z=0.0, s=1.4, turn=0.0, hexc=TIMBER_LIGHT):
    k.box(s, s, s, (x, y, z + s / 2), hexc, rot=(0, 0, turn), var=0.08, ao=0.15)
    k.box(s * 1.02, s * 0.2, s * 1.02, (x, y, z + s / 2), _shade(hexc, 0.75), rot=(0, 0, turn), ao=0)


def barrel(k, x, y, z=0.0, r=0.7, h=1.7, hexc=0x6a4a30, top=None):
    k.cyl(r, r * 0.92, h, (x, y, z), hexc, verts=10, var=0.05, ao=0.2, top=top)
    for zz in (0.25, h - 0.3):
        k.cyl(r * 1.03, r * 1.03, 0.12, (x, y, z + zz), IRON, verts=10, mat="metal", ao=0)


def stones_ring(k, r, z, h, n, hexc, gap=0.06):
    """A ring of cut kerb stones, each its own shade."""
    for i in range(n):
        a = (i + 0.5) / n * math.tau
        ln = 2 * r * math.sin(PI / n) - gap
        k.box(ln, 0.9, h, (math.cos(a) * r, math.sin(a) * r, z + h / 2), hexc, rot=(0, 0, a + PI / 2), var=0.1, ao=0.1)


# ---------------------------------------------------------------- buildings


def association():
    """The Hunter Association: a grand hall behind a colonnade, a pediment with the rank seal, wings, a bell tower with the Ledger's light."""
    k = Kit()
    W, D = 56, 26
    # Plinth and the great steps.
    k.box(W, D - 3, 1.2, (0, 1.5, 0.6), STONE, var=0.05)
    for i, (dy, h) in enumerate(((-12.4, 0.4), (-11.6, 0.8), (-10.8, 1.2))):
        k.box(30 - i * 0.6, 1.0, h, (0, dy, h / 2), STONE if i % 2 else _shade(STONE, 0.94), var=0.04)
    # Side wings, lower, warm plaster, slate roofs.
    for e in (-1, 1):
        cx = e * 24
        k.box(8, 16, 8.5, (cx, 4, 1.2 + 4.25), PLASTER_WARM, var=0.03)
        k.box(8.2, 16.2, 0.5, (cx, 4, 1.2 + 8.5), STONE, ao=0)
        roof(k, 16, 8, 3.5, 9.7, SLATE, along="y", c=(cx, 4), over=0.5, rows=5, segs=8, ends=PLASTER_WARM)
        for u in (-2, 2):
            # One lit window per wing: a quiet evening, not a lit-up hall.
            window(k, cx + u, 5.0, 1.6, 2.6, (0, -4.02, 0), 0, lit=u * e < 0, shutters=CLOTH_BLUE)
    # The hall.
    k.box(40, 18, 12.8, (0, 3, 1.2 + 6.4), PLASTER, var=0.03)
    k.box(40.6, 18.6, 0.8, (0, 3, 14.2), STONE, ao=0)
    for x in (-19.8, 19.8):
        k.box(1.2, 18.4, 12.8, (x, 3, 7.6), STONE, var=0.04)
    roof(k, 40, 18, 6.5, 14.6, SLATE, along="x", c=(0, 3), over=0.6, rows=8, segs=12, ends=PLASTER)
    # The colonnade.
    for i in range(8):
        column(k, -17.5 + i * 5, -9, 1.2, 11, 0.75)
    k.box(40, 4.6, 1.8, (0, -8.4, 13.1), STONE, var=0.03, ao=0)
    k.box(40.6, 5.0, 0.4, (0, -8.4, 14.2), _shade(STONE, 0.9), ao=0)
    # Pediment over the colonnade, the seal at its heart.
    # A flat roof over the colonnade with a balustrade, so the seal stands clear against the sky.
    for i in range(27):
        k.cyl(0.22, 0.16, 1.2, (-19.5 + i * 1.5, -10.4, 14.4), CREAM, verts=6, ao=0)
    k.box(40.6, 0.6, 0.3, (0, -10.4, 15.7), STONE, ao=0)
    tri = [(-20, -10.75, 14.4), (20, -10.75, 14.4), (0, -10.75, 19.0)]
    k.mesh(tri, [(0, 1, 2)], STONE, [(0, -1, 0)], var=0.0)
    k.cyl(2.2, 2.2, 0.3, (0, -10.75, 16.4), GILT, verts=24, mat="metal", rot=(PI / 2, 0, 0), ao=0)
    k.mark("sign", (0, -11.1, 16.4))
    k.mark("plaque", (0, -10.72, 13.1))
    # The great doors and the windows between the columns.
    door(k, 0, 4.2, 7.0, (0, -6.0, 1.2), 0, colour=0x3a2418, lamp=False)
    for u in (-5, 5):
        window(k, u, 7.0, 1.8, 4.2, (0, -6.0, 0), 0, lit=True)
    for u in (-15, -10, 10, 15):
        window(k, u, 7.0, 1.8, 4.2, (0, -6.0, 0), 0, lit=False)
    # Bell tower with the Ledger's light.
    k.box(8, 8, 10, (0, 6, 19), PLASTER, var=0.03)
    k.box(8.6, 8.6, 0.6, (0, 6, 24.3), STONE, ao=0)
    for e in (-1, 1):
        k.box(0.9, 8.2, 10, (e * 3.8, 6, 19), STONE, ao=0)
    k.cyl(1.7, 1.7, 0.3, (0, 1.9, 20.5), 0x9fe8ff, verts=16, mat="accent", rot=(PI / 2, 0, 0), ao=0)
    k.cyl(2.1, 2.1, 0.2, (0, 1.95, 20.5), GILT, verts=16, mat="metal", rot=(PI / 2, 0, 0), ao=0)
    k.cyl(6.2, 0.2, 6.5, (0, 6, 24.6), SLATE, verts=4, rot=(0, 0, PI / 4), var=0.08)
    k.cyl(0.35, 0.05, 2.4, (0, 6, 31), GILT, verts=6, mat="metal")
    # Braziers at the foot of the steps.
    for e in (-1, 1):
        x = e * 16
        k.cyl(0.9, 0.7, 1.6, (x, -12, 0), STONE_GREY, verts=8)
        k.cyl(1.2, 0.8, 0.8, (x, -12, 1.6), IRON, verts=10, mat="metal")
        k.cyl(0.9, 0.9, 0.12, (x, -12, 2.3), 0xff7a2a, verts=10, mat="forge", ao=0)
        k.mark("flame", (x, -12, 2.4))
    # Two banners between the columns; the pennant poles below join them from Rank C.
    for i, x in enumerate((-12.5, 12.5)):
        banner(k, x, -9.6, 12.0, 2.2, 6.0, CLOTH_BLUE, name=f"rank0_sway{i}")
    for e in (-1, 1):
        # Tall pennant poles at the corners of the steps, raised from Rank C.
        k.rod(0.12, (e * 26.5, -11.5, 0), (e * 26.5, -11.5, 14), IRON, live=f"rank2_pole{e + 1}")
        banner(k, e * 26.5 + e * 1.3, -11.5, 13.5, 2.4, 7.0, CLOTH_GOLD, CLOTH_BLUE, name=f"rank2_sway_pole{e + 1}")
    return k.done("bld_association")


def smithy():
    """The smithy: a stone-and-timber house, an open forge shed in front, a glowing hearth, anvil, quench barrel and a tall chimney."""
    k = Kit()
    W, D = 26, 30
    # The house at the back.
    k.box(24, 15, 4.5, (0, 6.5, 2.25), STONE_GREY, var=0.08)
    k.box(24.6, 15.6, 6, (0, 6.5, 7.5), OCHRE, var=0.03)
    timber_frame(k, -12.3, 12.3, 4.5, 10.5, -1.32, posts=6)
    roof(k, 24, 15, 5.5, 10.5, TERRACOTTA, along="x", c=(0, 6.5), over=0.7, rows=7, segs=10, ends=OCHRE)
    for u in (-7, 7):
        window(k, u, 7.6, 1.6, 2.2, (0, -1.32, 0), 0, lit=True, shutters=0x6a3a2a, box=CLOTH_RED)
    door(k, 0, 2.6, 4.2, (0, -1.0, 0), 0)
    # The forge shed.
    # A narrow lean-to against the house; the hearth and anvil stand in the open yard before it.
    for x in (-11.5, -3.0, 4.5, 11.5):
        k.box(0.6, 0.6, 7.6, (x, -5.2, 3.8), TIMBER)
    roof(k, 24, 3.6, 1.4, 7.6, TERRACOTTA, along="x", c=(0, -3.2), over=0.7, rows=3, segs=10, single=True)
    k.box(24, 0.5, 0.6, (0, -5.2, 7.6), TIMBER, ao=0)
    k.box(0.5, 0.5, 7.0, (12.4, -13.8, 3.5), TIMBER)
    for (a, b) in (((-12.6, -14.6), (11.6, -14.6)),):
        for i in range(9):
            x = a[0] + i * 3.0
            k.box(0.35, 0.35, 1.6, (x, -14.6, 0.8), TIMBER)
        k.box(24.2, 0.25, 0.3, (-0.5, -14.6, 1.3), TIMBER_LIGHT, ao=0)
    k.box(22, 12, 0.15, (0, -7.5, 0.07), 0x3a3330, var=0.15, ao=0)
    # The hearth and chimney.
    k.box(6, 4.5, 2.6, (-7, -5, 1.3), STONE_GREY, var=0.1)
    k.box(5, 3.5, 0.2, (-7, -5.2, 2.65), 0xff8a3a, mat="forge", var=0.2, ao=0)
    k.box(2.8, 2.8, 17, (-7, -3.2, 8.5 + 4), STONE_GREY, var=0.08)
    k.box(3.3, 3.3, 0.6, (-7, -3.2, 21.2), STONE, ao=0)
    k.mark("flame", (-7, -5.2, 2.8))
    k.mark("smoke", (-7, -3.2, 21.8))
    # Bellows.
    k.box(1.8, 2.6, 0.7, (-3.4, -3.6, 1.2), 0x5a3a22, rot=(0, 0.3, 0))
    # Anvil on a stump, a quench trough, a grindstone.
    k.cyl(0.9, 1.0, 1.4, (0, -9.5, 0), TIMBER_LIGHT, verts=10)
    k.box(2.4, 0.9, 0.7, (0, -9.5, 1.75), IRON, mat="metal", var=0.02)
    k.box(1.2, 0.6, 0.5, (0, -9.5, 1.25), IRON, mat="metal")
    k.cyl(0.45, 0.02, 1.1, (1.6, -9.5, 1.85), IRON, verts=6, mat="metal", rot=(0, PI / 2, 0))
    k.box(4, 1.6, 1.2, (-6.5, -11.3, 0.6), TIMBER_LIGHT)
    k.box(3.6, 1.2, 0.1, (-6.5, -11.3, 1.15), 0x3a5a6a, mat="water", var=0, ao=0)
    k.cyl(1.2, 1.2, 0.4, (6, -11, 1.6), STONE_GREY, verts=16, rot=(PI / 2, 0, 0))
    k.box(0.3, 1.4, 1.6, (6, -11, 0.8), TIMBER)
    # A rack of finished blades on the shed's right.
    k.box(0.4, 7, 0.3, (10.6, -7, 4.2), TIMBER)
    k.box(0.4, 7, 0.3, (10.6, -7, 1.2), TIMBER)
    for i in range(6):
        y = -9.8 + i * 1.1
        k.box(0.12, 0.35, 3.6, (10.3, y, 2.6), 0xb8bcc4, mat="metal", var=0.04, ao=0)
        k.box(0.3, 0.9, 0.15, (10.3, y, 4.0), GILT if i % 2 else IRON, mat="metal", ao=0)
    # Coal heap and iron stock.
    k.ball(1.4, (-10, -10.5, 0.2), 0x1e1c1c, scale=(1.2, 1, 0.55), sub=1, jitter=0.15)
    for i in range(4):
        k.box(4.2, 0.25, 0.25, (3, -13.2 + i * 0.3, 0.2 + i * 0.12), IRON, mat="metal")
    # The sign: crossed hammers on a board hung from a bracket.
    k.rod(0.08, (12.4, -13.8, 6.2), (12.4, -16.2, 6.2), IRON)
    k.box(0.25, 2.4, 1.6, (12.4, -15.2, 5.2), TIMBER_LIGHT, live="sway_sign")
    return k.done("bld_smithy")


def apothecary():
    """The apothecary: a tall jettied house, a lit bay of bottles, herbs drying under a green awning."""
    k = Kit()
    k.box(20, 17, 6, (0, 3.5, 3), 0x8d9a86, var=0.03)
    k.box(20.2, 17.2, 0.5, (0, 3.5, 6.2), TIMBER, ao=0)
    k.box(21.6, 18.6, 6, (0, 3.2, 9.4), CREAM, var=0.03)
    timber_frame(k, -10.8, 10.8, 6.4, 12.4, -6.1, posts=5)
    k.box(22.4, 19.4, 4.5, (0, 3.0, 14.65), PLASTER_WARM, var=0.03)
    timber_frame(k, -11.2, 11.2, 12.4, 16.9, -6.65, posts=4, braces=False)
    roof(k, 22.4, 19.4, 9, 16.9, MOSS_ROOF, along="x", c=(0, 3.0), over=0.8, rows=8, segs=10, ends=PLASTER_WARM)
    # A dormer with a lit window.
    k.box(4, 3, 3, (0, -4, 20.0), CREAM)
    roof(k, 3.4, 4, 1.6, 21.5, MOSS_ROOF, along="y", c=(0, -4), over=0.3, rows=3, segs=2, ends=CREAM)
    window(k, 0, 20.2, 1.4, 1.6, (0, -5.52, 0), 0, lit=True)
    # Upper windows with flower boxes.
    for u in (-6, 0, 6):
        window(k, u, 9.5, 1.6, 2.4, (0, -6.12, 0), 0, lit=u != 0, shutters=CLOTH_GREEN, box=0xd8508a if u else 0xe8c040)
    for u in (-6, 6):
        window(k, u, 14.6, 1.4, 2.0, (0, -6.72, 0), 0, lit=u > 0, shutters=CLOTH_GREEN)
    # The bay: a deep window full of bottles on shelves.
    k.box(9, 2.4, 0.5, (-4.5, -6.2, 0.9), STONE)
    k.box(9, 2.4, 0.4, (-4.5, -6.2, 5.1), TIMBER)
    k.box(8.2, 0.2, 3.8, (-4.5, -7.2, 3.0), 0xffe2b0, mat="window", var=0, ao=0)
    for x in (-8.8, -4.5, -0.2):
        k.box(0.35, 2.4, 4.2, (x, -6.2, 3.0), TIMBER, ao=0)
    rnd = _rnd()
    colours = (0xd04040, 0x40c070, 0x4080e0, 0xe0a030, 0xa050d0, 0x50d0d0)
    for row, z in enumerate((1.25, 2.9)):
        k.box(8.2, 1.2, 0.12, (-4.5, -6.6, z), TIMBER_LIGHT, ao=0)
        for i in range(9):
            x = -8.3 + i * 0.95 + rnd.uniform(-0.1, 0.1)
            c = colours[(i + row * 2) % len(colours)]
            hb = rnd.uniform(0.6, 1.1)
            k.cyl(0.28, 0.22, hb, (x, -7.35, z + 0.06), c, verts=6, mat="glass", var=0.05, ao=0)
            k.cyl(0.09, 0.09, 0.3, (x, -7.35, z + 0.06 + hb), 0x6a4a2a, verts=5, ao=0)
    door(k, 5, 2.4, 4.4, (0, -5.0, 0), 0, colour=0x2f5a40)
    # The awning, and herbs hung to dry beneath it.
    stripes = lambda p, n, f, c: lib.srgb(0x4a6a50 if int((p.x + 20) / 1.2) % 2 else LINEN)
    aw = [(-9.6, -6.0, 6.0), (9.6, -6.0, 6.0), (9.6, -9.6, 4.6), (-9.6, -9.6, 4.6)]
    cuts = 16
    verts, faces, want = [], [], []
    for i in range(cuts):
        a = -9.6 + i * 19.2 / cuts
        b = a + 19.2 / cuts
        j = len(verts)
        verts += [(a, -6.0, 6.0), (b, -6.0, 6.0), (b, -9.6, 4.6), (a, -9.6, 4.6)]
        faces.append((j, j + 1, j + 2, j + 3))
        want.append((0, -0.4, 1))
        j = len(verts)
        verts += [(a, -9.6, 4.6), (b, -9.6, 4.6), (b, -9.62, 4.0), (a, -9.62, 4.0)]
        faces.append((j, j + 1, j + 2, j + 3))
        want.append((0, -1, 0))
    _ = aw
    k.mesh(verts, faces, CREAM, want, var=0.03, ao=0, fn=stripes)
    for x in (-9.4, 9.4):
        k.rod(0.08, (x, -6.0, 6.0), (x, -9.6, 4.6), IRON)
    for i in range(9):
        x = -8.4 + i * 2.1
        k.rod(0.03, (x, -8.6, 5.0), (x, -8.6, 4.0), 0xcab890)
        c = (0x5a8a3a, 0x7a6a3a, 0x4a7a5a, 0x8a5a3a)[i % 4]
        k.cyl(0.45, 0.1, 1.4, (x, -8.6, 2.7), c, verts=6, var=0.12, ao=0)
    # Pots and crates of herbs at the door.
    for x, c in ((9.2, 0xc06a3a), (10.6, 0xa85a30), (-10.3, 0xc06a3a)):
        k.cyl(0.6, 0.8, 1.0, (x, -10.5, 0), c, verts=8)
        k.ball(0.85, (x, -10.5, 1.4), 0x4f8a3a, sub=1, jitter=0.2)
    crate(k, 7.2, -11.6, s=1.2, turn=0.3)
    k.ball(0.5, (7.2, -11.6, 1.35), 0x7aa040, scale=(1.2, 1.2, 0.5), sub=1, jitter=0.2)
    k.rod(0.08, (-10.7, -7.0, 7.2), (-10.7, -9.4, 7.2), IRON)
    k.box(0.25, 2.0, 1.6, (-10.7, -8.6, 6.2), 0x2f5a40, live="sway_sign")
    k.box(5.0, 0.2, 0.9, (5, -6.3, 5.4), 0x2f5a40, ao=0)
    k.mark("smoke", (7, 8, 26.5))
    k.box(1.6, 1.6, 8, (7, 8, 22.5), STONE_GREY)
    return k.done("bld_apothecary")


def shrine():
    """The Shrine of the Ledger: pale stone tiers, an octagonal sanctum under a copper dome, the Ledger stone blazing blue before it."""
    k = Kit()
    for i, (w, d, h) in enumerate(((26, 29, 0.6), (23, 27, 1.2), (20, 25, 1.8))):
        k.box(w, d, 0.6, (0, 0.5 + i * 0.5, h - 0.3), _shade(STONE, 1.05 - i * 0.03), var=0.04)
    for i in range(3):
        k.box(8, 1.2, 0.6 * (i + 1), (0, -13.6 + i * 1.2, 0.3 * (i + 1)), CREAM, var=0.03)
    k.cyl(8.6, 8.6, 9.2, (0, 4, 1.8), CREAM, verts=8, rot=(0, 0, PI / 8), var=0.03)
    k.cyl(9.0, 9.0, 0.7, (0, 4, 11.0), STONE, verts=8, rot=(0, 0, PI / 8), ao=0)
    # The dome, in courses of green copper.
    rings = [(11.7 + 6 * math.sin(t * PI / 2), 8.4 * math.cos(t * PI / 2) + 0.1) for t in (0, 0.2, 0.4, 0.6, 0.8, 0.95)]
    for (z0, r0), (z1, r1) in zip(rings, rings[1:]):
        k.cyl(r0, r1, z1 - z0, (0, 4, z0), 0x5f9a88, verts=16, var=0.06, ao=0)
    k.cyl(1.2, 1.0, 2.2, (0, 4, 17.6), STONE, verts=8)
    k.cyl(0.8, 0.8, 1.2, (0, 4, 18.2), 0x9fe8ff, verts=8, mat="accent", ao=0)
    k.cyl(1.3, 0.1, 2.2, (0, 4, 19.6), 0x5f9a88, verts=8)
    # The sanctum's door, blue light within.
    k.box(4.2, 1.0, 6.4, (0, -4.3, 5.0), STONE, ao=0)
    k.box(3.0, 1.1, 5.2, (0, -4.4, 4.4), 0x9fe8ff, mat="accent", var=0, ao=0)
    for x in (-4.5, 4.5):
        window(k, x, 6.5, 1.0, 3.2, (0, -4.05, 0), 0, lit=True)
    # Four slender columns and a lintel before the door.
    for x in (-5.5, -2.2, 2.2, 5.5):
        column(k, x, -5.4, 1.8, 8.5, 0.5, hexc=CREAM)
    k.box(13, 2.2, 1.0, (0, -5.4, 10.8), CREAM, ao=0)
    k.box(3.0, 0.3, 0.9, (0, -6.55, 10.8), 0x9fe8ff, mat="accent", var=0, ao=0)
    # The Ledger stone: a dark monolith banded in light, on a round step.
    k.cyl(2.4, 2.4, 0.5, (0, -8.2, 1.8), CREAM, verts=16)
    k.cyl(1.6, 1.0, 9.5, (0, -8.2, 2.3), 0x2a2e3a, verts=4, rot=(0, 0, PI / 4), var=0.04, ao=0)
    k.cyl(1.0, 0.0, 1.3, (0, -8.2, 11.8), 0x2a2e3a, verts=4, rot=(0, 0, PI / 4), ao=0)
    for i, z in enumerate((4.0, 6.0, 8.0, 10.0)):
        r = 1.6 - (z - 2.3) / 9.5 * 0.6 + 0.04
        k.cyl(r, r, 0.18, (0, -8.2, z), 0x9fe8ff, verts=4, mat="accent", rot=(0, 0, PI / 4), var=0, ao=0)
    k.mark("ledger", (0, -8.2, 8))
    # Blue fire in two bowls at the stair's head.
    for x in (-5.5, 5.5):
        k.cyl(0.6, 0.5, 2.2, (x, -9.6, 1.8), CREAM, verts=8)
        k.cyl(1.0, 0.6, 0.6, (x, -9.6, 4.0), GILT, verts=10, mat="metal")
        k.mark("flame_blue", (x, -9.6, 4.5))
    # Blue banners on the sanctum's flanks.
    for i, x in enumerate((-8.2, 8.2)):
        banner(k, x, -2.6, 10.5, 1.8, 6.0, CLOTH_BLUE, name=f"sway{i}", turn=-0.4 if x < 0 else 0.4)
    return k.done("bld_shrine")


def echoyard():
    """The Echo Yard: a dark enclosure behind iron railings, violet rune stones, a crypt with a glowing door; chained shut to all but Callers."""
    k = Kit()
    # Kerb wall and railings round three sides and the front.
    for (cx, cy, w, d) in ((0, 14.4, 26, 1.2), (-12.4, 0, 1.2, 29), (12.4, 0, 1.2, 29), (-8.2, -14.4, 9.6, 1.2), (8.2, -14.4, 9.6, 1.2)):
        k.box(w, d, 1.2, (cx, cy, 0.6), STONE_DARK, var=0.1)
    def rails(a, b):
        a, b = Vector(a), Vector(b)
        n = int((b - a).length / 0.8)
        for i in range(n + 1):
            p = a.lerp(b, i / max(1, n))
            k.rod(0.07, (p.x, p.y, 1.2), (p.x, p.y, 4.4), IRON)
            k.cyl(0.14, 0.0, 0.5, (p.x, p.y, 4.4), IRON, verts=4, mat="metal", ao=0)
        k.rod(0.08, (a.x, a.y, 3.9), (b.x, b.y, 3.9), IRON)
        k.rod(0.08, (a.x, a.y, 1.6), (b.x, b.y, 1.6), IRON)
    rails((-12.4, 14.4), (12.4, 14.4))
    rails((-12.4, -14.4), (-12.4, 14.4))
    rails((12.4, -14.4), (12.4, 14.4))
    rails((-12.4, -14.4), (-3.6, -14.4))
    rails((3.6, -14.4), (12.4, -14.4))
    # Gate pillars topped by violet orbs, and the gate.
    for x in (-3.4, 3.4):
        k.box(1.6, 1.6, 6.5, (x, -14.4, 3.25), STONE_DARK, var=0.08)
        k.box(2.0, 2.0, 0.4, (x, -14.4, 6.7), STONE_GREY, ao=0)
        k.ball(0.6, (x, -14.4, 7.5), 0xc0a0ff, mat="violet", sub=2, var=0, ao=0)
    for e in (-1, 1):
        for i in range(5):
            x = e * (0.5 + i * 0.6)
            k.rod(0.07, (x, -14.4, 0.3), (x, -14.4, 5.2 - abs(i - 2) * 0.2), IRON)
        k.rod(0.09, (e * 0.2, -14.4, 1.0), (e * 2.7, -14.4, 1.0), IRON)
        k.rod(0.09, (e * 0.2, -14.4, 4.2), (e * 2.7, -14.4, 4.2), IRON)
    # The chain and lock, seen by those the yard does not answer to.
    k.rod(0.12, (-1.4, -14.6, 2.9), (1.4, -14.6, 2.3), 0x4a4a50, live="lock_chain0")
    k.rod(0.12, (-1.4, -14.6, 2.3), (1.4, -14.6, 2.9), 0x4a4a50, live="lock_chain1")
    k.box(0.8, 0.4, 0.9, (0, -14.75, 2.3), 0x6a6050, mat="metal", live="lock_pad")
    # Dark paving, the crypt, the rune stones.
    k.box(23.6, 27.6, 0.12, (0, 0, 0.06), 0x2a2830, var=0.2, ao=0)
    k.box(14, 11, 7, (0, 6.5, 3.5), STONE_DARK, var=0.05)
    k.box(14.8, 11.8, 0.6, (0, 6.5, 7.2), STONE_GREY, ao=0)
    k.cyl(10.6, 0.3, 5.0, (0, 6.5, 7.5), 0x2c2a34, verts=4, rot=(0, 0, PI / 4), var=0.08)
    k.box(14.2, 0.2, 0.35, (0, 0.95, 5.6), 0xb090ff, mat="violet", var=0, ao=0)
    k.box(3.4, 0.6, 5.0, (0, 0.85, 2.5), 0x14101c)
    k.box(2.6, 0.62, 4.2, (0, 0.82, 2.1), 0x9a7aff, mat="violet", var=0, ao=0)
    for x in (-2.4, 2.4):
        k.box(0.8, 0.9, 5.6, (x, 0.7, 2.8), STONE_GREY, ao=0)
    rnd = _rnd()
    for i, (x, y) in enumerate(((-8, -6), (-6.5, -10), (7.5, -8.5), (8.5, -3.5), (-8.5, -1), (5.5, -11.5))):
        h = rnd.uniform(2.2, 3.4)
        k.box(1.2, 0.7, h, (x, y, h / 2), STONE_DARK, rot=(rnd.uniform(-0.08, 0.08), rnd.uniform(-0.08, 0.08), rnd.uniform(-0.5, 0.5)), var=0.08, ao=0.4)
        k.box(0.5, 0.74, 0.5, (x, y, h * 0.62), 0xb090ff, mat="violet", rot=(0, 0, 0), var=0, ao=0)
    k.mark("echo", (0, -5, 0.2))
    return k.done("bld_echoyard")


def archive():
    """The notice board: two posts, a shingled hood, a board crowded with notices, a lamp."""
    k = Kit()
    for x in (-6.3, 6.3):
        k.box(0.6, 0.6, 9.6, (x, 0, 4.8), TIMBER)
        k.box(1.2, 1.2, 0.5, (x, 0, 0.25), STONE_GREY)
    k.box(12.6, 0.5, 6.2, (0, 0.1, 5.6), TIMBER_LIGHT, var=0.08)
    k.box(13, 0.6, 0.4, (0, 0.05, 8.8), TIMBER, ao=0)
    k.box(13, 0.6, 0.4, (0, 0.05, 2.4), TIMBER, ao=0)
    roof(k, 13.4, 2.6, 1.3, 9.6, TERRACOTTA, along="x", c=(0, 0.1), over=0.3, rows=3, segs=6, ends=TIMBER)
    rnd = _rnd()
    for i in range(16):
        x = -5.4 + (i % 6) * 2.05 + rnd.uniform(-0.3, 0.3)
        z = 7.4 - (i // 6) * 1.9 + rnd.uniform(-0.25, 0.25)
        c = (0xf0e6cc, 0xe8d8a8, 0xf4ecd8, 0xe0c890)[i % 4]
        w, h = rnd.uniform(1.2, 1.7), rnd.uniform(1.3, 1.8)
        k.box(w, 0.06, h, (x, -0.2 - i * 0.004, z), c, rot=(0, rnd.uniform(-0.12, 0.12), 0), var=0.03, ao=0)
        k.box(0.18, 0.1, 0.18, (x, -0.26 - i * 0.004, z + h / 2 - 0.2), CLOTH_RED if i % 3 else IRON, ao=0)
    k.rod(0.06, (6.3, -0.3, 8.0), (6.3, -1.4, 8.0), IRON)
    k.box(0.5, 0.5, 0.7, (6.3, -1.4, 7.4), 0xffd59a, mat="window", var=0, ao=0)
    k.mark("flame", (6.3, -1.4, 7.4))
    crate(k, -5.4, -1.0, s=1.1, turn=0.2)
    return k.done("bld_archive")


def lodge():
    """The Hunter's Lodge: a long log hall with a great stone chimney, a wing with the door to the plaza, and a yard of weapon racks."""
    k = Kit()
    # The hall on the south side.
    logs = lambda p, n, f, c: tuple(x * (0.86 + 0.14 * ((int(p.z / 0.55) % 2))) for x in c)
    k.box(34, 11, 6.5, (0, -5.5, 3.25), 0x6a4630, var=0.03, fn=logs)
    roof(k, 34, 11, 5, 6.5, 0x5a4232, along="x", c=(0, -5.5), over=0.9, rows=6, segs=12, ends=0x6a4630, var=0.16)
    for x in (-17, 17):
        k.box(0.8, 11.6, 6.6, (x, -5.5, 3.3), TIMBER, ao=0)
    k.box(3.4, 3.4, 15, (-9, -5.5, 7.5), STONE_GREY, var=0.12)
    k.box(3.8, 3.8, 0.5, (-9, -5.5, 15.2), STONE, ao=0)
    k.mark("smoke", (-9, -5.5, 15.6))
    # The wing toward the plaza, with its door facing north-east.
    k.box(10, 10.6, 5.5, (13, 5.3, 2.75), 0x6a4630, var=0.03, fn=logs)
    roof(k, 10.6, 10, 3.8, 5.5, 0x5a4232, along="y", c=(13, 5.3), over=0.8, rows=5, segs=5, ends=0x6a4630, var=0.16)
    door(k, -13, 2.4, 4.2, (0, 10.6, 0), PI, colour=0x5a3a22)
    for y in (2.5, 7.5):
        window(k, y, 3.4, 1.4, 1.8, (18.02, 0, 0), PI / 2, lit=True, shutters=0x5a3a22)
    for u in (-12, -3, 4):
        window(k, u, 3.6, 1.6, 2.0, (0, 0.02, 0), PI, lit=True, shutters=0x5a3a22)
    for u in (-12, 0, 12):
        window(k, u, 3.6, 1.6, 2.0, (0, -11.02, 0), 0, lit=u != 0, shutters=0x5a3a22)
    # The yard: packed earth, a rail fence, a fire pit, a target, the racks.
    k.box(26, 10.6, 0.1, (-5, 5.4, 0.05), 0x6a5238, var=0.2, ao=0)
    for (a, b) in (((-17.6, 10.6), (7.8, 10.6)), ((-17.6, 0.2), (-17.6, 10.6))):
        a, b = Vector(a), Vector(b)
        n = int((b - a).length / 3)
        for i in range(n + 1):
            p = a.lerp(b, i / n)
            k.box(0.4, 0.4, 2.6, (p.x, p.y, 1.3), TIMBER)
        for z in (1.0, 2.1):
            k.rod(0.12, (a.x, a.y, z), (b.x, b.y, z), TIMBER_LIGHT, mat="paint")
    for i in range(4):
        x = -14 + i * 5.4
        k.box(4.2, 0.4, 0.35, (x, 8.6, 4.3), TIMBER)
        k.box(4.2, 0.4, 0.35, (x, 8.6, 0.9), TIMBER)
        for e in (-1, 1):
            k.box(0.4, 0.8, 4.8, (x + e * 2.0, 8.6, 2.4), TIMBER)
        k.box(3.6, 0.6, 0.25, (x, 8.4, 0.2), STONE_GREY, ao=0)
        k.mark(f"rack{i}", (x, 8.1, 0.6))
    k.cyl(1.4, 1.4, 0.4, (-2, 3.2, 0), STONE_GREY, verts=10)
    k.cyl(1.0, 1.0, 0.1, (-2, 3.2, 0.4), 0xff7a2a, verts=10, mat="forge", ao=0)
    k.mark("flame", (-2, 3.2, 0.5))
    k.box(0.3, 0.3, 3.2, (-14.5, 2.6, 1.6), TIMBER)
    k.cyl(1.2, 1.2, 0.4, (-14.5, 2.3, 2.8), 0xe8d8b0, verts=16, rot=(PI / 2, 0, 0), fn=lambda p, n, f, c: lib.srgb(CLOTH_RED) if (f % 16) < 8 and n.y < -0.5 else c)
    for i in range(3):
        k.box(2.6, 0.5, 0.5, (5.0, 1.6 + i * 0.55, 0.25 + (i % 2) * 0.5), TIMBER_LIGHT, rot=(0, 0, 0.1 * i))
    return k.done("bld_lodge")


def trophies():
    """The Trophy Hall: a pillared hall on the south, a wing with the door, and an open court of pedestals for the bosses' trophies."""
    k = Kit()
    k.box(36, 10.8, 1.0, (0, -5.6, 0.5), STONE, var=0.04)
    k.box(34, 9.4, 7.0, (0, -6.0, 4.5), CREAM, var=0.03)
    roof(k, 34, 9.4, 3.4, 8.0, TERRACOTTA, along="x", c=(0, -6.0), over=0.8, rows=6, segs=12, ends=CREAM)
    for i in range(9):
        column(k, -16 + i * 4, -0.4, 1.0, 6.8, 0.45, hexc=CREAM)
    k.box(34, 1.6, 0.9, (0, -0.6, 8.2), STONE, ao=0)
    for u in (-12, -4, 4, 12):
        window(k, u, 4.6, 1.6, 2.6, (0, -10.72, 0), 0, lit=True)
    # The west wing with the door facing the plaza.
    k.box(10, 11, 7.5, (-13, 5.5, 3.75), CREAM, var=0.03)
    roof(k, 11, 10, 3.6, 7.5, TERRACOTTA, along="y", c=(-13, 5.5), over=0.8, rows=5, segs=5, ends=CREAM)
    door(k, 13, 2.6, 4.8, (0, 11.0, 0), PI, colour=0x4a2a1a)
    for y in (3, 8):
        window(k, -y, 4.0, 1.4, 2.4, (-18.02, 0, 0), -PI / 2, lit=True)
    # The court: chequered paving and a balustrade; eight pedestals in two rows.
    chq = lambda p, n, f, c: tuple(x * (0.82 if (int((p.x + 40) / 2) + int((p.y + 40) / 2)) % 2 else 1.0) for x in c)
    k.box(26, 11.6, 0.15, (5, 5.2, 0.07), 0xd8ceb8, var=0.02, ao=0, fn=chq)
    for (a, b) in (((-8, 11.2), (18, 11.2)), ((18, 0.2), (18, 11.2))):
        a, b = Vector(a), Vector(b)
        n = int((b - a).length / 0.9)
        for i in range(n + 1):
            p = a.lerp(b, i / n)
            k.cyl(0.22, 0.16, 1.6, (p.x, p.y, 0), CREAM, verts=6, ao=0.1)
        k.box(abs(b.x - a.x) + 0.6, abs(b.y - a.y) + 0.6, 0.35, ((a.x + b.x) / 2, (a.y + b.y) / 2, 1.75), STONE, ao=0)
    for i in range(8):
        x = -4.5 + (i % 4) * 5.6
        y = 3.6 if i < 4 else 8.4
        k.box(2.4, 2.4, 0.4, (x, y, 0.2), STONE, var=0.04)
        k.box(1.8, 1.8, 1.8, (x, y, 1.3), CREAM, var=0.04)
        k.box(2.1, 2.1, 0.3, (x, y, 2.35), GILT, mat="metal", ao=0)
        k.mark(f"trophy{i}", (x, y, 2.5))
    return k.done("bld_trophies")


def merchant():
    """The wandering merchant's wagon: a painted cart under a striped canvas, an awning over a table of curiosities, a lantern."""
    k = Kit()
    # The wagon at the back.
    k.box(11, 5, 2.2, (0, 2.6, 2.6), 0x7a3a5a, var=0.05)
    k.box(11.4, 5.4, 0.3, (0, 2.6, 1.45), TIMBER, ao=0)
    for x in (-3.8, 3.8):
        for y in (0.0, 5.2):
            k.cyl(1.4, 1.4, 0.35, (x, y + (0.18 if y else -0.18), 1.4), 0x5a3a22, verts=12, rot=(PI / 2, 0, 0), ao=0)
            k.cyl(0.45, 0.45, 0.45, (x, y + (0.22 if y else -0.22), 1.4), GILT, verts=8, mat="metal", rot=(PI / 2, 0, 0), ao=0)
    # Sun-faded plum and ochre: the wagon stands out by shape, not by loud stripes.
    canvas = lambda p, n, f, c: lib.srgb(0xa08250 if int((p.x + 30) / 1.4) % 2 else 0x5e4260)
    arc = []
    n = 8
    for i in range(n + 1):
        a = PI * i / n
        arc.append((math.cos(a) * 2.7, 2.2 * math.sin(a)))
    verts, faces, want = [], [], []
    xs = [-5.4 + j * 10.8 / 8 for j in range(9)]
    for xi in range(8):
        for i in range(n):
            j = len(verts)
            (y0, z0), (y1, z1) = arc[i], arc[i + 1]
            verts += [(xs[xi], 2.6 + y0, 3.7 + z0), (xs[xi + 1], 2.6 + y0, 3.7 + z0), (xs[xi + 1], 2.6 + y1, 3.7 + z1), (xs[xi], 2.6 + y1, 3.7 + z1)]
            faces.append((j, j + 1, j + 2, j + 3))
            mid = PI * (i + 0.5) / n
            want.append((0, math.cos(mid), math.sin(mid)))
    k.mesh(verts, faces, CREAM, want, var=0.04, ao=0, fn=canvas)
    for e in (-1, 1):
        semi = [(e * 5.4, 2.6 + y, 3.7 + z) for y, z in arc]
        k.mesh(semi, [tuple(range(len(semi)))], 0xe8d8b8, [(e, 0, 0)], var=0.02, ao=0)
    # Shafts for a beast that is resting elsewhere.
    for y in (1.2, 4.0):
        k.rod(0.12, (5.6, y, 1.6), (8.2, y, 0.3), TIMBER_LIGHT, mat="paint")
    # The awning over the table, toward the plaza.
    verts, faces, want = [], [], []
    for i in range(10):
        a = -6.6 + i * 1.32
        b = a + 1.32
        j = len(verts)
        verts += [(a, 0.2, 5.6), (b, 0.2, 5.6), (b, -5.0, 4.4), (a, -5.0, 4.4)]
        faces.append((j, j + 1, j + 2, j + 3))
        want.append((0, -0.25, 1))
    k.mesh(verts, faces, CREAM, want, var=0.03, ao=0, fn=lambda p, n, f, c: lib.srgb(0x5e4260 if f % 2 else 0xa08250))
    for x in (-6.4, 6.4):
        k.rod(0.1, (x, -5.0, 0), (x, -5.0, 4.5), TIMBER_LIGHT, mat="paint")
    # A rug, a table of wares, a chest.
    k.box(12, 4.6, 0.06, (0, -2.6, 0.03), 0x8a2a3a, var=0.02, ao=0, fn=lambda p, n, f, c: lib.srgb(0xd8a040) if abs(p.y + 2.6) > 1.9 or abs(p.x) > 5.6 else c)
    k.box(8, 2.0, 0.25, (0, -3.0, 2.0), TIMBER_LIGHT)
    for x in (-3.7, 3.7):
        k.box(0.3, 1.8, 2.0, (x, -3.0, 1.0), TIMBER)
    rnd = _rnd()
    for i in range(8):
        x = -3.3 + i * 0.95
        c = (0xd04060, 0x40b0d0, 0xe0c040, 0x9060e0)[i % 4]
        if i % 3 == 0:
            k.ball(0.38, (x, -3.0 + rnd.uniform(-0.4, 0.4), 2.5), c, sub=1, mat="glass", var=0.02, ao=0)
        else:
            k.cyl(0.3, 0.2, rnd.uniform(0.6, 1.0), (x, -3.0 + rnd.uniform(-0.4, 0.4), 2.12), c, verts=6, mat="glass", ao=0)
    k.box(2.2, 1.4, 1.3, (-5.0, -1.2, 0.65), 0x5a2a3a)
    k.box(2.3, 1.5, 0.25, (-5.0, -1.2, 1.4), GILT, mat="metal", ao=0)
    crate(k, 5.2, -1.0, s=1.3, turn=0.4)
    k.rod(0.06, (6.4, -5.0, 4.4), (6.4, -5.6, 4.4), IRON)
    k.box(0.5, 0.5, 0.7, (6.4, -5.6, 3.8), 0xffd59a, mat="window", var=0, ao=0)
    k.mark("flame", (6.4, -5.6, 3.8))
    banner(k, -6.4, -5.2, 4.3, 1.2, 2.6, 0x7a3a8a, CLOTH_GOLD, name="sway_pennant")
    return k.done("bld_merchant")


# ---------------------------------------------------------------- plaza pieces


def portal():
    """
    The gate portal: one tall oval ring of cut stone standing upright on a
    round dais, its opening facing the plaza (-Y), a doorway the hunter walks
    into. The dais is radius 7 (70 in the game, the ring the hunter steps
    into); the opening is 4.2 wide and 7.2 tall in radius (the swirl's: 42
    by 72), centred 8.8 up, so the ring's foot rests on the dais like a sill.
    """
    k = Kit()
    # The dais: a kerb, a worn top, a darker inlaid ring under the arch.
    stones_ring(k, 7.6, 0, 0.35, 28, STONE)
    k.cyl(7.2, 7.2, 0.3, (0, 0, 0), _shade(STONE, 0.9), verts=40, var=0.02)
    stones_ring(k, 5.2, 0.3, 0.18, 22, CREAM)
    k.cyl(4.7, 4.7, 0.5, (0, 0, 0), 0x22304a, verts=40, var=0.0, ao=0)
    cz, rx, rz, th, depth = 8.8, 4.2, 7.2, 1.3, 1.6

    def oval(a, out):
        """A point on the ring's oval at angle `a`, `out` from the opening's edge, and the angle its stone turns by."""
        x, z = math.cos(a) * (rx + out), cz + math.sin(a) * (rz + out)
        tangent = math.atan2(math.cos(a) * (rz + out), -math.sin(a) * (rx + out))
        return x, z, tangent

    # Two buttresses either side of the ring's foot, holding it upright.
    for sx in (-1, 1):
        k.box(1.5, 2.6, 3.6, (sx * 4.9, 0, 0.3 + 1.8), STONE_GREY, var=0.05, ao=0.3)
        k.box(1.8, 2.9, 0.3, (sx * 4.9, 0, 0.3 + 3.75), STONE, ao=0)
    # The ring: wedge stones (voussoirs) round the opening, every other one a shade apart.
    n = 24
    for i in range(n):
        a0, a1 = i / n * math.tau, (i + 1) / n * math.tau
        x0, z0, _ = oval(a0, th / 2)
        x1, z1, _ = oval(a1, th / 2)
        x, z, t = oval((a0 + a1) / 2, th / 2)
        ln = math.hypot(x1 - x0, z1 - z0) - 0.06
        shade = STONE_GREY if i % 2 else _shade(STONE_GREY, 0.88)
        k.box(ln, depth, th, (x, 0, z), shade, rot=(0, -t, 0), var=0.06, ao=0.25)
    # The keystone, crowned by a small cap.
    top = cz + rz + th
    k.box(1.4, depth + 0.5, 2.0, (0, 0, top - 0.3), STONE, var=0.04, ao=0.2)
    k.box(1.8, depth + 0.7, 0.3, (0, 0, top + 0.85), STONE_GREY, ao=0)
    # The Ledger's blue: a thin inlaid band round the inside of the ring, front and back,
    # and a rune slot in the keystone. Thin, so the swirl and not the stone is what glows.
    m = 44
    for i in range(m):
        a0, a1 = i / m * math.tau, (i + 1) / m * math.tau
        x0, z0, _ = oval(a0, 0.2)
        x1, z1, _ = oval(a1, 0.2)
        x, z, t = oval((a0 + a1) / 2, 0.2)
        ln = math.hypot(x1 - x0, z1 - z0)
        for fy in (-1, 1):
            k.box(ln, 0.1, 0.16, (x, fy * (depth / 2 + 0.02), z), 0x9fe8ff, mat="accent", rot=(0, -t, 0), var=0, ao=0)
    for fy in (-1, 1):
        k.box(0.3, 0.1, 1.1, (0, fy * ((depth + 0.5) / 2 + 0.02), top - 0.3), 0x9fe8ff, mat="accent", var=0, ao=0)
    # Four low rune stones round the dais, so the ring reads as a place from every side.
    for i in range(4):
        a = (i + 0.5) / 4 * math.tau
        x, y = math.cos(a) * 7.9, math.sin(a) * 7.9
        k.box(1.0, 0.8, 1.8, (x, y, 0.9), STONE_GREY, rot=(0, 0, a + PI / 2), var=0.06, ao=0.3)
        k.box(1.1, 0.9, 0.22, (x, y, 1.9), STONE, rot=(0, 0, a + PI / 2), ao=0)
        k.box(0.3, 0.84, 0.9, (x, y, 0.95), 0x9fe8ff, mat="accent", rot=(0, 0, a + PI / 2), var=0, ao=0)
    k.mark("surface", (0, 0, cz))
    return k.done("portal")


def lantern_post():
    """A street lantern: a stone foot, an iron post with a scroll arm, a glass lantern."""
    k = Kit()
    k.cyl(1.2, 1.0, 0.6, (0, 0, 0), STONE_GREY, verts=8)
    k.cyl(0.55, 0.3, 1.2, (0, 0, 0.6), IRON, verts=8, mat="metal")
    k.cyl(0.18, 0.14, 7.2, (0, 0, 1.8), IRON, verts=6, mat="metal")
    k.box(0.9, 0.9, 1.4, (0, 0, 9.6), 0xffd59a, mat="window", var=0, ao=0)
    for e in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        k.box(0.1, 0.1, 1.5, (e[0] * 0.47, e[1] * 0.47, 9.6), IRON, mat="metal", ao=0)
    k.cyl(0.85, 0.1, 0.7, (0, 0, 10.3), IRON, verts=4, mat="metal", rot=(0, 0, PI / 4))
    k.box(1.0, 1.0, 0.15, (0, 0, 8.85), IRON, mat="metal", ao=0)
    k.mark("flame", (0, 0, 9.6))
    return k.done("lantern_post")


def stall(variant):
    """A market stall: a counter of goods under a striped awning on four posts."""
    k = Kit()
    # Faded canvas: the stripes are close in tone, so the awning reads as cloth, not a warning sign.
    cloth = (0x9a5a48, 0x56708a)[variant]
    k.box(8.4, 3.6, 2.4, (0, 0.8, 1.2), TIMBER_LIGHT, var=0.06)
    k.box(8.8, 4.0, 0.25, (0, 0.8, 2.5), TIMBER, ao=0)
    for x in (-4.3, 4.3):
        for y in (-1.2, 2.8):
            k.box(0.35, 0.35, 5.8 if y > 0 else 5.0, (x, y, (5.8 if y > 0 else 5.0) / 2), TIMBER)
    verts, faces, want = [], [], []
    for i in range(8):
        a = -4.8 + i * 1.2
        b = a + 1.2
        j = len(verts)
        verts += [(a, 3.2, 5.9), (b, 3.2, 5.9), (b, -2.2, 4.8), (a, -2.2, 4.8)]
        faces.append((j, j + 1, j + 2, j + 3))
        want.append((0, -0.2, 1))
        j = len(verts)
        verts += [(a, -2.2, 4.8), (b, -2.2, 4.8), (b, -2.22, 4.1), (a, -2.22, 4.1)]
        faces.append((j, j + 1, j + 2, j + 3))
        want.append((0, -1, 0))
    k.mesh(verts, faces, LINEN, want, var=0.03, ao=0, fn=lambda p, n, f, c: lib.srgb(cloth) if (f // 2) % 2 else c)
    rnd = _rnd()
    goods = ((0xd8402a, 0xe8a030, 0x7ab040), (0x6a4ac0, 0xd0c8b0, 0x3a8ac0))[variant]
    for i in range(4):
        x = -3.1 + i * 2.05
        k.box(1.8, 1.6, 0.5, (x, -0.2, 2.85), TIMBER_LIGHT, ao=0)
        for j in range(5):
            k.ball(0.32, (x - 0.6 + (j % 3) * 0.6, -0.5 + (j // 3) * 0.6, 3.3), goods[(i + j) % 3], sub=1, var=0.1, ao=0)
    crate(k, -3.0, 2.2, s=1.3, turn=rnd.uniform(-0.3, 0.3))
    barrel(k, 3.2, 2.4, r=0.6, h=1.5, top=goods[0])
    return k.done(f"stall_{variant}")


def tree():
    """A plane tree in a round stone bed: a forked trunk and a crown of autumn leaves."""
    k = Kit()
    stones_ring(k, 3.6, 0, 0.7, 14, STONE)
    k.cyl(3.3, 3.3, 0.5, (0, 0, 0), 0x3a2c20, verts=14, var=0.1)
    k.cyl(0.9, 0.6, 7.5, (0, 0, 0.3), 0x6a5a48, verts=7, var=0.1, ao=0.2)
    for a, l in ((0.4, 5), (2.6, 4.5), (4.4, 4.8)):
        tip = (math.cos(a) * 2.4, math.sin(a) * 2.4, 7.2 + l * 0.6)
        k.rod(0.35, (0, 0, 6.5), tip, 0x6a5a48, verts=5, mat="paint")
    rnd = _rnd()
    leaves = (0x8a8a3a, 0x9a7a30, 0x6a7a34, 0xb08a38, 0x7a8a40)
    for i in range(9):
        a = rnd.uniform(0, math.tau)
        r = rnd.uniform(0, 3.4) if i else 0
        z = rnd.uniform(9.5, 13.0)
        k.ball(rnd.uniform(2.6, 3.8), (math.cos(a) * r, math.sin(a) * r, z), leaves[i % 5], scale=(1, 1, 0.8), sub=1, var=0.12, ao=0, jitter=0.18)
    return k.done("tree")


def fountain():
    """A fountain of 100 across: an octagonal basin, a pillar with an upper bowl, the Ledger's mark in blue on top."""
    k = Kit()
    k.cyl(10, 10, 0.4, (0, 0, 0), STONE, verts=8, rot=(0, 0, PI / 8))
    for i in range(8):
        a = i / 8 * math.tau
        ln = 2 * 9.2 * math.sin(PI / 8)
        k.box(ln, 1.2, 1.6, (math.cos(a) * 9.2 * math.cos(PI / 8), math.sin(a) * 9.2 * math.cos(PI / 8), 1.2), CREAM, rot=(0, 0, a + PI / 2), var=0.05)
    k.cyl(8.6, 8.6, 0.1, (0, 0, 1.4), 0x3a7a9a, verts=16, mat="water", var=0, ao=0)
    k.cyl(1.4, 1.0, 4.5, (0, 0, 0.4), CREAM, verts=8)
    k.cyl(1.0, 3.4, 1.0, (0, 0, 4.9), STONE, verts=12)
    k.cyl(3.0, 3.0, 0.1, (0, 0, 5.75), 0x3a7a9a, verts=12, mat="water", var=0, ao=0)
    k.cyl(0.6, 0.4, 2.0, (0, 0, 5.9), CREAM, verts=8)
    k.ball(0.7, (0, 0, 8.3), CREAM, sub=2, var=0.04)
    k.mark("spout", (0, 0, 7.6))
    return k.done("fountain")


def city_wall():
    """A stretch of the city wall, 20 long, 9 high: courses of big blocks, a walk and merlons along the top."""
    k = Kit()
    L, H, T = 20, 9, 3
    k.box(L, T, H, (0, T / 2 + 0.05, H / 2), 0x6a6258, var=0.0, ao=0.1)
    rnd = _rnd()
    verts, faces, want = [], [], []
    rows = 7
    for r in range(rows):
        z0, z1 = r * H / rows + 0.06, (r + 1) * H / rows - 0.06
        x = -L / 2 + (rnd.uniform(0.3, 1.2) if r % 2 else 0)
        while x < L / 2 - 0.2:
            w = rnd.uniform(1.6, 2.8)
            b = min(L / 2, x + w)
            j = len(verts)
            verts += [(x + 0.06, -0.02, z0), (b - 0.06, -0.02, z0), (b - 0.06, -0.02, z1), (x + 0.06, -0.02, z1)]
            faces.append((j, j + 1, j + 2, j + 3))
            want.append((0, -1, 0))
            x = b
    k.mesh(verts, faces, STONE, want, var=0.12, ao=0.25)
    k.box(L, T + 0.6, 0.5, (0, T / 2, H + 0.25), STONE_GREY, ao=0)
    for i in range(7):
        x = -L / 2 + 1.4 + i * 2.85
        k.box(1.6, 0.9, 1.4, (x, 0.3, H + 1.2), STONE, var=0.08, ao=0)
    k.box(L, 0.6, 0.8, (0, T - 0.1, H + 0.9), STONE_GREY, ao=0)
    return k.done("city_wall")


def wall_tower():
    """A round tower on the wall: a battered foot, arrow slits, a slate cone."""
    k = Kit()
    k.cyl(4.4, 3.8, 3, (0, 0, 0), 0x6a6258, verts=14, var=0.06)
    k.cyl(3.8, 3.8, 11, (0, 0, 3), STONE, verts=14, var=0.08)
    k.cyl(4.3, 4.3, 0.8, (0, 0, 14), STONE_GREY, verts=14, ao=0)
    for i in range(14):
        if i % 2:
            continue
        a = i / 14 * math.tau
        k.box(1.3, 0.8, 1.2, (math.cos(a) * 3.95, math.sin(a) * 3.95, 15.4), STONE, rot=(0, 0, a + PI / 2), ao=0)
    k.cyl(4.6, 0.2, 7, (0, 0, 15.2), SLATE, verts=14, var=0.1)
    for a, z in ((-PI / 2, 6), (-PI / 2 - 0.9, 10), (-PI / 2 + 0.9, 10)):
        window(k, 0, z, 0.45, 1.4, (math.cos(a) * 3.82, math.sin(a) * 3.82, 0), a + PI / 2, lit=z < 8)
    k.cyl(0.25, 0.05, 2.0, (0, 0, 22), IRON, verts=4, mat="metal")
    return k.done("wall_tower")


HOUSES = (
    # width, depth, storeys height, wall colour, roof colour, timbered, chimney x
    (14, 10, 8.5, PLASTER, TERRACOTTA, True, 4),
    (12, 10, 11, ROSE, SLATE, False, -3),
    (16, 10, 7.5, OCHRE, MOSS_ROOF, True, -5),
    (11, 10, 12.5, PLASTER_WARM, TERRACOTTA, True, 2),
)


def house(i):
    """One of the town's houses that ring the plaza: plaster and timber, lit windows, a tiled roof and a chimney."""
    w, d, h, wall, rf, timber, cx = HOUSES[i]
    k = Kit()
    k.box(w, d, 1.6, (0, 0, 0.8), STONE_GREY, var=0.06)
    k.box(w, d, h - 1.6, (0, 0, 1.6 + (h - 1.6) / 2), wall, var=0.03)
    if timber:
        timber_frame(k, -w / 2, w / 2, h * 0.5, h, -d / 2 - 0.02, posts=max(3, int(w / 3.5)))
    roof(k, w, d, d * 0.45 + 2, h, rf, along="x", c=(0, 0), over=0.7, rows=6, segs=max(6, int(w / 1.6)), ends=wall)
    storeys = 2 if h < 10 else 3
    for s in range(storeys):
        z = 2.0 + s * (h - 2.4) / storeys + 1.4
        for u in range(-int(w / 5), int(w / 5) + 1):
            x = u * 3.6
            if abs(x) > w / 2 - 1.6:
                continue
            if s == 0 and u == 0:
                continue
            window(k, x, z, 1.3, 1.9, (0, -d / 2 - 0.02, 0), 0, lit=(i + s + u) % 4 == 0, shutters=(CLOTH_GREEN, CLOTH_BLUE, 0x6a3a2a, 0x7a4a3a)[i] if s else None, box=0x9a5a50 if s == 1 and u == 1 else None)
    door(k, 0, 2.0, 3.4, (0, -d / 2 - 0.02, 0), 0, lamp=i % 2 == 0)
    k.box(1.6, 1.6, 6.5, (cx, 1.5, h + 2.5), STONE_GREY, var=0.08)
    k.box(1.9, 1.9, 0.35, (cx, 1.5, h + 5.9), STONE, ao=0)
    k.mark("smoke", (cx, 1.5, h + 6.2))
    return k.done(f"house_{i}")


def spire():
    """A tall tower of the far city, for the skyline."""
    k = Kit()
    k.cyl(5, 4.4, 30, (0, 0, 0), STONE, verts=8, var=0.05)
    k.cyl(5.4, 5.4, 1, (0, 0, 30), STONE_GREY, verts=8)
    k.cyl(3.6, 3.4, 10, (0, 0, 31), CREAM, verts=8)
    for i in range(8):
        a = i / 8 * math.tau
        window(k, 0, 35, 0.8, 3.0, (math.cos(a) * 3.55, math.sin(a) * 3.55, 0), a + PI / 2, lit=i == 0)
    k.cyl(4.2, 0.2, 14, (0, 0, 41), SLATE, verts=8)
    return k.done("spire")


def build_city():
    M.update({
        "paint": lib.painted("paint", rough=0.88),
        "metal": lib.painted("metal", rough=0.45, metal=0.7),
        "glass": lib.painted("glass", rough=0.15),
        "window": material("window", 0xffd59a, emit=0xffa040, strength=2.0),
        "accent": material("accent", 0x5ee6ff, emit=0x5ee6ff, strength=2.0),
        "violet": material("violet", 0x8a6cff, emit=0x8a6cff, strength=2.0),
        "forge": material("forge", 0x3a1a10, emit=0xff6a1a, strength=2.0),
        "water": material("water", 0x3a7a9a, rough=0.08),
    })
    made = [association(), smithy(), apothecary(), shrine(), echoyard(), archive(), lodge(), trophies(), merchant()]
    made += [portal(), lantern_post(), stall(0), stall(1), tree(), fountain(), city_wall(), wall_tower()]
    made += [house(i) for i in range(len(HOUSES))]
    made.append(spire())
    # Laid out apart so a preview shows them side by side; the game re-centres each.
    for i, root in enumerate(made):
        root.location = ((i % 5) * 70.0, (i // 5) * 50.0, 0)
    lib.drop_uvs()
    return made
