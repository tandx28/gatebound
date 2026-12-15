"""
The 33 named weapons, built in Blender into one file, weapons.glb, one named
object per weapon id (the ids of FORMS in src/render/weapons.ts).

Each weapon is modelled in game units and in the game's own frame, exactly
where the code-built weapon stands: hanging down from the grip at the origin,
working end toward three.js -Y, the flat of a blade facing +-X, for a figure
46 units tall. Everything here is written in three.js coordinates and turned
into Blender's (Z up) only when a mesh is made, so the numbers read the same
as weapons.ts.

Materials are named for the part's role, so the game can re-skin each weapon
for its rarity and element:

    metal     the blade or head (the weapon's "stuff" at its rarity)
    grip      the grip, shaft or wood (the form's grip colour)
    fitting   guards, pommels, bands, sockets
    limb      a bow's limbs: wood below rare, metal from rare up
    edge      the inlay down a blade: dark steel below rare, lit from rare up
    gem       the gem every weapon carries
    glow      runes and parts that always glow (a mesh's "glow" property is
              its strength, "phase" when it lights in turn; runes are named
              <id>_rune_<i> and take <i> as their phase)
    orb       a staff's core, which the hand turns and swells
    leaf, cloth, glass, vane, dark   fixed colours, kept as they are

Each weapon's root carries custom properties, exported as glTF extras:
`from` and `to` (where along y an element's decoration runs), `R` for a bow
(the radius its string and arrow are fitted to) and `flame` for the brazier.
A bow's limbs sit under a node <id>_limbs (bent on x when drawn), the
lantern under <id>_lantern (it sways), and a spear's bands are <id>_band_<i>
(the game shows more of them the finer the make).
"""
import math
import random

import bmesh
import bpy
from mathutils import Vector

import lib
from lib import material

PI = math.pi

# Each weapon's make, mirroring FORMS in src/render/weapons.ts. Only the
# shape fields matter here; colours and glow patterns are applied in the game.
FORMS = {
    # Daggers
    "iron_fang": dict(type="dagger", blade="straight", len=12, width=2.6, guard="bar", pommel="ball"),
    "bone_shiv": dict(type="dagger", blade="fang", len=11, width=2.8, guard="none", pommel="ring", runes=2),
    "hunters_kris": dict(type="dagger", blade="wave", len=13, width=2.6, guard="crescent", pommel="gem"),
    "gale_knife": dict(type="dagger", blade="leaf", len=12, width=2.8, guard="wing", pommel="feather"),
    "voltaic_edge": dict(type="dagger", blade="serrate", len=13, width=2.6, guard="bar", pommel="spike", runes=3),
    "nightglass": dict(type="dagger", blade="leaf", len=14, width=3, guard="disc", pommel="gem"),
    "kingfisher": dict(type="dagger", blade="curved", len=15, width=2.6, guard="wing", pommel="feather", runes=3),
    "choir_baton": dict(type="dagger", blade="needle", len=16, width=1.8, guard="ring", pommel="gem", runes=4),
    "mirror_edge": dict(type="dagger", blade="broad", len=14, width=2.8, guard="crescent", pommel="gem"),
    "ashen_wake": dict(type="dagger", blade="fang", len=15, width=3.2, guard="crescent", pommel="spike", runes=4),
    # Swords
    "militia_sword": dict(type="sword", blade="straight", len=28, width=3.2, guard="bar", pommel="ball"),
    "falchion": dict(type="sword", blade="curved", len=27, width=3.8, guard="bar", pommel="ring"),
    "gatecleaver": dict(type="sword", blade="cleaver", len=28, width=4, guard="disc", pommel="spike", runes=4),
    "dusk_blade": dict(type="sword", blade="leaf", len=30, width=3.6, guard="crescent", pommel="gem", runes=3),
    "oathkeeper": dict(type="sword", blade="broad", len=32, width=3.8, guard="wing", pommel="gem", runes=5),
    "twin_fang": dict(type="sword", blade="fang", len=29, width=2.8, guard="wing", pommel="spike", twin=True, runes=4),
    # Spears
    "ash_spear": dict(type="spear", spear="leaf"),
    "pike": dict(type="spear", spear="pike"),
    "glaive": dict(type="spear", spear="glaive", runes=3),
    "stormlance": dict(type="spear", spear="fork", runes=4),
    "horizon": dict(type="spear", spear="crescent", runes=4),
    "trials_end": dict(type="spear", spear="trident", runes=5),
    # Bows
    "short_bow": dict(type="bow", limb="simple"),
    "hunters_bow": dict(type="bow", limb="long"),
    "recurve": dict(type="bow", limb="recurve", runes=2),
    "gale_bow": dict(type="bow", limb="wing", runes=2),
    "last_light": dict(type="bow", limb="sun", runes=2),
    # Staves
    "oak_staff": dict(type="staff", staff="gnarl"),
    "acolyte_rod": dict(type="staff", staff="ring"),
    "ember_staff": dict(type="staff", staff="brazier", runes=3),
    "starwell": dict(type="staff", staff="crescent", runes=3),
    "veyra_lantern": dict(type="staff", staff="lantern", runes=3),
    "blank_quill": dict(type="staff", staff="quill", runes=4),
}


# --- Geometry, in three.js coordinates ----------------------------------------


def T(p):
    """A three.js point (Y up) as Blender's (Z up); glTF export turns it back."""
    return Vector((p[0], -p[2], p[1]))


class Mesh:
    """Vertices and faces gathered in three.js coordinates."""

    def __init__(self, v=None, f=None):
        self.v = [Vector(p) for p in (v or [])]
        self.f = [tuple(x) for x in (f or [])]

    def merge(self, other):
        o = len(self.v)
        self.v += [p.copy() for p in other.v]
        self.f += [tuple(i + o for i in face) for face in other.f]
        return self

    def map(self, fn, flips=False):
        """Move every vertex; a mirror (`flips`) turns the faces round so they still face out."""
        self.v = [Vector(fn(p)) for p in self.v]
        if flips:
            self.f = [tuple(reversed(face)) for face in self.f]
        return self

    def move(self, x=0.0, y=0.0, z=0.0):
        d = Vector((x, y, z))
        return self.map(lambda p: p + d)

    def rot(self, axis, a, about=(0, 0, 0)):
        c, s = math.cos(a), math.sin(a)
        o = Vector(about)

        def r(p):
            q = p - o
            if axis == "x":
                q = Vector((q.x, q.y * c - q.z * s, q.y * s + q.z * c))
            elif axis == "y":
                q = Vector((q.x * c + q.z * s, q.y, -q.x * s + q.z * c))
            else:
                q = Vector((q.x * c - q.y * s, q.x * s + q.y * c, q.z))
            return q + o
        return self.map(r)

    def mirror_z(self):
        return self.map(lambda p: Vector((p.x, p.y, -p.z)), flips=True)


def grid(rings, closed=True, cap0=False, cap1=False):
    """Rings of equal size joined into a skin, with optional flat caps."""
    m = Mesh()
    n = len(rings[0])
    for r in rings:
        m.v += [Vector(p) for p in r]
    for i in range(len(rings) - 1):
        for j in range(n if closed else n - 1):
            a, b = i * n + j, i * n + (j + 1) % n
            m.f.append((a, b, b + n, a + n))
    if cap0:
        m.f.append(tuple(reversed(range(n))))
    if cap1:
        k = (len(rings) - 1) * n
        m.f.append(tuple(range(k, k + n)))
    return m


def lathe(profile, sides=10, centre=(0, 0), phase=0.0):
    """Turned about the y axis: `profile` is (radius, y) from one end to the other."""
    rings = []
    for r, y in profile:
        rings.append([(centre[0] + r * math.cos(phase + k * math.tau / sides), y, centre[1] + r * math.sin(phase + k * math.tau / sides)) for k in range(sides)])
    return grid(rings, cap0=profile[0][0] > 0, cap1=profile[-1][0] > 0)


def sweep(path, radius, sides=8, hint=(1, 0, 0), closed=False, caps=True):
    """
    A tube along a path. `radius(t)` (t from 0 to 1 along the path) is one
    number, or (across `hint`, across the other way) for a flat section.
    `hint` may also be a function of the point's index, for paths that turn.
    """
    pts = [Vector(p) for p in path]
    n = len(pts)
    rings = []
    for i, p in enumerate(pts):
        if closed:
            a = pts[(i + 1) % n] - pts[(i - 1) % n]
        else:
            a = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        tan = a.normalized()
        h = Vector(hint(i) if callable(hint) else hint)
        nrm = h - tan * h.dot(tan)
        if nrm.length < 1e-6:
            nrm = tan.orthogonal()
        nrm.normalize()
        bi = tan.cross(nrm)
        r = radius(i / max(1, n - 1)) if callable(radius) else radius
        ra, rb = r if isinstance(r, tuple) else (r, r)
        rings.append([p + nrm * ra * math.cos(k * math.tau / sides) + bi * rb * math.sin(k * math.tau / sides) for k in range(sides)])
    if closed:
        rings.append(rings[0])
        return grid(rings)
    return grid(rings, cap0=caps, cap1=caps)


def plate(outline, thick, frame):
    """
    A flat shape made solid: `outline` is (a, b) points round its edge, `thick`
    its thickness, and `frame(a, b, c)` puts a point of it in the weapon.
    """
    n = len(outline)
    top = [frame(a, b, thick / 2) for a, b in outline]
    bot = [frame(a, b, -thick / 2) for a, b in outline]
    m = Mesh(top + bot)
    m.f.append(tuple(range(n)))
    m.f.append(tuple(reversed(range(n, 2 * n))))
    for j in range(n):
        k = (j + 1) % n
        m.f.append((j, k, n + k, n + j))
    return m


def box(sx, sy, sz, at=(0, 0, 0)):
    x, y, z = sx / 2, sy / 2, sz / 2
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return Mesh(v, f).move(*at)


def ico(r, at=(0, 0, 0), subdiv=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    m = Mesh([Vector((v.co.x, v.co.y, v.co.z)) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
    bm.free()
    return m.move(*at)


def gem_mesh(r, at=(0, 0, 0), axis="y"):
    """A cut gem: a flat table, a girdle and a pointed pavilion."""
    m = lathe([(0, 0.62 * r), (0.55 * r, 0.62 * r), (r, 0.12 * r), (r, -0.05 * r), (0, -1.15 * r)], sides=8, phase=PI / 8)
    if axis == "x":
        m.rot("z", -PI / 2)
    return m.move(*at)


def leaf_outline(length, width, n=10, notch=0.0):
    """A leaf or feather's edge, from its root at (0, 0) to its tip at (length, 0)."""
    up, down = [], []
    for i in range(n + 1):
        t = i / n
        w = width / 2 * math.sin(PI * min(1, t * 1.05)) ** 0.7
        if notch and i % 3 == 2:
            w *= 1 - notch
        up.append((length * t, w))
        down.append((length * t, -w * 0.85))
    return up + list(reversed(down[1:-1]))


# --- Blades ------------------------------------------------------------------


def outline(kind, length, w, t, i):
    """
    Where a blade's middle sits across its width (c) and how far its two
    edges reach (hl, hr), `t` of the way from the hilt to the point. The same
    outline as bladeShape in weapons.ts, so the Blender blade fills the code one.
    """
    def taper(f):
        return 1.0 if t < f else max(0.0, (1 - t) / (1 - f))
    c = 0.0
    hl = hr = w / 2
    if kind == "straight":
        hl = hr = w / 2 * taper(0.82)
    elif kind == "leaf":
        hl = hr = w / 2 * (0.6 + 0.6 * math.sin(PI * t * 0.9)) * taper(0.8)
    elif kind == "curved":
        c = w * 1.6 * t * t
        hl = w / 2 * 0.7 * taper(0.7)
        hr = w / 2 * 1.2 * taper(0.75)
    elif kind == "wave":
        c = math.sin(t * PI * 5) * w * 0.35 * (1 - 0.4 * t)
        hl = hr = w / 2 * taper(0.75)
    elif kind == "serrate":
        hl = w / 2 * taper(0.8)
        hr = hl + (w * 0.28 if i % 2 and t < 0.8 else 0)
    elif kind == "cleaver":
        c = t * w * 0.3
        hl = hr = w / 2 * (0.8 + 0.8 * t) * taper(0.9)
    elif kind == "needle":
        hl = hr = w / 2 * 0.55 * taper(0.55)
    elif kind == "broad":
        hl = hr = w / 2 * (1 if t < 0.08 else 1.25) * taper(0.86)
    else:
        # A fang: curving like a tooth, thick at the root.
        c = w * 1.3 * t * t
        hl = hr = w / 2 * (1 - 0.5 * t) * taper(0.72)
    return c, hl, hr


# Blades with a ridge down the middle (diamond section); the rest are flat
# with a fuller, and the inlay lies in the fuller.
RIDGED = {"leaf", "needle"}
ACROSS = [0, 0.14, 0.36, 0.5, 0.64, 0.86, 1]


def _fuller(t):
    """How deep the fuller is cut, `t` along the blade: it fades in and out."""
    if t < 0.03 or t > 0.88:
        return 0.0
    return math.sin(PI * (t - 0.03) / 0.85) ** 0.4


def _half(kind, H, s, t, ht):
    """Half the blade's thickness `s` of the way across it."""
    if kind in RIDGED:
        return ht * (1 - abs(2 * s - 1)) ** 0.75
    d = min(s, 1 - s) / 0.24
    h = ht * min(1.0, d) ** 0.85
    return h - 0.38 * ht * _fuller(t) * math.exp(-((s - 0.5) / 0.12) ** 2)


def blade(kind, length, w, top, H):
    """
    A sharpened blade from `top` down, lofted from its outline: keen edges,
    and a ridge or a fuller down the middle. Width runs along z (as the code
    blade's does: z = -across), thickness along x.
    """
    n = 28 if kind == "serrate" else 24
    rings = []
    for i in range(n + 1):
        t = i / n
        c, hl, hr = outline(kind, length, w, t, i)
        width = hl + hr
        # Thin toward the point as the width runs out, so it ends in a point.
        ht = H * min(1.0, width / (w * 0.5))
        y = top - t * length
        face = []
        for s in ACROSS:
            u = c - hl + s * width
            face.append(Vector((_half(kind, H, s, t, ht), y, -u)))
        rings.append(face + [Vector((-p.x, p.y, p.z)) for p in reversed(face[1:-1])])
    return grid(rings, cap0=True, cap1=True)


def inlay(kind, length, w, top, H):
    """
    The strip that runs down the blade's middle (the part that glows from rare
    up): in the fuller of a flat blade, standing on the ridge of a ridged one.
    """
    n = 28 if kind == "serrate" else 22
    rings = []
    start, span = 0.04, 0.86
    for i in range(n + 1):
        t = start + span * i / n
        c, hl, hr = outline(kind, length, w, t, i)
        if kind == "serrate":
            # Down the middle of the blade, not wandering with the teeth.
            hr = hl
        width0 = hl + hr
        ht = H * min(1.0, width0 / (w * 0.5))
        # Just proud of the blade's middle at this point.
        h = _half(kind, H, 0.5, t, ht) + 0.05 * min(1.0, width0 / (w * 0.3))
        hw = width0 * 0.15
        mid = c - hl + width0 / 2
        y = top - t * length
        rings.append([Vector((h, y, -(mid - hw))), Vector((h, y, -mid)), Vector((h, y, -(mid + hw))), Vector((-h, y, -(mid + hw))), Vector((-h, y, -mid)), Vector((-h, y, -(mid - hw)))])
    return grid(rings, cap0=True, cap1=True)


def centre_z(kind, length, w, top, y):
    """Where a blade's middle sits across (z) at a height, so runes follow a curve."""
    t = max(0.0, min(1.0, (top - y) / length))
    c, hl, hr = outline(kind, length, w, t, 0)
    return -(c - hl + (hl + hr) / 2) if kind != "serrate" else -c


def rune(at, frame_a, frame_b, frame_c, size=1.0, i=0):
    """
    One glowing glyph: a stem and a slanting stroke, standing a little off a
    surface. The frame's `a` runs across, `b` along, `c` out of the surface.
    """
    p = Vector(at)
    A, B, C = Vector(frame_a), Vector(frame_b), Vector(frame_c)

    def fr(a, b, c):
        return p + A * a * size + B * b * size + C * c * size
    stem = plate([(-0.12, -0.7), (0.12, -0.7), (0.12, 0.7), (-0.12, 0.7)], 0.14, fr)
    slant = 0.5 if i % 2 else -0.5
    stroke = plate([(-0.12, 0.25), (0.12, 0.25), (0.12 + slant, -0.25), (-0.12 + slant, -0.25)], 0.14, fr)
    return stem.merge(stroke)


# --- One weapon --------------------------------------------------------------


class Weapon:
    """The parts of one weapon, gathered by role before they become objects."""

    def __init__(self, wid):
        self.wid = wid
        self.parts = {}
        self.groups = {}
        self.props = {}

    def add(self, key, mat, mesh, group=None, origin=None, **props):
        k = (group, key)
        if k not in self.parts:
            self.parts[k] = dict(mat=mat, mesh=Mesh(), origin=Vector(origin) if origin else None, props=props)
        self.parts[k]["mesh"].merge(mesh)

    def group(self, name, origin):
        self.groups[name] = Vector(origin)


def grip_wrapped(w, y0, y1, r=0.75):
    """A grip: a swelled core, a cord wound round it, and a ferrule at each end."""
    core = lathe([(r * 0.9, y0), (r, y0 + 0.3), (r * 1.06, (y0 + y1) / 2), (r, y1 - 0.3), (r * 0.9, y1)], sides=10)
    w.add("grip", "grip", core)
    turns = max(3, int((y1 - y0) / 0.75))
    path = []
    steps = turns * 8
    for k in range(steps + 1):
        t = k / steps
        a = t * turns * math.tau
        path.append((math.cos(a) * r * 1.02, y0 + 0.4 + t * (y1 - y0 - 0.8), math.sin(a) * r * 1.02))
    w.add("grip", "grip", sweep(path, 0.16, sides=4, hint=(0, 1, 0), caps=False))
    for y in (y0 + 0.2, y1 - 0.2):
        w.add("fitting", "fitting", lathe([(r * 0.95, y - 0.3), (r * 1.18, y - 0.18), (r * 1.18, y + 0.18), (r * 0.95, y + 0.3)], sides=12))


def guard(w, kind, wide):
    if kind == "none":
        # Only a collar where the tang meets the grip.
        w.add("fitting", "fitting", lathe([(0.8, -0.2), (1.1, -0.6), (1.0, -1.4), (0.6, -1.7)], sides=10))
        return
    # Every guard sits on a block that grips the blade's root.
    w.add("fitting", "fitting", box(1.7, 1.5, wide * 0.95, (0, -1, 0)))
    if kind == "bar":
        L = wide * 1.2
        path = [(0, -1 - 0.7 * abs(s) ** 2, s * L) for s in [k / 6 - 1 for k in range(13)]]
        w.add("fitting", "fitting", sweep(path, lambda t: (0.5 + 0.25 * (1 - abs(2 * t - 1)), 0.62 - 0.12 * abs(2 * t - 1)), sides=8, hint=(1, 0, 0)))
        for side in (-1, 1):
            w.add("fitting", "fitting", ico(0.55, (0, -1.7, side * L)))
    elif kind == "disc":
        r = wide * 0.9
        w.add("fitting", "fitting", lathe([(0.6, -0.3), (r * 0.8, -0.45), (r, -0.75), (r, -1.25), (r * 0.8, -1.55), (0.6, -1.7)], sides=16))
        for k in range(8):
            a = k * math.tau / 8
            w.add("fitting", "fitting", ico(0.28, (math.cos(a) * r, -1, math.sin(a) * r), subdiv=0))
    elif kind == "ring":
        r = wide * 0.9
        path = [(math.cos(a) * r, -1.2, math.sin(a) * r) for a in [k * math.tau / 20 for k in range(20)]]
        w.add("fitting", "fitting", sweep(path, 0.35, sides=6, hint=(0, 1, 0), closed=True))
        for side in (-1, 1):
            w.add("fitting", "fitting", sweep([(0, -1.2, side * 0.4), (0, -1.2, side * r)], 0.2, sides=5, hint=(0, 1, 0)))
    elif kind == "crescent":
        # Horns that sweep down along the blade, thinning to points.
        L = wide * 1.15
        path = [(0, -0.6 - 2.4 * s * s, s * L) for s in [k / 7 - 1 for k in range(15)]]
        w.add("fitting", "fitting", sweep(path, lambda t: (0.5 * (1 - abs(2 * t - 1)) ** 0.5 + 0.06, 0.75 * (1 - abs(2 * t - 1)) ** 0.6 + 0.05), sides=8, hint=(1, 0, 0)))
    elif kind == "wing":
        # Swept-back wings, each of three layered feathers.
        for side in (-1, 1):
            for k in range(3):
                reach = wide * (1.9 - k * 0.35)
                path = [(0.15 * k, -0.6 + 3.4 * s ** 1.8 - k * 0.5, side * (0.4 + reach * s)) for s in [j / 10 for j in range(11)]]
                w.add("fitting", "fitting", sweep(path, lambda t: (0.32 - 0.1 * t, 0.75 * (1 - t) ** 0.7 + 0.08), sides=6, hint=(1, 0, 0)))


def pommel(w, kind, glen):
    y = glen + 1.2
    if kind == "ball":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.8, glen - 0.1), (0.55, glen + 0.2), (0.85, y - 0.8), (1.1, y - 0.2), (1.05, y + 0.4), (0.6, y + 1.0), (0, y + 1.15)], sides=10))
    elif kind == "ring":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.8, glen - 0.1), (0.4, glen + 0.3)], sides=8))
        path = [(0, y + 0.6 + 1.2 * math.cos(a), 1.2 * math.sin(a)) for a in [k * math.tau / 18 for k in range(18)]]
        w.add("fitting", "fitting", sweep(path, 0.35, sides=6, hint=(1, 0, 0), closed=True))
    elif kind == "spike":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.85, glen - 0.1), (1.0, y - 0.6), (0.9, y - 0.2), (0.5, y + 0.4), (0, y + 2.3)], sides=6, phase=PI / 6))
    elif kind == "feather":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.85, glen), (0.6, glen + 0.5)], sides=8))
        for side in (-1, 1):
            a = side * 0.35

            def fr(u, v, c, side=side, a=a):
                # u up the feather, v across it (toward z), c out of its face (x).
                p = Vector((c, u, v))
                p = Vector((p.x, p.y * math.cos(a) - p.z * math.sin(a), p.y * math.sin(a) + p.z * math.cos(a)))
                return p + Vector((0, y - 0.6, side * 0.8))
            w.add("feather", "glow", plate(leaf_outline(4.5, 1.4, 10, 0.25), 0.25, fr), glow=0.5)
    elif kind == "gem":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.85, glen - 0.1), (1.2, y - 0.9), (1.35, y - 0.5), (0.9, y - 0.3)], sides=10))
        for k in range(4):
            a = k * math.tau / 4 + PI / 4
            path = [(math.cos(a) * 1.2, y - 0.6, math.sin(a) * 1.2), (math.cos(a) * 1.25, y + 0.1, math.sin(a) * 1.25), (math.cos(a) * 0.75, y + 0.8, math.sin(a) * 0.75)]
            w.add("fitting", "fitting", sweep(path, lambda t: 0.22 - 0.12 * t, sides=4))
    # Every weapon has a gem somewhere: at the pommel, else on the guard's face.
    if kind == "gem":
        w.add("gem", "gem", gem_mesh(1.3, (0, y, 0)))
    else:
        w.add("gem", "gem", gem_mesh(0.75, (1.1, -1, 0), axis="x"))


def build_blade(w, f):
    dagger = f["type"] == "dagger"
    length = f["len"]
    wide = f["width"]
    glen = 3.5 if dagger else 5
    H = 0.5 if dagger else 0.62
    if f["blade"] in ("fang", "cleaver"):
        H *= 1.15
    kind = f["blade"]
    grip_wrapped(w, -0.5, glen - 0.5)
    if f.get("twin"):
        for k, (ln, z, flip) in enumerate([(length, -wide * 0.55, False), (length * 0.92, wide * 0.55, True)]):
            b = blade(kind, ln, wide * 0.8, -1.5, H * 0.9)
            e = inlay(kind, ln, wide * 0.8, -1.5, H * 0.9)
            for m in (b, e):
                if flip:
                    m.mirror_z()
                m.move(z=z)
            w.add("metal", "metal", b)
            w.add("edge", "edge", e)
        end = -1.5 - length
    else:
        w.add("metal", "metal", blade(kind, length, wide, -1.5, H))
        w.add("edge", "edge", inlay(kind, length, wide, -1.5, H))
        end = -1.5 - length
    guard(w, f["guard"], wide)
    pommel(w, f["pommel"], glen)
    n = f.get("runes", 0)
    for i in range(n):
        y = -4 + (-length * 0.75 + 4) * (i + 0.5) / n
        bw, z0 = (wide * 0.8, -wide * 0.55) if f.get("twin") else (wide, 0)
        z = centre_z(kind, length, bw, -1.5, y) + z0
        t = max(0.0, min(1.0, (-1.5 - y) / length))
        c, hl, hr = outline(kind, length, bw, t, 0)
        hh = H * (0.9 if f.get("twin") else 1) * min(1.0, (hl + hr) / (bw * 0.5))
        x = _half(kind, H, 0.5, t, hh) + 0.12
        for side in (-1, 1):
            w.add(f"rune_{i}", "glow", rune((side * x, y, z), (0, 0, 1), (0, 1, 0), (side, 0, 0), 0.9, i), glow=1.4)
    w.props.update({"from": -3.0, "to": end})


def build_spear(w, f):
    shaft = lathe([(0.7, 15.6), (0.8, 15), (0.82, 0), (0.85, -39)], sides=10)
    w.add("grip", "grip", shaft)
    # A butt cap, so the far end is finished.
    w.add("fitting", "fitting", lathe([(0, 17.2), (0.6, 17), (1.0, 16.2), (0.95, 14.6), (0.8, 14.2)], sides=10))
    # Bands down the shaft; the game shows more of them the finer the make.
    for i in range(4):
        y = 10 - i * 9
        path = [(math.cos(a) * 0.95, y, math.sin(a) * 0.95) for a in [k * math.tau / 12 for k in range(12)]]
        w.add(f"band_{i}", "fitting", sweep(path, 0.25, sides=4, hint=(0, 1, 0), closed=True))
    # The socket, with langets running up the shaft and a cord binding.
    w.add("fitting", "fitting", lathe([(0.82, -31), (1.0, -32), (1.0, -35.6), (1.45, -36.2), (1.4, -37.2), (1.1, -38.4), (1.15, -39.4), (0.6, -40.4)], sides=10))
    for side in (-1, 1):
        w.add("fitting", "fitting", plate([(-0.35, -32), (0.35, -32), (0.2, -26), (0, -25), (-0.2, -26)], 0.25, lambda a, b, c, side=side: Vector((c + side * 0.88, b, a))))
    turns = 6
    path = []
    for k in range(turns * 8 + 1):
        t = k / (turns * 8)
        a = t * turns * math.tau
        path.append((math.cos(a) * 1.06, -32.3 - t * 3.2, math.sin(a) * 1.06))
    w.add("dark", "dark", sweep(path, 0.17, sides=4, hint=(0, 1, 0), caps=False))
    top = -40
    head = f["spear"]
    H = 0.7
    if head == "leaf":
        w.add("metal", "metal", blade("leaf", 13, 4.4, top, H))
        w.add("edge", "edge", inlay("leaf", 13, 4.4, top, H))
        to = top - 13
    elif head == "pike":
        w.add("metal", "metal", blade("needle", 16, 3, top, H))
        w.add("edge", "edge", inlay("needle", 16, 3, top, H))
        to = top - 16
        # A hook to one side, curving back to a point.
        path = [(0, top - 2.2 - 3.5 * s ** 2, 0.8 + 4.6 * s) for s in [k / 10 for k in range(11)]]
        w.add("metal", "metal", sweep(path, lambda t: (0.32 * (1 - t) + 0.05, 1.0 * (1 - t) ** 0.8 + 0.06), sides=6, hint=(1, 0, 0)))
        # A red tassel under the socket.
        rnd = random.Random(7)
        for k in range(9):
            a = k * math.tau / 9
            r0 = Vector((math.cos(a) * 1.1, -35.8, math.sin(a) * 1.1 + 0.2))
            path = [r0 + Vector((math.cos(a) * 0.6 * s, 6.2 * s + rnd.uniform(-0.3, 0.3) * s, math.sin(a) * 0.6 * s + 0.9 * s * s)) for s in [j / 4 for j in range(5)]]
            w.add("cloth", "cloth", sweep(path, lambda t: 0.28 - 0.12 * t, sides=4))
    elif head == "glaive":
        w.add("metal", "metal", blade("curved", 19, 4.6, top, H))
        w.add("edge", "edge", inlay("curved", 19, 4.6, top, H))
        # A back spike on the glaive's spine.
        w.add("metal", "metal", sweep([(0, top - 3, 1.6), (0, top - 4, 3.6), (0, top - 6, 4.6)], lambda t: (0.3 * (1 - t) + 0.04, 0.8 * (1 - t) + 0.05), sides=6))
        to = top - 19
    elif head == "fork":
        w.add("metal", "metal", blade("needle", 15, 3, top, H))
        w.add("edge", "edge", inlay("needle", 15, 3, top, H))
        to = top - 15
        for side in (-1, 1):
            b = blade("serrate", 8, 2, 0, 0.5).rot("x", side * -0.55).move(0, top - 1, side * 2.2)
            e = inlay("serrate", 8, 2, 0, 0.5).rot("x", side * -0.55).move(0, top - 1, side * 2.2)
            w.add("metal", "metal", b)
            w.add("edge", "edge", e)
        # The bar that carries the prongs.
        w.add("fitting", "fitting", sweep([(0, top - 0.2, -2.6), (0, top - 1.2, 0), (0, top - 0.2, 2.6)], 0.55, sides=6))
    elif head == "crescent":
        w.add("metal", "metal", blade("leaf", 12, 3.4, top - 2, H))
        w.add("edge", "edge", inlay("leaf", 12, 3.4, top - 2, H))
        to = top - 14
        # A crescent moon cupping a sun.
        R, W = 6.0, 2.3
        pts_out, pts_in = [], []
        for k in range(25):
            th = -0.06 * PI + 1.12 * PI * k / 24
            wd = W * math.sin(PI * k / 24) ** 0.8 + 0.08
            pts_out.append(((R + wd / 2) * math.cos(th), -(R + wd / 2) * math.sin(th)))
            pts_in.append(((R - wd / 2) * math.cos(th), -(R - wd / 2) * math.sin(th)))
        moon = plate(pts_out + list(reversed(pts_in)), 0.9, lambda a, b, c: Vector((c, top - 1 + b, a)))
        w.add("metal", "metal", moon)
        sun = lathe([(0, 0.45), (1.6, 0.45), (2.0, 0.15), (2.0, -0.15), (1.6, -0.45), (0, -0.45)], sides=16).rot("z", PI / 2).move(0, top - 1, 0)
        w.add("sun", "glow", sun, glow=1.5)
        for k in range(8):
            a = k * math.tau / 8
            ray = plate([(-0.3, 0), (0.3, 0), (0, 1.3)], 0.3, lambda u, v, c, a=a: Vector((c, top - 1 + math.cos(a) * (2.1 + v) - math.sin(a) * u, math.sin(a) * (2.1 + v) + math.cos(a) * u)))
            w.add("sun", "glow", ray, glow=1.5)
    else:
        # Three blades: the middle long, the outer two swept wide.
        w.add("metal", "metal", blade("leaf", 15, 3.6, top, H))
        w.add("edge", "edge", inlay("leaf", 15, 3.6, top, H))
        to = top - 15
        for side in (-1, 1):
            b = blade("fang", 10, 2.6, 0, 0.55)
            e = inlay("fang", 10, 2.6, 0, 0.55)
            for m in (b, e):
                if side > 0:
                    m.mirror_z()
                m.rot("x", side * -0.4).move(0, top, side * 2.6)
            w.add("metal", "metal", b)
            w.add("edge", "edge", e)
        w.add("fitting", "fitting", sweep([(0, top + 0.6, -3.0), (0, top - 0.6, 0), (0, top + 0.6, 3.0)], (0.6, 0.8), sides=6))
    w.add("gem", "gem", gem_mesh(1.0, (1.4, -38, 0), axis="x"))
    n = f.get("runes", 0)
    for i in range(n):
        y = -18 + (-36 + 18) * (i + 0.5) / n
        for side in (-1, 1):
            w.add(f"rune_{i}", "glow", rune((side * 0.9, y, 0), (0, 0, 1), (0, 1, 0), (side, 0, 0), 0.9, i), glow=1.4)
    w.props.update({"from": -38.0, "to": float(to)})


BOW_R = {"simple": 11, "long": 13, "recurve": 12, "wing": 12, "sun": 12}


def build_bow(w, f):
    kind = f["limb"]
    R = BOW_R[kind]
    w.group("limbs", (0, 0, 0))
    for side in (1, -1):
        steps = 18
        path = [(R * math.cos(side * PI / 2 * k / steps), R * math.sin(side * PI / 2 * k / steps), 0) for k in range(steps + 1)]
        hints = [(math.cos(side * PI / 2 * k / steps), math.sin(side * PI / 2 * k / steps), 0) for k in range(steps + 1)]
        if kind == "recurve":
            # Tips that curl back the other way.
            for k in range(1, 9):
                a = PI / 2 * k / 8
                path.append((-2.6 + 2.6 * math.cos(a), side * (R + 2.6 * math.sin(a)), 0))
                hints.append((-math.cos(a), -side * math.sin(a), 0))
        thin = 0.75 if kind == "long" else 1.0
        w.add("limb", "limb", sweep(path, lambda t: ((0.62 - 0.3 * t) * thin, (1.0 - 0.5 * t) * thin), sides=8, hint=lambda i, hints=hints: hints[i]), group="limbs")
        tip = Vector(path[-1])
        # A horn nock at each tip, where the string is tied.
        w.add("fitting", "fitting", ico(0.55, tuple(tip), subdiv=1), group="limbs")
        if kind == "long":
            w.add("fitting", "fitting", sweep([tuple(tip), tuple(tip + Vector((0.6, side * 1.6, 0)))], lambda t: 0.45 * (1 - t) + 0.05, sides=6), group="limbs")
        if kind == "wing":
            # Feathers fanned off the back of each limb.
            for i in range(5):
                a = side * (i + 1) * PI / 12
                fx, fy = math.cos(a) * R, math.sin(a) * R
                rot = a + side * 0.4
                L = 5.5 - i * 0.5

                def fr(u, v, c, fx=fx, fy=fy, rot=rot):
                    return Vector((fx + 0.5 + math.cos(rot) * u - math.sin(rot) * v, fy + math.sin(rot) * u + math.cos(rot) * v, c))
                w.add(f"feather_{i}", "glow", plate(leaf_outline(L, 1.5, 10, 0.3), 0.22, fr), group="limbs", glow=0.45, phase=i)
        elif kind == "sun":
            # Rays from each tip.
            for i in range(3):
                ang = (PI / 2 - 0.35 * i) if side > 0 else (-PI / 2 + 0.35 * i)
                L = 3.5 + i
                base = Vector((0.6 + i * 0.9, side * (R + 0.3), 0))

                def fr(u, v, c, base=base, ang=ang):
                    return base + Vector((math.cos(ang) * v - math.sin(ang) * u, math.sin(ang) * v + math.cos(ang) * u, c))
                w.add(f"ray_{i}", "glow", plate([(-0.4, 0), (0.4, 0), (0, L)], 0.35, fr), group="limbs", glow=1.2, phase=i)
        n = f.get("runes", 0)
        for i in range(n):
            a = side * (0.35 + i * 0.4)
            rad = Vector((math.cos(a), math.sin(a), 0))
            tan = Vector((-math.sin(a), math.cos(a), 0))
            w.add(f"rune_{i}", "glow", rune(tuple(rad * (R + 0.62)), (0, 0, 1), tuple(tan), tuple(rad), 0.8, i), group="limbs", glow=1.3)
    if kind == "sun":
        # A halo behind the grip.
        path = [(R + 1, 5 * math.cos(a), 5 * math.sin(a)) for a in [k * math.tau / 28 for k in range(28)]]
        w.add("halo", "glow", sweep(path, 0.35, sides=6, hint=(1, 0, 0), closed=True), glow=1.4)
    # The riser: a wrapped grip between two carved fittings, and an arrow shelf.
    w.add("fitting", "fitting", lathe([(0.7, 4.4), (1.1, 3.6), (1.05, 2.6), (0.95, 2.3)], sides=8, centre=(R, 0)))
    w.add("fitting", "fitting", lathe([(0.95, -2.3), (1.05, -2.6), (1.1, -3.6), (0.7, -4.4)], sides=8, centre=(R, 0)))
    w.add("grip", "grip", lathe([(0.95, 2.4), (1.0, 0), (0.95, -2.4)], sides=8, centre=(R, 0)))
    path = []
    for k in range(5 * 8 + 1):
        t = k / 40
        a = t * 5 * math.tau
        path.append((R + math.cos(a) * 1.0, 2.1 - t * 4.2, math.sin(a) * 1.0))
    w.add("grip", "grip", sweep(path, 0.15, sides=4, hint=(0, 1, 0), caps=False))
    w.add("fitting", "fitting", box(0.8, 0.5, 0.9, (R - 0.9, 2.6, 0)))
    w.add("gem", "gem", gem_mesh(1.0, (R + 1.2, 3.2, 0), axis="x"))
    w.props.update({"from": 8.0, "to": -8.0, "R": float(R)})


def staff_runes(w, n, y0, y1, radius):
    for i in range(n):
        y = y0 + (y1 - y0) * (i + 0.5) / n
        r = radius(y) + 0.1
        for side in (-1, 1):
            w.add(f"rune_{i}", "glow", rune((side * r, y, 0), (0, 0, 1), (0, 1, 0), (side, 0, 0), 0.9, i), glow=1.4)


def build_staff(w, f):
    head = f["staff"]
    length = 40 if head == "ring" else 50
    end = 15 - length
    top = end - 2

    def radius(y):
        return 0.8 + 0.25 * (15 - y) / length

    if head == "gnarl":
        # Bent wood, each stretch a little off true, with knots.
        rnd = random.Random(3)
        path, rads = [], []
        for k in range(31):
            t = k / 30
            path.append((0.35 * math.sin(t * 9.1) + rnd.uniform(-0.08, 0.08), 15.6 - t * (length + 1), 0.25 * math.sin(t * 6.3 + 1)))
            rads.append(0.92 + 0.12 * math.sin(t * 23) + (0.18 if k % 7 == 3 else 0))
        w.add("grip", "grip", sweep(path, lambda t: rads[min(30, int(round(t * 30)))], sides=8, hint=(0, 0, 1)))
        # Roots twisting up round the core, from the end of the staff.
        for j in range(5):
            a0 = j * math.tau / 5
            pts = []
            for k in range(13):
                t = k / 12
                a = a0 + t * 1.6
                rr = 0.7 + 2.5 * math.sin(PI * t) ** 0.8
                pts.append((math.cos(a) * rr, end + 1.5 - t * 6.2, math.sin(a) * rr))
            w.add("grip", "grip", sweep(pts, lambda t: 0.6 - 0.42 * t, sides=6, hint=(0, 1, 0)))
        for i in range(3):
            a = i * math.tau / 3 + 0.4

            def fr(u, v, c, a=a):
                # A leaf leaning out and up from the head.
                d = Vector((math.cos(a), 0, math.sin(a)))
                along = (d * math.cos(0.7) + Vector((0, 1, 0)) * math.sin(0.7)).normalized()
                across = Vector((-math.sin(a), 0, math.cos(a)))
                normal = along.cross(across)
                return Vector((0, end + 1, 0)) + d * 1.5 + along * u + across * v + normal * c
            w.add("leaf", "leaf", plate(leaf_outline(4.2, 2.0, 8), 0.15, fr))
        w.add("orb", "orb", ico(1.8, (0, top - 1, 0), subdiv=2), origin=(0, top - 1, 0), glow=1.6)
        w.props.update({"from": float(end - 1), "to": float(end - 9)})
    else:
        w.add("grip", "grip", lathe([(0.8, 15), (0.95, -15), (1.05, end)], sides=10))
        w.add("fitting", "fitting", lathe([(0, 17), (0.7, 16.8), (1.0, 16), (0.95, 14.6), (0.78, 14.3)], sides=10))
        for y in (2, -8):
            w.add("fitting", "fitting", lathe([(0.95, y + 0.5), (1.15, y + 0.2), (1.15, y - 0.2), (0.95, y - 0.5)], sides=10))
        # A collar where the head is set.
        w.add("fitting", "fitting", lathe([(1.0, end + 2.2), (1.3, end + 1.4), (1.4, end + 0.3), (1.0, end - 0.4)], sides=10))
        if head == "ring":
            path = [(4 * math.cos(a), top - 2 + 4 * math.sin(a), 0) for a in [k * math.tau / 32 for k in range(32)]]
            w.add("fitting", "fitting", sweep(path, (0.5, 0.65), sides=8, hint=lambda i: (math.cos(i * math.tau / 32), math.sin(i * math.tau / 32), 0), closed=True))
            for a in (PI, 0, -PI / 2):
                w.add("fitting", "fitting", sweep([(math.cos(a) * 3.6, top - 2 + math.sin(a) * 3.6, 0), (math.cos(a) * 2.1, top - 2 + math.sin(a) * 2.1, 0)], lambda t: 0.25 - 0.1 * t, sides=5))
            for a in (PI / 4, 3 * PI / 4, -PI / 4, -3 * PI / 4):
                w.add("fitting", "fitting", ico(0.55, (4 * math.cos(a), top - 2 + 4 * math.sin(a), 0), subdiv=0))
            w.add("orb", "orb", ico(2, (0, top - 2, 0), subdiv=2), origin=(0, top - 2, 0), glow=1.6)
            w.props.update({"from": float(end - 1), "to": float(end - 9)})
        elif head == "brazier":
            w.add("fitting", "fitting", lathe([(1.0, end), (2.2, end - 1.2), (2.6, end - 2.0), (2.2, end - 2.4), (0.8, end - 1.4)], sides=12))
            for i in range(5):
                a = i * math.tau / 5
                pts = []
                for k in range(9):
                    t = k / 8
                    rr = 2.3 + 1.6 * math.sin(PI * t * 0.8) - 0.6 * t * t
                    pts.append((math.cos(a) * rr, end - 1.8 - t * 8.2, math.sin(a) * rr))
                w.add("fitting", "fitting", sweep(pts, lambda t: 0.32 - 0.18 * t, sides=5))
                w.add("fitting", "fitting", ico(0.35, pts[-1], subdiv=0))
            w.add("orb", "orb", ico(2.2, (0, top - 3, 0), subdiv=2), origin=(0, top - 3, 0), glow=1.8)
            w.props.update({"from": float(end - 1), "to": float(end - 9), "flame": float(top - 6)})
        elif head == "crescent":
            # A crescent moon opening toward the far end, cradling a star.
            c, R, W = top - 4, 5.0, 2.0
            pts_out, pts_in = [], []
            for k in range(29):
                ph = -0.72 * PI + 1.44 * PI * k / 28
                wd = W * math.sin(PI * k / 28) ** 0.7 + 0.08
                pts_out.append(((R + wd / 2) * math.sin(ph), (R + wd / 2) * math.cos(ph)))
                pts_in.append(((R - wd / 2) * math.sin(ph), (R - wd / 2) * math.cos(ph)))
            w.add("fitting", "fitting", plate(pts_out + list(reversed(pts_in)), 1.1, lambda a, b, cc: Vector((cc, c + b, a))))
            star = Mesh()
            # Shaped in the geometry, since the hand swells the core as it casts.
            star.merge(lathe([(0, 3.6), (1.5, 0), (0, -3.6)], sides=4, phase=PI / 4))
            star.merge(lathe([(0, 3.0), (1.0, 0), (0, -3.0)], sides=4).rot("x", PI / 2))
            star.merge(lathe([(0, 2.2), (0.9, 0), (0, -2.2)], sides=4).rot("z", PI / 2))
            w.add("orb", "orb", star.move(0, c, 0), origin=(0, c, 0), glow=2.0)
            w.props.update({"from": float(end - 1), "to": float(end - 9)})
        elif head == "lantern":
            # A shepherd's crook, and a lantern hanging from its tip that sways.
            path = [(0, end + 4 * math.sin(a) - 0.0, 4 - 4 * math.cos(a)) for a in [k * PI / 16 for k in range(17)]]
            w.add("grip", "grip", sweep(path, lambda t: 1.0 - 0.25 * t, sides=8, hint=(1, 0, 0)))
            w.add("fitting", "fitting", ico(0.75, (0, end, 8), subdiv=1))
            hang = Vector((0, end, 8))
            w.group("lantern", tuple(hang))
            L = lambda y: tuple(hang + Vector((0, y, 0)))  # noqa: E731
            for k in range(3):
                link = [(0.35 * math.cos(a) if k % 2 else 0, -0.5 - k + 0.45 * math.sin(a), 0 if k % 2 else 0.35 * math.cos(a)) for a in [j * math.tau / 10 for j in range(10)]]
                link = [tuple(hang + Vector(p)) for p in link]
                w.add("fitting", "fitting", sweep(link, 0.12, sides=4, hint=(0, 0, 1) if k % 2 else (1, 0, 0), closed=True), group="lantern")
            w.add("fitting", "fitting", lathe([(0, -2.6), (0.6, -2.7), (2.6, -4.0), (2.4, -4.4), (1.9, -4.2)], sides=6, phase=PI / 6).move(*L(0)), group="lantern")
            w.add("fitting", "fitting", lathe([(1.9, -8.8), (2.3, -9.0), (2.3, -9.6), (1.4, -10.0), (0, -10.1)], sides=6, phase=PI / 6).move(*L(0)), group="lantern")
            for k in range(6):
                a = k * math.tau / 6 + PI / 6
                w.add("fitting", "fitting", sweep([tuple(hang + Vector((math.cos(a) * 2.0, -4.2, math.sin(a) * 2.0))), tuple(hang + Vector((math.cos(a) * 2.0, -8.8, math.sin(a) * 2.0)))], 0.16, sides=4), group="lantern")
            w.add("glass", "glass", lathe([(1.85, -4.1), (1.85, -8.9)], sides=6, phase=PI / 6).move(*L(0)), group="lantern")
            w.add("orb", "orb", ico(1.4, L(-6.5), subdiv=2), group="lantern", origin=L(-6.5), glow=2.2)
            w.props.update({"from": float(end - 2), "to": float(end - 12)})
        else:
            # The Blank Quill: a great feather, and a nib of ink with a white slit of light.
            for side in (-1, 1):
                pts = []
                n = 24
                for k in range(n + 1):
                    t = k / n
                    wd = 3.8 * math.sin(PI * min(1.0, t * 1.08)) ** 0.6 * (0.8 if side < 0 else 1)
                    if k % 4 == 2 and 0.1 < t < 0.9:
                        wd *= 0.78
                    pts.append((t, wd))
                outline_pts = [(t, 0) for t, _ in pts] + [(t, wd) for t, wd in reversed(pts)]

                def fr(u, v, c, side=side):
                    # u from the vane's root (toward the hand) to its tip; v out from the shaft.
                    y = end + 22 - u * 24
                    z = side * (0.95 + v) - side * 0.6 * u * u
                    # The vane bows a little out of its plane, as a real one does.
                    return Vector((c + 0.15 * v * v, y, z))
                w.add("vane", "vane", plate(outline_pts, 0.15, fr))
            nib = lathe([(0, top + 2.4), (1.4, top + 2.2), (1.7, top + 1.0), (1.4, top - 2.0), (0.8, top - 5.0), (0.05, top - 7.6)], sides=8)
            nib.map(lambda p: Vector((p.x * 0.6, p.y, p.z)))
            w.add("dark", "dark", nib)
            # The vent hole at the head of the slit.
            w.add("dark", "dark", lathe([(0.35, 0.4), (0.5, 0), (0.35, -0.4)], sides=8).rot("z", PI / 2).move(0.95, top - 0.3, 0))
            w.add("orb", "orb", box(0.3, 6, 0.5, (1.05, top - 3, 0)), origin=(1.05, top - 3, 0), glow=2.2)
            w.props.update({"from": float(end - 1), "to": float(end - 9)})
    n = f.get("runes", 0)
    if head == "lantern":
        staff_runes(w, n, 0, -25, radius)
    else:
        staff_runes(w, n, 0, end + 4, radius)
    w.add("gem", "gem", gem_mesh(1.0, (radius(end + 3) + 0.3, end + 3, 0), axis="x"))


BUILDERS = {"dagger": build_blade, "sword": build_blade, "spear": build_spear, "bow": build_bow, "staff": build_staff}


# --- Into Blender -------------------------------------------------------------


def _materials():
    """One material per role. The game replaces most; these colours are for previews."""
    return {
        "metal": material("metal", 0xb4c0d2, 0.3, 0.9),
        "grip": material("grip", 0x4a3020, 0.85),
        "fitting": material("fitting", 0x8a8f9c, 0.4, 0.9),
        "limb": material("limb", 0x7a5a3a, 0.8),
        "edge": material("edge", 0x5ee6ff, 0.3, 0.2, 0x5ee6ff, 2.0),
        "gem": material("gem", 0x9fd8ff, 0.1, 0.1, 0x9fd8ff, 3.0),
        "glow": material("glow", 0x9fd8ff, 0.3, 0.0, 0x9fd8ff, 3.0),
        "orb": material("orb", 0xc8e0ff, 0.2, 0.0, 0xc8e0ff, 4.0),
        "leaf": material("leaf", 0x4a8a3a, 0.8),
        "cloth": material("cloth", 0xa02020, 0.9),
        "glass": material("glass", 0xbfefff, 0.05),
        "vane": material("vane", 0xf4f4f8, 0.6),
        "dark": material("dark", 0x0a0a10, 0.2, 0.8),
    }


def _object(name, mesh, mat, offset):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [bm.verts.new(T(p - offset)) for p in mesh.v]
    for face in mesh.f:
        try:
            bm.faces.new([verts[i] for i in face])
        except ValueError:
            pass  # the same face twice: keep the first
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    # Keen edges and facets stay sharp; curved surfaces stay smooth.
    me.set_sharp_from_angle(angle=math.radians(38))
    me.materials.append(mat)
    return lib.link(bpy.data.objects.new(name, me))


def _realise(w, mats, at):
    root = lib.link(bpy.data.objects.new(w.wid, None))
    root.location = at
    for k, v in w.props.items():
        root[k] = v
    nodes = {None: (root, Vector((0, 0, 0)))}
    for name, origin in w.groups.items():
        g = lib.link(bpy.data.objects.new(f"{w.wid}_{name}", None))
        g.parent = root
        g.location = T(origin)
        nodes[name] = (g, origin)
    for (group, key), part in sorted(w.parts.items(), key=lambda kv: (kv[0][0] or "", kv[0][1])):
        parent, gorigin = nodes[group]
        origin = part["origin"] if part["origin"] is not None else gorigin
        name = f"{w.wid}_{group}_{key}" if group else f"{w.wid}_{key}"
        o = _object(name, part["mesh"], mats[part["mat"]], origin)
        o.parent = parent
        o.location = T(origin - gorigin)
        for k, v in part["props"].items():
            o[k] = float(v)
    return root


def build_weapons():
    mats = _materials()
    for n, (wid, f) in enumerate(FORMS.items()):
        w = Weapon(wid)
        BUILDERS[f["type"]](w, f)
        # Laid out in a row apart from one another for previews; the game brings each home.
        _realise(w, mats, Vector((n % 11 * 30, 0, -(n // 11) * 80)))
