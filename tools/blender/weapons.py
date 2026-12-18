"""
The 33 named weapons, built in Blender into one file, weapons.glb, one named
object per weapon id (the ids of FORMS in src/render/weapons.ts).

Each weapon is modelled in game units and in the game's own frame, exactly
where the code-built weapon stands: hanging down from the grip at the origin,
working end toward three.js -Y, the flat of a blade facing +-X, for a figure
46 units tall. Everything here is written in three.js coordinates and turned
into Blender's (Z up) only when a mesh is made, so the numbers read the same
as weapons.ts.

Blades are lofted from their outline with a real cross-section: a keen edge
on a narrow secondary bevel, a primary bevel up to a flat or a ridge, a
fuller cut down the middle, a squared ricasso where the blade meets the
guard, and a thick spine on single-edged blades. Guards and pommels are
built in layers (a block, quillons or horns, langets over the blade, finials,
bezels round the gems), grips are bound in a criss-cross cord, runes are
glyphs set into dark cartouches, bow limbs are laminated with nocked horn
tips, and staff heads hold faceted crystals in cages.

Materials are named for the part's role, so the game can re-skin each weapon
for its rarity and element:

    metal     the blade or head (the weapon's "stuff" at its rarity)
    hone      the honed strip along a cutting edge: the metal below rare,
              lit in the edge's colour from rare up (fainter than the inlay)
    grip      the grip, shaft or wood (the form's grip colour)
    fitting   guards, pommels, bands, sockets
    limb      a bow's limbs: wood below rare, metal from rare up
    edge      the inlay down a blade: dark steel below rare, lit from rare up
    gem       the gem every weapon carries
    glow      runes and parts that always glow (a mesh's "glow" property is
              its strength, "phase" when it lights in turn; runes are named
              <id>_rune_<i> and take <i> as their phase)
    orb       a staff's core, which the hand turns and swells
    leaf, cloth, glass, vane, dark, bone, page   fixed colours, kept as they are

Each weapon's root carries custom properties, exported as glTF extras:
`from` and `to` (where along y an element's decoration runs), `R` for a bow
(the radius its string and arrow are fitted to) and `flame` for the brazier.
A bow's limbs sit under a node <id>_limbs (bent on x when drawn), the
lantern under <id>_lantern (it sways), and a spear's bands are <id>_band_<i>
(the game shows more of them the finer the make).

A mythic's showpieces sit under nodes of their own, marked `mythic` (shown
only at mythic rarity) and moved by the game by what else they carry:
`orbit_r`, `orbit_speed`, `orbit_y`, `orbit_phase` (circling the weapon's
length), `spin` and `tilt` (a ring turning about its own centre), or `bob`
and `bob_speed` (a fragment floating in place). Each such node's own parts
are built round its origin, so moving the node moves them whole.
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
    "ashen_wake": dict(type="dagger", blade="fang", len=15, width=3.2, guard="crescent", pommel="spike", runes=4, extra="ashes"),
    # Swords
    "militia_sword": dict(type="sword", blade="straight", len=28, width=3.2, guard="bar", pommel="ball"),
    "falchion": dict(type="sword", blade="curved", len=27, width=3.8, guard="bar", pommel="ring"),
    "gatecleaver": dict(type="sword", blade="cleaver", len=28, width=4, guard="disc", pommel="spike", runes=4),
    "dusk_blade": dict(type="sword", blade="leaf", len=30, width=3.6, guard="crescent", pommel="gem", runes=3),
    "oathkeeper": dict(type="sword", blade="broad", len=32, width=3.8, guard="wing", pommel="gem", runes=5),
    "twin_fang": dict(type="sword", blade="fang", len=29, width=2.8, guard="wing", pommel="spike", twin=True, runes=4, extra="fangs"),
    # Spears
    "ash_spear": dict(type="spear", spear="leaf"),
    "pike": dict(type="spear", spear="pike"),
    "glaive": dict(type="spear", spear="glaive", runes=3),
    "stormlance": dict(type="spear", spear="fork", runes=4),
    "horizon": dict(type="spear", spear="crescent", runes=4),
    "trials_end": dict(type="spear", spear="trident", runes=5, extra="rings"),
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
    "blank_quill": dict(type="staff", staff="quill", runes=4, extra="pages"),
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

    def scale(self, x=1.0, y=1.0, z=1.0):
        return self.map(lambda p: Vector((p.x * x, p.y * y, p.z * z)), flips=(x * y * z) < 0)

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

    def mirror_x(self):
        return self.map(lambda p: Vector((-p.x, p.y, p.z)), flips=True)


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


def bevel_plate(outline, thick, frame, bevel):
    """
    A flat shape with its faces chamfered: the faces are the outline drawn in
    by `bevel`, sloping out to the full outline at the middle of its edge.
    """
    n = len(outline)
    cx = sum(a for a, _ in outline) / n
    cy = sum(b for _, b in outline) / n

    def inset(a, b):
        d = Vector((a - cx, b - cy))
        k = max(0.0, d.length - bevel) / max(d.length, 1e-6)
        return cx + d.x * k, cy + d.y * k
    inner = [inset(a, b) for a, b in outline]
    rings = [[frame(a, b, thick / 2) for a, b in inner], [frame(a, b, thick / 4) for a, b in outline], [frame(a, b, -thick / 4) for a, b in outline], [frame(a, b, -thick / 2) for a, b in inner]]
    return grid(rings, cap0=True, cap1=True)


def box(sx, sy, sz, at=(0, 0, 0)):
    x, y, z = sx / 2, sy / 2, sz / 2
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return Mesh(v, f).move(*at)


def chamfer_box(sx, sy, sz, at=(0, 0, 0), cut=0.25):
    """A block with its long edges cut off: an octagon in y-z, `sx` thick along x."""
    y, z, c = sy / 2, sz / 2, min(cut, sy / 2.5, sz / 2.5)
    outline = [(-z + c, -y), (z - c, -y), (z, -y + c), (z, y - c), (z - c, y), (-z + c, y), (-z, y - c), (-z, -y + c)]
    p = Vector(at)
    return bevel_plate(outline, sx, lambda a, b, cc: Vector((cc, b, a)) + p, min(c, sx / 3))


def ico(r, at=(0, 0, 0), subdiv=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=r)
    m = Mesh([Vector((v.co.x, v.co.y, v.co.z)) for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces])
    bm.free()
    return m.move(*at)


def shard(r, at=(0, 0, 0), seed=0, stretch=1.0):
    """A jagged fragment: an icosahedron knocked out of true and drawn out along y."""
    m = ico(r, (0, 0, 0), subdiv=0)
    rnd = random.Random(seed)
    m.map(lambda p: Vector((p.x * rnd.uniform(0.55, 1.15), p.y * stretch * rnd.uniform(0.8, 1.3), p.z * rnd.uniform(0.55, 1.15))))
    return m.move(*at)


def gem_mesh(r, at=(0, 0, 0), axis="y"):
    """A brilliant-cut gem: a table, crown facets, a girdle and a pointed pavilion."""
    m = lathe([(0, 0.6 * r), (0.5 * r, 0.6 * r), (0.82 * r, 0.38 * r), (r, 0.1 * r), (r, -0.04 * r), (0.55 * r, -0.62 * r), (0, -1.15 * r)], sides=8, phase=PI / 8)
    if axis == "x":
        m.rot("z", -PI / 2)
    return m.move(*at)


def crystal(r, h, at=(0, 0, 0), sides=6, phase=0.0):
    """A long faceted crystal, pointed at both ends: the core of a staff."""
    m = lathe([(0, h), (r * 0.7, h * 0.55), (r, h * 0.3), (r, -h * 0.3), (r * 0.7, -h * 0.55), (0, -h)], sides=sides, phase=phase)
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


def helix(r, y0, y1, turns, cord, sides=4, sense=1, off=0.0):
    """A cord wound round the y axis from y0 to y1."""
    path = []
    steps = max(8, int(turns * 8))
    for k in range(steps + 1):
        t = k / steps
        a = off + sense * t * turns * math.tau
        path.append((math.cos(a) * r, y0 + t * (y1 - y0), math.sin(a) * r))
    return sweep(path, cord, sides=sides, hint=(0, 1, 0), caps=False)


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
# with a fuller, and the inlay lies in the fuller. Single-edged blades keep a
# thick squared spine on their left (s = 0) and are sharp only on the right.
RIDGED = {"leaf", "needle"}
SINGLE = {"curved", "cleaver", "fang"}
# Across the blade, from its left edge (0) to its right (1): dense at the edges
# for the secondary bevel and round the fuller's walls.
ACROSS = [0, 0.02, 0.045, 0.3, 0.38, 0.44, 0.5, 0.56, 0.62, 0.7, 0.955, 0.98, 1]
# How far down the blade (as a fraction) the squared, unsharpened ricasso runs.
RICASSO = 0.07


def _fuller(t):
    """How deep the fuller is cut, `t` along the blade: it fades in and out."""
    a, b = RICASSO + 0.03, 0.78
    if t < a or t > b:
        return 0.0
    return min(1.0, (t - a) / 0.05, (b - t) / 0.12)


def _half(kind, s, t, ht):
    """Half the blade's thickness `s` of the way across it, `t` along it."""
    d = min(s, 1 - s)
    spine = kind in SINGLE and s < 0.5
    if spine:
        # A squared spine with a small chamfer, thinning into the flat.
        if s < 0.03:
            h = ht * (0.55 + 0.2 * s / 0.03)
        elif s < 0.3:
            h = ht * (0.75 + 0.25 * (s - 0.03) / 0.27)
        else:
            h = ht
    elif d < 0.045:
        # The secondary bevel: the keen edge itself.
        h = ht * (0.06 + 0.26 * d / 0.045)
    elif kind in RIDGED:
        h = ht * (0.32 + 0.68 * (d - 0.045) / 0.455)
    elif d < 0.3:
        h = ht * (0.32 + 0.6 * (d - 0.045) / 0.255)
    else:
        h = ht * (0.92 + 0.08 * (d - 0.3) / 0.2)
    if not spine and t < RICASSO + 0.03:
        # The ricasso is left square: no edge until the bevel begins.
        k = max(0.0, min(1.0, (t - RICASSO) / 0.03))
        h = h * k + max(h, ht * 0.7) * (1 - k)
    if kind not in RIDGED:
        f = _fuller(t)
        g = abs(s - 0.5)
        if f > 0 and g < 0.12:
            h -= 0.34 * ht * f * (1.0 if g <= 0.06 else (0.12 - g) / 0.06)
    return h


def _ring_frame(kind, length, w, top, H, t, i):
    """One section of the blade: its middle, its two half-widths, its thickness and its height."""
    c, hl, hr = outline(kind, length, w, t, i)
    if t < RICASSO:
        # A little narrower at the ricasso, stepping out where the edge begins.
        hl *= 0.86
        hr *= 0.86
    width = hl + hr
    # Thin toward the point as the width runs out, so it ends in a point.
    ht = H * min(1.0, width / (w * 0.5))
    return c, hl, hr, width, ht, top - t * length


def _ts(kind):
    n = 30 if kind == "serrate" else 22 if kind in ("curved", "fang", "wave") else 16
    # One more section just past the ricasso, so its step is crisp.
    return sorted(set([i / n for i in range(n + 1)] + [RICASSO - 0.001, RICASSO + 0.002]))


def blade(kind, length, w, top, H):
    """
    A sharpened blade from `top` down, lofted from its outline: keen edges,
    and a ridge or a fuller down the middle. Width runs along z (as the code
    blade's does: z = -across), thickness along x.
    """
    rings = []
    for idx, t in enumerate(_ts(kind)):
        c, hl, hr, width, ht, y = _ring_frame(kind, length, w, top, H, t, idx)
        face = []
        for s in ACROSS:
            u = c - hl + s * width
            face.append(Vector((_half(kind, s, t, ht), y, -u)))
        rings.append(face + [Vector((-p.x, p.y, p.z)) for p in reversed(face[1:-1])])
    return grid(rings, cap0=True, cap1=True)


def hone(kind, length, w, top, H):
    """
    The honed strip along each cutting edge, a hair proud of the bevel: the
    game lights it from rare up, so a fine blade shows a line of light along
    its edge. A thin closed wedge, one per sharp side.
    """
    out = Mesh()
    sides = [1] if kind in SINGLE else [0, 1]
    ts = [t for t in _ts(kind) if RICASSO + 0.03 <= t <= 0.985]
    for side in sides:
        rings = []
        for idx, t in enumerate(ts):
            c, hl, hr, width, ht, y = _ring_frame(kind, length, w, top, H, t, idx)
            sgn = 1 if side else -1

            def at(s):
                ss = 1 - s if side else s
                return c - hl + ss * width
            lift = 0.03
            x2 = _half(kind, 1 - 0.045 if side else 0.045, t, ht) + lift
            x1 = _half(kind, 1 - 0.02 if side else 0.02, t, ht) + lift
            apex = -(at(0) + sgn * 0.03)
            rings.append([
                Vector((x2, y, -at(0.045))), Vector((x1, y, -at(0.02))), Vector((0.0, y, apex)),
                Vector((-x1, y, -at(0.02))), Vector((-x2, y, -at(0.045))), Vector((0.0, y, -at(0.06))),
            ])
        out.merge(grid(rings, cap0=True, cap1=True))
    return out


def inlay(kind, length, w, top, H):
    """
    The strip that runs down the blade's middle (the part that glows from rare
    up): in the fuller of a flat blade, standing on the ridge of a ridged one.
    """
    n = 28 if kind == "serrate" else 22
    rings = []
    start, span = RICASSO + 0.05, 0.7 if kind not in RIDGED else 0.82
    for i in range(n + 1):
        t = start + span * i / n
        c, hl, hr = outline(kind, length, w, t, i)
        if kind == "serrate":
            # Down the middle of the blade, not wandering with the teeth.
            hr = hl
        width0 = hl + hr
        ht = H * min(1.0, width0 / (w * 0.5))
        # Just proud of the blade's middle at this point.
        h = _half(kind, 0.5, t, ht) + 0.05 * min(1.0, width0 / (w * 0.3))
        hw = width0 * (0.05 if kind in RIDGED else 0.055)
        mid = c - hl + width0 / 2
        y = top - t * length
        rings.append([Vector((h, y, -(mid - hw))), Vector((h + 0.02, y, -mid)), Vector((h, y, -(mid + hw))), Vector((-h, y, -(mid + hw))), Vector((-h - 0.02, y, -mid)), Vector((-h, y, -(mid - hw)))])
    return grid(rings, cap0=True, cap1=True)


def centre_z(kind, length, w, top, y):
    """Where a blade's middle sits across (z) at a height, so runes follow a curve."""
    t = max(0.0, min(1.0, (top - y) / length))
    c, hl, hr = outline(kind, length, w, t, 0)
    return -(c - hl + (hl + hr) / 2) if kind != "serrate" else -c


# An original script: each glyph a few strokes in a box from (-0.5, -0.8) to (0.5, 0.8).
GLYPHS = [
    [((0, -0.7), (0, 0.7)), ((-0.4, 0.35), (0.35, -0.05))],
    [((-0.3, -0.7), (-0.3, 0.55)), ((-0.3, 0.55), (0.35, 0.15)), ((0.35, -0.7), (0.35, 0.15))],
    [((0, -0.7), (0, 0.15)), ((-0.4, 0.15), (0, 0.7)), ((0.4, 0.15), (0, 0.7))],
    [((-0.4, -0.7), (0.4, -0.1)), ((0.4, -0.1), (-0.4, 0.45)), ((0, 0.45), (0, 0.75))],
    [((0, -0.7), (0, 0.7)), ((-0.4, -0.45), (0, -0.1)), ((0.4, 0.1), (0, 0.45))],
    [((-0.4, -0.5), (0.4, -0.5)), ((0, -0.5), (0, 0.7)), ((-0.3, 0.3), (0.3, 0.3))],
]


def _stroke(a0, b0, a1, b1, wd):
    """One stroke of a glyph as an outline in its own (a, b) plane."""
    d = Vector((a1 - a0, b1 - b0))
    if d.length < 1e-6:
        d = Vector((0, 1))
    n = Vector((-d.y, d.x)).normalized() * wd / 2
    e = d.normalized() * wd / 2
    return [(a0 - n.x - e.x, b0 - n.y - e.y), (a1 - n.x + e.x, b1 - n.y + e.y), (a1 + n.x + e.x, b1 + n.y + e.y), (a0 + n.x - e.x, b0 + n.y - e.y)]


def glyph(at, frame_a, frame_b, frame_c, size=1.0, i=0):
    """One glowing glyph of the script, standing a little off a surface."""
    p = Vector(at)
    A, B, C = Vector(frame_a), Vector(frame_b), Vector(frame_c)

    def fr(a, b, c):
        return p + A * a * size + B * b * size + C * c
    m = Mesh()
    for (a0, b0), (a1, b1) in GLYPHS[i % len(GLYPHS)]:
        m.merge(plate(_stroke(a0, b0, a1, b1, 0.2), 0.1, fr))
    return m


def cartouche(at, frame_a, frame_b, frame_c, size=1.0, thick=0.08):
    """The dark plaque a glyph is set into: a long octagon with chamfered faces."""
    p = Vector(at)
    A, B, C = Vector(frame_a), Vector(frame_b), Vector(frame_c)
    a, b, k = 0.62, 1.0, 0.3
    outline_pts = [(-a + k, -b), (a - k, -b), (a, -b + k), (a, b - k), (a - k, b), (-a + k, b), (-a, b - k), (-a, -b + k)]

    def fr(u, v, c):
        return p + A * u * size + B * v * size + C * c
    return bevel_plate(outline_pts, thick, fr, 0.08)


def rune(w, i, at, frame_a, frame_b, frame_c, size=0.9, group=None, glow=1.4, plaque=True):
    """A glyph set into its plaque: the plaque dark, the glyph lit, named so it lights in turn."""
    C = Vector(frame_c)
    if plaque:
        w.add("plaque", "dark", cartouche(at, frame_a, frame_b, frame_c, size), group=group, smooth=True)
    # Lit from within, so its shading is never seen: shaded round, it costs a third of the vertices.
    w.add(f"rune_{i}", "glow", glyph(tuple(Vector(at) + C * 0.07), frame_a, frame_b, frame_c, size * 0.95, i), group=group, glow=glow, smooth=True)


# --- One weapon --------------------------------------------------------------


class Weapon:
    """The parts of one weapon, gathered by role before they become objects."""

    def __init__(self, wid):
        self.wid = wid
        self.parts = {}
        self.groups = {}
        self.props = {}

    def add(self, key, mat, mesh, group=None, origin=None, smooth=False, **props):
        """
        Gather a mesh into the part `key`. A `smooth` mesh (cords, thin tubes)
        is shaded round all over: worked out per face, its few sides would
        each split every vertex, doubling it in the file for a facet too
        small to see.
        """
        k = (group, key)
        if k not in self.parts:
            self.parts[k] = dict(mat=mat, mesh=Mesh(), smooth=Mesh(), origin=Vector(origin) if origin else None, props=props)
        self.parts[k]["smooth" if smooth else "mesh"].merge(mesh)

    def group(self, name, origin, **props):
        self.groups[name] = (Vector(origin), props)


def gem_set(w, r, at, axis="x", group=None):
    """A gem in a bezel: a collar round its girdle and four claws over its crown."""
    p = Vector(at)
    w.add("gem", "gem", gem_mesh(r, (0, 0, 0)).rot("z", -PI / 2 if axis == "x" else 0).move(*p), group=group)
    collar = lathe([(r * 0.92, -0.35 * r), (r * 1.18, -0.2 * r), (r * 1.18, 0.12 * r), (r * 1.02, 0.22 * r)], sides=12)
    prongs = Mesh()
    for k in range(4):
        a = k * math.tau / 4 + PI / 4
        prongs.merge(sweep([(math.cos(a) * r * 1.1, 0.05 * r, math.sin(a) * r * 1.1), (math.cos(a) * r * 1.0, 0.45 * r, math.sin(a) * r * 1.0), (math.cos(a) * r * 0.72, 0.62 * r, math.sin(a) * r * 0.72)], lambda t: 0.16 * r + 0.08 - 0.06 * t, sides=4))
    for m in (collar, prongs):
        if axis == "x":
            m.rot("z", -PI / 2)
        m.move(*p)
        w.add("fitting", "fitting", m, group=group, smooth=True)


def grip_wrapped(w, y0, y1, r=0.75):
    """A grip: a swelled core, a cord wound both ways into diamonds, and a ferrule at each end."""
    core = lathe([(r * 0.88, y0), (r * 0.98, y0 + 0.4), (r * 1.06, (y0 + y1) / 2), (r * 0.98, y1 - 0.4), (r * 0.88, y1)], sides=12)
    w.add("grip", "grip", core)
    turns = max(3, (y1 - y0 - 0.8) / 1.1)
    for sense in (1, -1):
        w.add("grip", "grip", helix(r * 1.03, y0 + 0.45, y1 - 0.45, turns, 0.15, sides=4, sense=sense), smooth=True)
    for y in (y0 + 0.2, y1 - 0.2):
        w.add("fitting", "fitting", lathe([(r * 0.95, y - 0.34), (r * 1.2, y - 0.22), (r * 1.26, y - 0.08), (r * 1.26, y + 0.08), (r * 1.2, y + 0.22), (r * 0.95, y + 0.34)], sides=12))


def langets(w, wide, depth=2.6):
    """Tongues of the guard reaching down over the blade's root, on both faces."""
    for side in (-1, 1):
        tongue = [(-wide * 0.22, -0.6), (wide * 0.22, -0.6), (wide * 0.16, -0.6 - depth * 0.7), (0, -0.6 - depth), (-wide * 0.16, -0.6 - depth * 0.7)]
        w.add("fitting", "fitting", bevel_plate(tongue, 0.22, lambda a, b, c, side=side: Vector((side * (0.66 + c), b, a)), 0.08))


def finial(at, r=0.55, axis=(0, 0, 1)):
    """A turned knob at the end of a quillon or horn."""
    m = lathe([(r * 0.55, -r * 0.2), (r * 0.95, 0.15 * r), (r, 0.6 * r), (r * 0.7, 1.05 * r), (r * 0.3, 1.3 * r), (0, 1.38 * r)], sides=8)
    ax = Vector(axis).normalized()
    up = Vector((0, 1, 0))
    if (ax - up).length > 1e-6:
        q = up.rotation_difference(ax)
        m.map(lambda p: q @ p)
    return m.move(*at)


def guard(w, kind, wide, gem_here):
    if kind == "none":
        # Only a collar where the tang meets the grip, ringed twice.
        w.add("fitting", "fitting", lathe([(0.8, -0.1), (1.15, -0.4), (1.2, -0.75), (0.95, -0.95), (1.1, -1.15), (1.05, -1.45), (0.6, -1.75)], sides=12))
        if gem_here:
            gem_set(w, 0.55, (1.15, -0.75, 0))
        return
    # Every guard sits on a block that grips the blade's root.
    w.add("fitting", "fitting", chamfer_box(1.7, 1.6, wide * 0.95, (0, -1, 0), 0.32))
    if kind == "bar":
        L = wide * 1.25
        # Quillons: thick at the block, thinning and dropping toward the blade, each ending in a knob.
        path = [(0, -1 - 0.8 * abs(s) ** 2, s * L) for s in [k / 8 - 1 for k in range(17)]]
        w.add("fitting", "fitting", sweep(path, lambda t: (0.42 + 0.22 * (1 - abs(2 * t - 1)), 0.55 - 0.1 * abs(2 * t - 1)), sides=8, hint=(1, 0, 0)))
        # A raised rib along the top of the quillons, in a darker steel.
        rib = [(0, -0.55 - 0.8 * abs(s) ** 2, s * L * 0.92) for s in [k / 8 - 1 for k in range(17)]]
        w.add("dark", "dark", sweep(rib, lambda t: (0.22, 0.16), sides=6, hint=(1, 0, 0)))
        for side in (-1, 1):
            w.add("fitting", "fitting", finial((0, -1.8, side * (L + 0.1)), 0.55, (0, -0.4, side)))
        langets(w, wide)
    elif kind == "disc":
        r = wide * 0.9
        w.add("fitting", "fitting", lathe([(0.6, -0.25), (r * 0.75, -0.4), (r * 0.98, -0.62), (r * 1.02, -0.85), (r * 1.02, -1.15), (r * 0.98, -1.38), (r * 0.75, -1.6), (0.6, -1.75)], sides=20))
        # A recessed dark face on either side, so the rim stands proud.
        for y in (-0.3, -1.7):
            w.add("dark", "dark", lathe([(0.7, y - 0.05), (r * 0.8, y - 0.05), (r * 0.8, y + 0.05), (0.7, y + 0.05)], sides=20))
        for k in range(10):
            a = k * math.tau / 10
            w.add("fitting", "fitting", lathe([(0.26, -0.3), (0.3, 0), (0.2, 0.25), (0, 0.32)], sides=6).rot("z", PI / 2).rot("y", -a).move(math.cos(a) * r * 1.02, -1, math.sin(a) * r * 1.02))
    elif kind == "ring":
        r = wide * 0.95
        for k2, (rr, y) in enumerate(((r, -1.2), (r * 0.72, -0.7))):
            path = [(math.cos(a) * rr, y, math.sin(a) * rr) for a in [k * math.tau / 24 for k in range(24)]]
            w.add("fitting" if k2 == 0 else "dark", "fitting" if k2 == 0 else "dark", sweep(path, 0.34 if k2 == 0 else 0.2, sides=6, hint=(0, 1, 0), closed=True))
        for k in range(4):
            a = k * math.tau / 4 + PI / 4
            w.add("fitting", "fitting", sweep([(math.cos(a) * 0.5, -1.0, math.sin(a) * 0.5), (math.cos(a) * r, -1.2, math.sin(a) * r)], lambda t: 0.24 - 0.08 * t, sides=5))
            w.add("fitting", "fitting", ico(0.38, (math.cos(a) * r, -1.2, math.sin(a) * r), subdiv=1))
        langets(w, wide, 2.0)
    elif kind == "crescent":
        # Horns that sweep down along the blade, thinning to points, over a darker inner horn.
        L = wide * 1.15
        path = [(0, -0.6 - 2.4 * s * s, s * L) for s in [k / 9 - 1 for k in range(19)]]
        w.add("fitting", "fitting", sweep(path, lambda t: (0.5 * (1 - abs(2 * t - 1)) ** 0.5 + 0.06, 0.75 * (1 - abs(2 * t - 1)) ** 0.6 + 0.05), sides=8, hint=(1, 0, 0)))
        inner = [(0, -1.0 - 1.9 * s * s, s * L * 0.8) for s in [k / 9 - 1 for k in range(19)]]
        w.add("dark", "dark", sweep(inner, lambda t: (0.62 * (1 - abs(2 * t - 1)) ** 0.5 + 0.05, 0.4 * (1 - abs(2 * t - 1)) ** 0.6 + 0.04), sides=8, hint=(1, 0, 0)))
        langets(w, wide, 2.2)
    elif kind == "wing":
        # Swept-back wings, each of three layered feathers on a spine.
        for side in (-1, 1):
            for k in range(3):
                reach = wide * (1.9 - k * 0.35)
                path = [(0.15 * k * side, -0.6 + 3.4 * s ** 1.8 - k * 0.5, side * (0.4 + reach * s)) for s in [j / 12 for j in range(13)]]
                w.add("fitting", "fitting", sweep(path, lambda t: (0.3 - 0.1 * t, 0.8 * (1 - t) ** 0.7 + 0.08), sides=6, hint=(1, 0, 0)))
        langets(w, wide, 2.0)
    if gem_here:
        gem_set(w, 0.7, (1.05, -1, 0))


def pommel(w, kind, glen):
    y = glen + 1.2
    if kind == "ball":
        w.add("fitting", "fitting", lathe([(0.62, glen - 0.6), (0.85, glen - 0.15), (0.6, glen + 0.2), (0.75, glen + 0.35), (1.05, y - 0.6), (1.18, y - 0.1), (1.1, y + 0.45), (0.75, y + 0.95), (0.45, y + 1.05), (0.4, y + 1.3), (0, y + 1.38)], sides=10, phase=PI / 10))
    elif kind == "ring":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.85, glen - 0.1), (0.7, glen + 0.15), (0.5, glen + 0.45)], sides=10))
        path = [(0, y + 0.6 + 1.2 * math.cos(a), 1.2 * math.sin(a)) for a in [k * math.tau / 22 for k in range(22)]]
        w.add("fitting", "fitting", sweep(path, (0.24, 0.42), sides=8, hint=(1, 0, 0), closed=True))
        path = [(0, y + 0.6 + 1.2 * math.cos(a), 1.2 * math.sin(a)) for a in [k * math.tau / 22 for k in range(22)]]
        w.add("dark", "dark", sweep(path, (0.3, 0.16), sides=6, hint=(1, 0, 0), closed=True))
    elif kind == "spike":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.88, glen - 0.1), (0.7, glen + 0.2), (1.05, y - 0.6), (1.0, y - 0.15), (0.55, y + 0.1), (0.62, y + 0.45), (0.3, y + 1.4), (0, y + 2.5)], sides=6, phase=PI / 6))
    elif kind == "feather":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.88, glen), (0.75, glen + 0.3), (0.55, glen + 0.6)], sides=10))
        for side in (-1, 1):
            a = side * 0.35

            def fr(u, v, c, side=side, a=a):
                # u up the feather, v across it (toward z), c out of its face (x).
                p = Vector((c, u, v))
                p = Vector((p.x, p.y * math.cos(a) - p.z * math.sin(a), p.y * math.sin(a) + p.z * math.cos(a)))
                return p + Vector((0, y - 0.6, side * 0.8))
            w.add("feather", "glow", plate(leaf_outline(4.5, 1.4, 12, 0.25), 0.22, fr), glow=0.5)
            # The feather's quill, darker, down its middle.
            w.add("dark", "dark", plate([(0, -0.07), (4.2, -0.04), (4.2, 0.04), (0, 0.07)], 0.32, fr))
    elif kind == "gem":
        w.add("fitting", "fitting", lathe([(0.6, glen - 0.6), (0.88, glen - 0.1), (0.7, glen + 0.15), (1.2, y - 0.9), (1.4, y - 0.55), (1.0, y - 0.3)], sides=12))
        for k in range(4):
            a = k * math.tau / 4 + PI / 4
            path = [(math.cos(a) * 1.25, y - 0.6, math.sin(a) * 1.25), (math.cos(a) * 1.4, y + 0.1, math.sin(a) * 1.4), (math.cos(a) * 0.75, y + 0.85, math.sin(a) * 0.75)]
            w.add("fitting", "fitting", sweep(path, lambda t: 0.24 - 0.13 * t, sides=4))
        w.add("gem", "gem", gem_mesh(1.3, (0, y, 0)))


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
        for ln, z, flip in [(length, -wide * 0.55, False), (length * 0.92, wide * 0.55, True)]:
            parts = [("metal", blade(kind, ln, wide * 0.8, -1.5, H * 0.9)), ("edge", inlay(kind, ln, wide * 0.8, -1.5, H * 0.9)), ("hone", hone(kind, ln, wide * 0.8, -1.5, H * 0.9))]
            for role, m in parts:
                if flip:
                    m.mirror_z()
                m.move(z=z)
                w.add(role, role, m, smooth=role != "metal")
        end = -1.5 - length
    else:
        w.add("metal", "metal", blade(kind, length, wide, -1.5, H))
        w.add("edge", "edge", smooth=True, mesh=inlay(kind, length, wide, -1.5, H))
        w.add("hone", "hone", smooth=True, mesh=hone(kind, length, wide, -1.5, H))
        end = -1.5 - length
    guard(w, f["guard"], wide, f["pommel"] != "gem")
    pommel(w, f["pommel"], glen)
    n = f.get("runes", 0)
    for i in range(n):
        y = -1.5 - length * (0.16 + 0.52 * (i + 0.5) / n)
        bw, z0 = (wide * 0.8, -wide * 0.55) if f.get("twin") else (wide, 0)
        z = centre_z(kind, length, bw, -1.5, y) + z0
        t = max(0.0, min(1.0, (-1.5 - y) / length))
        c, hl, hr = outline(kind, length, bw, t, 0)
        hh = H * (0.9 if f.get("twin") else 1) * min(1.0, (hl + hr) / (bw * 0.5))
        x = _half(kind, 0.5, t, hh) + 0.06
        size = min(0.9, (hl + hr) * 0.5)
        for side in (-1, 1):
            rune(w, i, (side * x, y, z), (0, 0, 1), (0, 1, 0), (side, 0, 0), size)
    w.props.update({"from": -3.0, "to": end})
    return end


# --- Mythic showpieces --------------------------------------------------------


def mythic_ashes(w, f, end):
    """Ashen Wake: cracks of fire through the obsidian, the blade's tip broken off and floating, and cinders circling."""
    length, wide = f["len"], f["width"]
    H = 0.5 * 1.15
    # Glowing cracks wandering down each face from the guard toward the point.
    rnd = random.Random(11)
    for side in (-1, 1):
        for k in range(2):
            pts = []
            for j in range(9):
                t = 0.12 + 0.6 * j / 8
                c, hl, hr = outline("fang", length, wide, t, j)
                width = hl + hr
                s = 0.42 + (0.18 if k else -0.1) + rnd.uniform(-0.1, 0.1)
                ht = H * min(1.0, width / (wide * 0.5))
                pts.append((_half("fang", s, t, ht) + 0.04, -1.5 - t * length, -(c - hl + s * width)))
            w.add("crack", "glow", sweep([(side * p[0], p[1], p[2]) for p in pts], lambda t: (0.06, 0.16 * (1 - t) + 0.05), sides=4, hint=(1, 0, 0)), glow=1.1, phase=k)
    # Three fragments of the point, floating on past it, each on its own breath.
    for i in range(3):
        t = 1.04 + 0.1 * i
        c = wide * 1.3 * t * t
        at = Vector((0, -1.5 - t * length, -(c - 0.2)))
        w.group(f"frag_{i}", at, mythic=1, bob=0.5 + 0.2 * i, bob_speed=1.8 + 0.5 * i, bob_phase=i * 1.7)
        w.add("frag", "metal", shard(0.7 - 0.15 * i, at, seed=20 + i, stretch=1.8).rot("x", 0.4 * i - 0.3, about=at), group=f"frag_{i}")
        w.add("ember", "glow", shard(0.32 - 0.06 * i, at + Vector((0, 0.1, 0)), seed=30 + i, stretch=1.2), group=f"frag_{i}", glow=1.6, phase=i)
    # Cinders circling the blade.
    from_, to = -3.0, end
    for i in range(5):
        y = from_ + (to - from_) * (i + 0.5) / 5
        at = Vector((0, y, 0))
        w.group(f"ash_{i}", at, mythic=1, orbit_r=4 + (i % 2), orbit_speed=1.6 + i * 0.2, orbit_y=y, orbit_phase=i * 1.3)
        w.add("cinder", "dark", shard(0.75, at, seed=40 + i, stretch=1.3), group=f"ash_{i}")
        w.add("cinder_glow", "glow", shard(0.45, at + Vector((0.25, 0, 0)), seed=50 + i), group=f"ash_{i}", glow=1.5, phase=i)


def mythic_fangs(w, f, end):
    """Twin Fang: a burning heart between the blades, a ring turning round it, and three fangs circling."""
    at = Vector((0, -3.2, 0))
    w.group("heart", at, mythic=1, bob=0.25, bob_speed=2.4, bob_phase=0)
    w.add("core", "glow", crystal(0.55, 1.1, at), group="heart", glow=2.0)
    w.group("halo", at, mythic=1, spin=2.2, tilt=0.35)
    ring = Mesh()
    path = [(math.cos(a) * 1.6, math.sin(a) * 1.6, 0) for a in [k * math.tau / 24 for k in range(24)]]
    ring.merge(sweep(path, 0.12, sides=5, hint=(0, 0, 1), closed=True))
    for k in range(3):
        a = k * math.tau / 3
        ring.merge(shard(0.28, (math.cos(a) * 1.6, math.sin(a) * 1.6, 0), seed=60 + k))
    w.add("halo", "glow", ring.move(*at), group="halo", glow=1.1)
    mid = (-3.0 + end) / 2
    for i in range(3):
        y = mid + (i - 1) * 8
        p = Vector((0, y, 0))
        w.group(f"fang_{i}", p, mythic=1, orbit_r=6, orbit_speed=1.2, orbit_y=y, orbit_phase=i * math.tau / 3)
        tooth = Mesh()
        path = [(0.0, 2.0 - 4.2 * s, 0.9 * s * s) for s in [k / 8 for k in range(9)]]
        tooth.merge(sweep(path, lambda t: (0.75 * (1 - t) + 0.04, 0.45 * (1 - t) + 0.03), sides=6, hint=(0, 0, 1)))
        w.add("fang", "bone", tooth.move(*p), group=f"fang_{i}")
        w.add("fang_root", "glow", lathe([(0.5, 2.3), (0.82, 2.0), (0.7, 1.7)], sides=6).move(*p), group=f"fang_{i}", glow=1.2)


def mythic_rings(w, to):
    """Trial's End: a white core where the prongs meet, and two rings of glyphs turning round the head."""
    at = Vector((0, -41.2, 0))
    w.group("verdict", at, mythic=1, bob=0.15, bob_speed=3.0, bob_phase=0)
    w.add("core", "glow", crystal(0.7, 1.6, at, sides=4), group="verdict", glow=2.0)
    for i in range(2):
        r = 4 + i * 1.6
        c = Vector((0, to + 6 + i * 3, 0))
        w.group(f"ring_{i}", c, mythic=1, spin=(-1 if i else 1) * 1.4, tilt=0.5 + i * 0.4)
        ring = Mesh()
        path = [(math.cos(a) * r, math.sin(a) * r, 0) for a in [k * math.tau / 36 for k in range(36)]]
        ring.merge(sweep(path, (0.16, 0.3), sides=6, hint=lambda k: (math.cos(k * math.tau / 36), math.sin(k * math.tau / 36), 0), closed=True))
        w.add("ring", "glow", ring.move(*c), group=f"ring_{i}", glow=1.0, phase=i)
        glyphs = Mesh()
        for k in range(6):
            a = k * math.tau / 6 + i * 0.5
            rad = Vector((math.cos(a), math.sin(a), 0))
            tan = Vector((-math.sin(a), math.cos(a), 0))
            glyphs.merge(glyph(tuple(c + rad * (r + 0.6)), tuple(tan), (0, 0, 1), tuple(rad), 0.75, k + i))
        w.add("ring_glyphs", "glow", glyphs, group=f"ring_{i}", glow=1.4, phase=i + 1)


def mythic_pages(w, end, top):
    """The Blank Quill: pages drifting round the nib with lines struck through them, drops of ink, and glyphs."""
    mid = (end - 1 + end - 9) / 2
    for i in range(4):
        y = mid + (3 if i % 2 else -3)
        p = Vector((0, y, 0))
        w.group(f"page_{i}", p, mythic=1, orbit_r=7, orbit_speed=0.9, orbit_y=y, orbit_phase=i * PI / 2)
        rows = 6
        rings = []
        for k in range(rows + 1):
            v = -2.1 + 4.2 * k / rows
            bend_ = 0.25 * math.sin(PI * k / rows)
            rings.append([Vector((bend_ + 0.04, v, -1.6)), Vector((bend_ + 0.06, v, 0)), Vector((bend_ + 0.04, v, 1.6)), Vector((bend_ - 0.04, v, 1.6)), Vector((bend_ - 0.04, v, -1.6))])
        w.add("page", "page", grid(rings, cap0=True, cap1=True).move(*p), group=f"page_{i}")
        lines = Mesh()
        for k in range(4):
            v = -1.4 + k * 0.9
            bend_ = 0.25 * math.sin(PI * (v + 2.1) / 4.2)
            lines.merge(box(0.18, 0.14, 2.4 if k != 2 else 1.6, (bend_, v, -0.2 if k != 2 else -0.6)))
        w.add("page_ink", "dark", lines.move(*p), group=f"page_{i}")
    for i in range(3):
        y = end - 9 + 2 + i * 2
        p = Vector((0, y, 0))
        w.group(f"ink_{i}", p, mythic=1, orbit_r=3.5, orbit_speed=-2, orbit_y=y, orbit_phase=i * 2.1)
        w.add("ink", "dark", lathe([(0, 0.9), (0.3, 0.45), (0.6, -0.1), (0.5, -0.5), (0, -0.7)], sides=8).move(*p), group=f"ink_{i}")
    for i in range(3):
        y = top + 6 + i * 5
        p = Vector((0, y, 0))
        w.group(f"word_{i}", p, mythic=1, orbit_r=5, orbit_speed=0.6, orbit_y=y, orbit_phase=i * 2.0 + 1)
        w.add("word", "glow", glyph(tuple(p), (0, 0, 1), (0, 1, 0), (1, 0, 0), 1.0, i + 2), group=f"word_{i}", glow=1.4, phase=i)


# --- Spears ------------------------------------------------------------------


def build_spear(w, f):
    shaft = lathe([(0.72, 15.6), (0.8, 15), (0.82, 0), (0.86, -31)], sides=12)
    w.add("grip", "grip", shaft)
    # A butt spike, so the far end is finished.
    w.add("fitting", "fitting", lathe([(0, 18.6), (0.35, 17.6), (0.75, 16.9), (1.05, 16.3), (0.95, 15.9), (1.05, 15.4), (0.95, 14.6), (0.8, 14.2)], sides=8, phase=PI / 8))
    # A bound hand-grip where the hand holds it.
    w.add("grip", "grip", lathe([(0.82, 3.4), (0.92, 3.1), (0.92, -3.1), (0.82, -3.4)], sides=12))
    w.add("dark", "dark", helix(0.94, -3.0, 3.0, 5, 0.13, sense=1), smooth=True)
    w.add("dark", "dark", helix(0.94, -3.0, 3.0, 5, 0.13, sense=-1), smooth=True)
    # Bands down the shaft; the game shows more of them the finer the make.
    for i in range(4):
        y = 10 - i * 9 if i else 8
        w.add(f"band_{i}", "fitting", lathe([(0.84, y - 0.5), (1.02, y - 0.35), (1.08, y), (1.02, y + 0.35), (0.84, y + 0.5)], sides=12))
    # The socket: a ridged cone, langets running up the shaft, rivets and a cord binding.
    w.add("fitting", "fitting", lathe([(0.86, -30.6), (1.0, -31), (1.02, -32), (1.18, -32.2), (1.18, -32.6), (1.0, -32.8), (1.0, -35.4), (1.5, -35.9), (1.55, -36.6), (1.3, -37.0), (1.1, -38.2), (1.22, -38.6), (1.15, -39.4), (0.6, -40.4)], sides=12))
    for side in (-1, 1):
        w.add("fitting", "fitting", bevel_plate([(-0.38, -32), (0.38, -32), (0.24, -27), (0, -25.6), (-0.24, -27)], 0.26, lambda a, b, c, side=side: Vector((c + side * 0.9, b, a)), 0.08))
        for yy in (-27.8, -30.6):
            w.add("fitting", "fitting", ico(0.2, (side * 1.04, yy, 0), subdiv=1))
    w.add("dark", "dark", helix(1.06, -32.9, -35.3, 5, 0.17), smooth=True)
    top = -40
    head = f["spear"]
    H = 0.7

    def head_blade(kind, ln, wd, at=top):
        w.add("metal", "metal", blade(kind, ln, wd, at, H))
        w.add("edge", "edge", smooth=True, mesh=inlay(kind, ln, wd, at, H))
        w.add("hone", "hone", smooth=True, mesh=hone(kind, ln, wd, at, H))
    if head == "leaf":
        head_blade("leaf", 13, 4.4)
        to = top - 13
    elif head == "pike":
        head_blade("needle", 16, 3)
        to = top - 16
        # A hook to one side, curving back to a point, and a lug on the other.
        path = [(0, top - 2.2 - 3.5 * s ** 2, 0.8 + 4.6 * s) for s in [k / 12 for k in range(13)]]
        w.add("metal", "metal", sweep(path, lambda t: (0.34 * (1 - t) + 0.05, 1.0 * (1 - t) ** 0.8 + 0.06), sides=6, hint=(1, 0, 0)))
        w.add("metal", "metal", sweep([(0, top - 1.6, -0.8), (0, top - 2.4, -2.2), (0, top - 3.4, -2.4)], lambda t: (0.3, 0.7 * (1 - t) + 0.1), sides=6, hint=(1, 0, 0)))
        # A red tassel under the socket.
        rnd = random.Random(7)
        for k in range(12):
            a = k * math.tau / 12
            r0 = Vector((math.cos(a) * 1.1, -35.8, math.sin(a) * 1.1 + 0.2))
            path = [r0 + Vector((math.cos(a) * 0.6 * s, 6.2 * s + rnd.uniform(-0.3, 0.3) * s, math.sin(a) * 0.6 * s + 0.9 * s * s)) for s in [j / 4 for j in range(5)]]
            w.add("cloth", "cloth", sweep(path, lambda t: 0.26 - 0.12 * t, sides=4))
        w.add("cloth", "cloth", lathe([(1.1, -35.2), (1.35, -35.6), (1.3, -36.2), (1.0, -36.4)], sides=12))
    elif head == "glaive":
        head_blade("curved", 19, 4.6)
        # A back spike on the glaive's spine, and a notch-cut lug below it.
        w.add("metal", "metal", sweep([(0, top - 3, 1.6), (0, top - 4, 3.6), (0, top - 6, 4.6)], lambda t: (0.3 * (1 - t) + 0.04, 0.8 * (1 - t) + 0.05), sides=6))
        w.add("metal", "metal", sweep([(0, top - 0.8, 1.0), (0, top - 1.2, 2.2), (0, top - 2.0, 2.4)], lambda t: (0.26, 0.5 * (1 - t) + 0.1), sides=6))
        to = top - 19
    elif head == "fork":
        head_blade("needle", 15, 3)
        to = top - 15
        for side in (-1, 1):
            parts = [("metal", blade("serrate", 8, 2, 0, 0.5)), ("edge", inlay("serrate", 8, 2, 0, 0.5)), ("hone", hone("serrate", 8, 2, 0, 0.5))]
            for role, m in parts:
                w.add(role, role, m.rot("x", side * -0.55).move(0, top - 1, side * 2.2), smooth=role != "metal")
        # The bar that carries the prongs, with a coil of copper where the storm runs.
        w.add("fitting", "fitting", sweep([(0, top - 0.2, -2.6), (0, top - 1.2, 0), (0, top - 0.2, 2.6)], 0.55, sides=8))
        for side in (-1, 1):
            coil = [(0.62 * math.cos(k * math.tau * 5 / 30), top - 0.5 - 0.4 * k / 30 + 0.62 * math.sin(k * math.tau * 5 / 30), side * (0.8 + 1.4 * k / 30)) for k in range(31)]
            w.add("fitting", "fitting", sweep(coil, 0.12, sides=4, hint=(0, 0, 1), caps=False), smooth=True)
    elif head == "crescent":
        head_blade("leaf", 12, 3.4, top - 2)
        to = top - 14
        # A crescent moon cupping a sun, the moon bevelled at its edges.
        R, W = 6.0, 2.3
        pts_out, pts_in = [], []
        for k in range(31):
            th = -0.06 * PI + 1.12 * PI * k / 30
            wd = W * math.sin(PI * k / 30) ** 0.8 + 0.08
            pts_out.append(((R + wd / 2) * math.cos(th), -(R + wd / 2) * math.sin(th)))
            pts_in.append(((R - wd / 2) * math.cos(th), -(R - wd / 2) * math.sin(th)))
        moon = bevel_plate(pts_out + list(reversed(pts_in)), 0.9, lambda a, b, c: Vector((c, top - 1 + b, a)), 0.05)
        w.add("metal", "metal", moon)
        sun = lathe([(0, 0.5), (1.3, 0.5), (1.7, 0.35), (2.0, 0.12), (2.0, -0.12), (1.7, -0.35), (1.3, -0.5), (0, -0.5)], sides=20).rot("z", PI / 2).move(0, top - 1, 0)
        w.add("sun", "glow", sun, glow=1.5)
        for k in range(12):
            a = k * math.tau / 12
            L = 1.6 if k % 2 == 0 else 0.9
            ray = bevel_plate([(-0.32, 0), (0.32, 0), (0, L)], 0.3, lambda u, v, c, a=a: Vector((c, top - 1 + math.cos(a) * (2.1 + v) - math.sin(a) * u, math.sin(a) * (2.1 + v) + math.cos(a) * u)), 0.06)
            w.add("sun", "glow", ray, glow=1.5)
    else:
        # Three blades: the middle long, the outer two swept wide.
        head_blade("leaf", 15, 3.6)
        to = top - 15
        for side in (-1, 1):
            parts = [("metal", blade("fang", 10, 2.6, 0, 0.55)), ("edge", inlay("fang", 10, 2.6, 0, 0.55)), ("hone", hone("fang", 10, 2.6, 0, 0.55))]
            for role, m in parts:
                if side > 0:
                    m.mirror_z()
                w.add(role, role, m.rot("x", side * -0.4).move(0, top, side * 2.6), smooth=role != "metal")
        w.add("fitting", "fitting", sweep([(0, top + 0.6, -3.2), (0, top - 0.6, 0), (0, top + 0.6, 3.2)], (0.6, 0.8), sides=8))
        for side in (-1, 1):
            w.add("fitting", "fitting", finial((0, top + 0.7, side * 3.2), 0.5, (0, 0.6, side)))
    gem_set(w, 0.9, (1.45, -37.6, 0))
    n = f.get("runes", 0)
    for i in range(n):
        y = -18 + (-29 + 18) * (i + 0.5) / n
        for side in (-1, 1):
            rune(w, i, (side * 0.9, y, 0), (0, 0, 1), (0, 1, 0), (side, 0, 0), 0.75)
    if f.get("extra") == "rings":
        mythic_rings(w, to)
    w.props.update({"from": -38.0, "to": float(to)})


# --- Bows --------------------------------------------------------------------


BOW_R = {"simple": 11, "long": 13, "recurve": 12, "wing": 12, "sun": 12}


def build_bow(w, f):
    kind = f["limb"]
    R = BOW_R[kind]
    w.group("limbs", (0, 0, 0))
    for side in (1, -1):
        steps = 22
        # The limb starts at the riser, at (R, 0), and bends round to its tip at (0, +-R).
        angles = [side * PI / 2 * k / steps for k in range(steps + 1)]
        path = [(R * math.cos(a), R * math.sin(a), 0) for a in angles]
        hints = [(math.cos(a), math.sin(a), 0) for a in angles]
        if kind == "recurve":
            # Tips that curl back the other way.
            for k in range(1, 11):
                a = PI / 2 * k / 10
                path.append((-2.6 + 2.6 * math.cos(a), side * (R + 2.6 * math.sin(a)), 0))
                hints.append((-math.cos(a), -side * math.sin(a), 0))
        thin = 0.75 if kind == "long" else 1.0
        w.add("limb", "limb", sweep(path, lambda t: ((0.6 - 0.3 * t) * thin, (1.0 - 0.5 * t) * thin), sides=8, hint=lambda i, hints=hints: hints[i]), group="limbs")
        # Laminations: a dark belly on the inside of the curve and a raised rib on the back.
        n = len(path)
        belly = [Vector(path[i]) - Vector(hints[i]) * (0.6 - 0.3 * i / (n - 1)) * thin for i in range(2, n - 2)]
        w.add("belly", "dark", sweep(belly, lambda t: (0.12, (0.7 - 0.35 * t) * thin), sides=6, hint=lambda i, hints=hints: hints[i + 2]), group="limbs")
        back = [Vector(path[i]) + Vector(hints[i]) * (0.58 - 0.3 * i / (n - 1)) * thin for i in range(2, n - 3)]
        w.add("fitting", "fitting", sweep(back, lambda t: (0.12, 0.26 * (1 - t) + 0.08), sides=6, hint=lambda i, hints=hints: hints[i + 2]), group="limbs")
        # A horn tip with a nock cut round it, where the string is tied.
        tip = Vector(path[-1])
        along = (Vector(path[-1]) - Vector(path[-2])).normalized()
        cap = [tip - along * 1.2 + along * (2.2 * k / 8) for k in range(9)]
        w.add("fitting", "fitting", sweep(cap, lambda t: 0.55 * (1 - t) ** 0.4 + 0.12 - (0.18 if 0.45 < t < 0.65 else 0), sides=8, hint=(0, 0, 1)), group="limbs")
        if kind == "long":
            w.add("fitting", "fitting", sweep([tuple(tip), tuple(tip + Vector((0.6, side * 1.6, 0)))], lambda t: 0.45 * (1 - t) + 0.05, sides=6), group="limbs")
        if kind == "wing":
            # Feathers fanned off the back of each limb, each with a dark quill.
            for i in range(6):
                a = side * (i + 1) * PI / 14
                fx, fy = math.cos(a) * R, math.sin(a) * R
                rot = a + side * 0.4
                L = 5.8 - i * 0.45

                def fr(u, v, c, fx=fx, fy=fy, rot=rot):
                    return Vector((fx + 0.5 + math.cos(rot) * u - math.sin(rot) * v, fy + math.sin(rot) * u + math.cos(rot) * v, c))
                w.add(f"feather_{i}", "glow", plate(leaf_outline(L, 1.5, 12, 0.3), 0.2, fr), group="limbs", glow=0.45, phase=i)
                w.add("quill", "dark", plate([(0, -0.06), (L * 0.9, -0.03), (L * 0.9, 0.03), (0, 0.06)], 0.3, fr), group="limbs")
        elif kind == "sun":
            # Rays from each tip.
            for i in range(3):
                ang = (PI / 2 - 0.35 * i) if side > 0 else (-PI / 2 + 0.35 * i)
                L = 3.5 + i
                base = Vector((0.6 + i * 0.9, side * (R + 0.3), 0))

                def fr(u, v, c, base=base, ang=ang):
                    return base + Vector((math.cos(ang) * v - math.sin(ang) * u, math.sin(ang) * v + math.cos(ang) * u, c))
                w.add(f"ray_{i}", "glow", bevel_plate([(-0.4, 0), (0.4, 0), (0, L)], 0.35, fr, 0.08), group="limbs", glow=1.2, phase=i)
        n = f.get("runes", 0)
        for i in range(n):
            a = side * (0.42 + i * 0.4)
            rad = Vector((math.cos(a), math.sin(a), 0))
            tan = Vector((-math.sin(a), math.cos(a), 0))
            for face in (1, -1):
                at = rad * R + Vector((0, 0, face * 0.62 * thin))
                rune(w, i, tuple(at), tuple(tan), tuple(rad), (0, 0, face), 0.6, group="limbs", glow=1.3)
    if kind == "sun":
        # A halo behind the grip, with a fine inner ring.
        path = [(R + 1, 5 * math.cos(a), 5 * math.sin(a)) for a in [k * math.tau / 36 for k in range(36)]]
        w.add("halo", "glow", sweep(path, 0.35, sides=6, hint=(1, 0, 0), closed=True), glow=1.4)
        path = [(R + 1, 3.9 * math.cos(a), 3.9 * math.sin(a)) for a in [k * math.tau / 36 for k in range(36)]]
        w.add("fitting", "fitting", sweep(path, 0.14, sides=5, hint=(1, 0, 0), closed=True))
    # The riser: a sculpted block thicker than the limbs, a wrapped grip between two carved fittings,
    # side plates and an arrow shelf.
    w.add("fitting", "fitting", lathe([(0.7, 5.0), (1.0, 4.6), (1.2, 3.8), (1.15, 3.0), (1.25, 2.7), (0.98, 2.35)], sides=10, centre=(R, 0)))
    w.add("fitting", "fitting", lathe([(0.98, -2.35), (1.25, -2.7), (1.15, -3.0), (1.2, -3.8), (1.0, -4.6), (0.7, -5.0)], sides=10, centre=(R, 0)))
    w.add("grip", "grip", lathe([(0.95, 2.4), (1.05, 0), (0.95, -2.4)], sides=10, centre=(R, 0)))
    for sense in (1, -1):
        w.add("grip", "grip", helix(1.05, 2.1, -2.1, 4, 0.13, sense=sense).move(R, 0, 0), smooth=True)
    for face in (1, -1):
        w.add("fitting", "fitting", bevel_plate([(-1.2, 3.2), (-0.6, 6.0), (0.6, 6.0), (1.2, 3.2)], 0.2, lambda a, b, c, face=face: Vector((R + a * 0.6, b, face * (1.05 + c))), 0.06))
        w.add("fitting", "fitting", bevel_plate([(-1.2, -3.2), (-0.6, -6.0), (0.6, -6.0), (1.2, -3.2)], 0.2, lambda a, b, c, face=face: Vector((R + a * 0.6, b, face * (1.05 + c))), 0.06))
    w.add("fitting", "fitting", chamfer_box(0.9, 0.55, 1.0, (R - 1.0, 2.75, 0), 0.15))
    gem_set(w, 0.9, (R + 1.25, 3.6, 0))
    w.props.update({"from": 8.0, "to": -8.0, "R": float(R)})


# --- Staves ------------------------------------------------------------------


def staff_runes(w, n, y0, y1, radius):
    for i in range(n):
        y = y0 + (y1 - y0) * (i + 0.5) / n
        r = radius(y) + 0.02
        for side in (-1, 1):
            rune(w, i, (side * r, y, 0), (0, 0, 1), (0, 1, 0), (side, 0, 0), 0.75)


def cage(w, centre, r, h, struts=4, phase=0.0, group=None):
    """Curved struts holding a crystal, from a collar above it to a knob below it."""
    for k in range(struts):
        a = phase + k * math.tau / struts
        pts = []
        for j in range(11):
            t = j / 10
            rr = 0.5 + (r - 0.5) * math.sin(PI * t) ** 0.7
            pts.append((math.cos(a) * rr, centre[1] + h - 2 * h * t, math.sin(a) * rr))
        w.add("fitting", "fitting", sweep(pts, lambda t: 0.24 - 0.06 * math.sin(PI * t), sides=5), group=group)
    w.add("fitting", "fitting", lathe([(0.6, centre[1] - h + 0.3), (0.75, centre[1] - h), (0.45, centre[1] - h - 0.4), (0, centre[1] - h - 1.2)], sides=8), group=group)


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
        for k in range(37):
            t = k / 36
            path.append((0.35 * math.sin(t * 9.1) + rnd.uniform(-0.08, 0.08), 15.6 - t * (length + 1), 0.25 * math.sin(t * 6.3 + 1)))
            rads.append(0.92 + 0.12 * math.sin(t * 23) + (0.2 if k % 8 == 3 else 0))
        w.add("grip", "grip", sweep(path, lambda t: rads[min(36, int(round(t * 36)))], sides=9, hint=(0, 0, 1)))
        # Roots twisting up round the core, from the end of the staff.
        for j in range(5):
            a0 = j * math.tau / 5
            pts = []
            for k in range(15):
                t = k / 14
                a = a0 + t * 1.6
                rr = 0.7 + 2.5 * math.sin(PI * t) ** 0.8
                pts.append((math.cos(a) * rr, end + 1.5 - t * 6.2, math.sin(a) * rr))
            w.add("grip", "grip", sweep(pts, lambda t: 0.6 - 0.42 * t, sides=6, hint=(0, 1, 0)))
        # A band of bark-cord binding the head.
        w.add("dark", "dark", helix(1.05, end + 3.5, end + 1.0, 3, 0.14), smooth=True)
        for i in range(3):
            a = i * math.tau / 3 + 0.4

            def fr(u, v, c, a=a):
                # A leaf leaning out and up from the head.
                d = Vector((math.cos(a), 0, math.sin(a)))
                along = (d * math.cos(0.7) + Vector((0, 1, 0)) * math.sin(0.7)).normalized()
                across = Vector((-math.sin(a), 0, math.cos(a)))
                normal = along.cross(across)
                return Vector((0, end + 1, 0)) + d * 1.5 + along * u + across * v + normal * (c + 0.12 * v * v)
            w.add("leaf", "leaf", plate(leaf_outline(4.2, 2.0, 10), 0.15, fr))
        w.add("orb", "orb", crystal(1.3, 2.4, (0, top - 1, 0), sides=6), origin=(0, top - 1, 0), glow=1.6)
        w.props.update({"from": float(end - 1), "to": float(end - 9)})
    else:
        w.add("grip", "grip", lathe([(0.8, 15), (0.95, -15), (1.05, end)], sides=12))
        w.add("fitting", "fitting", lathe([(0, 17.4), (0.45, 17.2), (0.8, 16.8), (1.05, 16.0), (0.95, 15.5), (1.05, 15.0), (0.95, 14.6), (0.78, 14.3)], sides=10))
        for y in (2, -8):
            w.add("fitting", "fitting", lathe([(0.95, y + 0.6), (1.15, y + 0.35), (1.2, y + 0.12), (1.05, y), (1.2, y - 0.12), (1.15, y - 0.35), (0.95, y - 0.6)], sides=12))
        # A bound hand-grip.
        w.add("dark", "dark", helix(0.98, 1.4, -4.6, 5, 0.12, sense=1), smooth=True)
        w.add("dark", "dark", helix(0.98, 1.4, -4.6, 5, 0.12, sense=-1), smooth=True)
        # A collar where the head is set.
        w.add("fitting", "fitting", lathe([(1.0, end + 2.6), (1.3, end + 2.2), (1.35, end + 1.6), (1.15, end + 1.4), (1.45, end + 0.9), (1.45, end + 0.3), (1.0, end - 0.4)], sides=12))
        if head == "ring":
            c = top - 2.5
            path = [(4 * math.cos(a), c + 4 * math.sin(a), 0) for a in [k * math.tau / 40 for k in range(40)]]
            w.add("fitting", "fitting", sweep(path, (0.5, 0.7), sides=8, hint=lambda i: (math.cos(i * math.tau / 40), math.sin(i * math.tau / 40), 0), closed=True))
            path = [(3.3 * math.cos(a), c + 3.3 * math.sin(a), 0) for a in [k * math.tau / 40 for k in range(40)]]
            w.add("dark", "dark", sweep(path, (0.16, 0.5), sides=6, hint=lambda i: (math.cos(i * math.tau / 40), math.sin(i * math.tau / 40), 0), closed=True))
            for a in (PI, 0, -PI / 2, PI / 2):
                w.add("fitting", "fitting", sweep([(math.cos(a) * 3.3, c + math.sin(a) * 3.3, 0), (math.cos(a) * 1.3, c + math.sin(a) * 1.9, 0)], lambda t: 0.28 - 0.12 * t, sides=5))
            for a in (PI / 4, 3 * PI / 4, -PI / 4, -3 * PI / 4):
                w.add("fitting", "fitting", ico(0.6, (4 * math.cos(a), c + 4 * math.sin(a), 0), subdiv=1))
            w.add("orb", "orb", crystal(1.2, 2.2, (0, c, 0), sides=6), origin=(0, c, 0), glow=1.6)
            w.props.update({"from": float(end - 1), "to": float(end - 9)})
        elif head == "brazier":
            w.add("fitting", "fitting", lathe([(1.0, end), (2.2, end - 1.2), (2.7, end - 1.9), (2.75, end - 2.2), (2.2, end - 2.5), (0.8, end - 1.5)], sides=14))
            for i in range(5):
                a = i * math.tau / 5
                pts = []
                for k in range(11):
                    t = k / 10
                    rr = 2.3 + 1.6 * math.sin(PI * t * 0.8) - 0.6 * t * t
                    pts.append((math.cos(a) * rr, end - 1.8 - t * 8.2, math.sin(a) * rr))
                w.add("fitting", "fitting", sweep(pts, lambda t: 0.34 - 0.18 * t, sides=5))
                w.add("fitting", "fitting", finial(pts[-1], 0.38, (0, -1, 0)))
            # A coal-crystal with sparks of crystal round it.
            w.add("orb", "orb", crystal(1.6, 2.6, (0, top - 3, 0), sides=5), origin=(0, top - 3, 0), glow=1.8)
            w.props.update({"from": float(end - 1), "to": float(end - 9), "flame": float(top - 6)})
        elif head == "crescent":
            # A crescent moon opening toward the far end, cradling a star in a cage.
            c, R, W = top - 4, 5.0, 2.0
            pts_out, pts_in = [], []
            for k in range(33):
                ph = -0.72 * PI + 1.44 * PI * k / 32
                wd = W * math.sin(PI * k / 32) ** 0.7 + 0.08
                pts_out.append(((R + wd / 2) * math.sin(ph), (R + wd / 2) * math.cos(ph)))
                pts_in.append(((R - wd / 2) * math.sin(ph), (R - wd / 2) * math.cos(ph)))
            w.add("fitting", "fitting", bevel_plate(pts_out + list(reversed(pts_in)), 1.1, lambda a, b, cc: Vector((cc, c + b, a)), 0.12))
            inner_out, inner_in = [], []
            for k in range(33):
                ph = -0.68 * PI + 1.36 * PI * k / 32
                wd = 0.5 * math.sin(PI * k / 32) ** 0.7 + 0.04
                inner_out.append(((R + wd / 2) * math.sin(ph), (R + wd / 2) * math.cos(ph)))
                inner_in.append(((R - wd / 2) * math.sin(ph), (R - wd / 2) * math.cos(ph)))
            for side in (-1, 1):
                w.add("moonline", "glow", plate(inner_out + list(reversed(inner_in)), 0.1, lambda a, b, cc, side=side: Vector((side * 0.58 + cc, c + b, a))), glow=0.8)
            star = Mesh()
            # Shaped in the geometry, since the hand swells the core as it casts.
            star.merge(lathe([(0, 3.6), (1.5, 0), (0, -3.6)], sides=4, phase=PI / 4))
            star.merge(lathe([(0, 3.0), (1.0, 0), (0, -3.0)], sides=4).rot("x", PI / 2))
            star.merge(lathe([(0, 2.2), (0.9, 0), (0, -2.2)], sides=4).rot("z", PI / 2))
            w.add("orb", "orb", star.move(0, c, 0), origin=(0, c, 0), glow=2.0)
            w.props.update({"from": float(end - 1), "to": float(end - 9)})
        elif head == "lantern":
            # A shepherd's crook, and a lantern hanging from its tip that sways.
            path = [(0, end + 4 * math.sin(a), 4 - 4 * math.cos(a)) for a in [k * PI / 20 for k in range(21)]]
            w.add("grip", "grip", sweep(path, lambda t: 1.0 - 0.25 * t, sides=10, hint=(1, 0, 0)))
            w.add("fitting", "fitting", finial((0, end + 0.2, 8), 0.7, (0, -1, 0)))
            hang = Vector((0, end, 8))
            w.group("lantern", tuple(hang))
            L = lambda y: tuple(hang + Vector((0, y, 0)))  # noqa: E731
            for k in range(3):
                link = [(0.35 * math.cos(a) if k % 2 else 0, -0.5 - k + 0.45 * math.sin(a), 0 if k % 2 else 0.35 * math.cos(a)) for a in [j * math.tau / 10 for j in range(10)]]
                link = [tuple(hang + Vector(p)) for p in link]
                w.add("fitting", "fitting", sweep(link, 0.12, sides=4, hint=(0, 0, 1) if k % 2 else (1, 0, 0), closed=True), group="lantern")
            w.add("fitting", "fitting", lathe([(0, -2.4), (0.4, -2.5), (0.6, -2.7), (2.6, -4.0), (2.7, -4.25), (2.4, -4.45), (1.9, -4.25)], sides=6, phase=PI / 6).move(*L(0)), group="lantern")
            w.add("fitting", "fitting", lathe([(1.9, -8.75), (2.35, -8.95), (2.4, -9.3), (2.0, -9.6), (1.4, -10.0), (0.4, -10.2), (0.2, -11.0), (0, -11.1)], sides=6, phase=PI / 6).move(*L(0)), group="lantern")
            for k in range(6):
                a = k * math.tau / 6 + PI / 6
                w.add("fitting", "fitting", sweep([tuple(hang + Vector((math.cos(a) * 2.05, -4.2, math.sin(a) * 2.05))), tuple(hang + Vector((math.cos(a) * 2.25, -6.5, math.sin(a) * 2.25))), tuple(hang + Vector((math.cos(a) * 2.05, -8.8, math.sin(a) * 2.05)))], 0.17, sides=4), group="lantern")
            w.add("glass", "glass", lathe([(1.85, -4.1), (2.05, -6.5), (1.85, -8.9)], sides=6, phase=PI / 6).move(*L(0)), group="lantern")
            w.add("orb", "orb", crystal(0.9, 1.7, L(-6.5), sides=6), group="lantern", origin=L(-6.5), glow=2.2)
            w.props.update({"from": float(end - 2), "to": float(end - 12)})
        else:
            # The Blank Quill: a great feather, and a nib of ink with a white slit of light.
            for side in (-1, 1):
                pts = []
                n = 30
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
                # Barbs drawn in the vane: darker lines raking out from the shaft.
                for k in range(1, 9):
                    u0 = k / 9.5
                    w.add("barb", "dark", plate([(u0, 0.1), (u0 + 0.004, 0.1), (u0 + 0.05, 2.6 * (0.8 if side < 0 else 1)), (u0 + 0.046, 2.6 * (0.8 if side < 0 else 1))], 0.2, fr))
            # The shaft of the feather.
            w.add("vane", "vane", sweep([(0, end + 22 - 24 * t, 0) for t in [k / 8 for k in range(9)]], lambda t: 0.5 - 0.3 * t, sides=8))
            nib = lathe([(0, top + 2.4), (1.4, top + 2.2), (1.7, top + 1.0), (1.4, top - 2.0), (0.8, top - 5.0), (0.05, top - 7.6)], sides=10)
            nib.map(lambda p: Vector((p.x * 0.6, p.y, p.z)))
            w.add("dark", "dark", nib)
            # A band of silver where the nib meets the shaft.
            w.add("fitting", "fitting", lathe([(1.2, top + 2.9), (1.5, top + 2.6), (1.5, top + 2.2), (1.2, top + 1.9)], sides=12))
            # The vent hole at the head of the slit.
            w.add("dark", "dark", lathe([(0.35, 0.4), (0.5, 0), (0.35, -0.4)], sides=8).rot("z", PI / 2).move(0.95, top - 0.3, 0))
            w.add("orb", "orb", box(0.3, 6, 0.5, (1.05, top - 3, 0)), origin=(1.05, top - 3, 0), glow=2.2)
            w.props.update({"from": float(end - 1), "to": float(end - 9)})
            if f.get("extra") == "pages":
                mythic_pages(w, end, top)
        if head in ("ring", "brazier", "lantern"):
            # Small crystals set round the collar, each lit.
            for k in range(3):
                a = k * math.tau / 3 + 0.3
                w.add("shards", "glow", crystal(0.28, 0.7, (math.cos(a) * 1.35, end + 1.9, math.sin(a) * 1.35), sides=4), glow=0.9, phase=k)
        if head == "ring":
            cage(w, (0, top - 2.5, 0), 1.9, 2.8, 3, PI / 2)
    n = f.get("runes", 0)
    if head == "lantern":
        staff_runes(w, n, 0, -25, radius)
    else:
        staff_runes(w, n, 0, end + 4, radius)
    gem_set(w, 0.85, (radius(end + 3.5) + 0.3, end + 3.5, 0))


def build_dagger_or_sword(w, f):
    end = build_blade(w, f)
    if f.get("extra") == "ashes":
        mythic_ashes(w, f, end)
    elif f.get("extra") == "fangs":
        mythic_fangs(w, f, end)


BUILDERS = {"dagger": build_dagger_or_sword, "sword": build_dagger_or_sword, "spear": build_spear, "bow": build_bow, "staff": build_staff}


# --- Into Blender -------------------------------------------------------------


def _materials():
    """One material per role. The game replaces most; these colours are for previews."""
    return {
        "metal": material("metal", 0xb4c0d2, 0.3, 0.9),
        "hone": material("hone", 0xdfe6f0, 0.2, 0.95),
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
        "vane": material("vane", 0xc9cad2, 0.6),
        "dark": material("dark", 0x14141c, 0.3, 0.85),
        "bone": material("bone", 0xd8cfc4, 0.5),
        "page": material("page", 0xd9d2c2, 0.8),
    }


def _object(name, mesh, smooth, mat, offset):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    round_faces = []
    layer = bm.faces.layers.int.new("round")
    for src, is_round in ((mesh, False), (smooth, True)):
        verts = [bm.verts.new(T(p - offset)) for p in src.v]
        for face in src.f:
            try:
                f = bm.faces.new([verts[i] for i in face])
                if is_round:
                    f[layer] = 1
                    round_faces.append(f)
            except ValueError:
                pass  # the same face twice: keep the first
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    # Keen edges and facets stay sharp; curved surfaces stay smooth.
    me.set_sharp_from_angle(angle=math.radians(48))
    if round_faces:
        # Round parts stay round everywhere, however few their sides.
        flags = me.attributes["round"].data
        sharp = me.attributes.get("sharp_edge")
        edge_round = [True] * len(me.edges)
        keyed = {e.key: e.index for e in me.edges}
        for poly in me.polygons:
            if not flags[poly.index].value:
                for k in poly.edge_keys:
                    edge_round[keyed[k]] = False
        if sharp is not None:
            for i, r in enumerate(edge_round):
                if r:
                    sharp.data[i].value = False
    if "round" in me.attributes:
        me.attributes.remove(me.attributes["round"])
    me.materials.append(mat)
    return lib.link(bpy.data.objects.new(name, me))


def _realise(w, mats, at):
    root = lib.link(bpy.data.objects.new(w.wid, None))
    root.location = at
    for k, v in w.props.items():
        root[k] = v
    nodes = {None: (root, Vector((0, 0, 0)))}
    for name, (origin, props) in w.groups.items():
        g = lib.link(bpy.data.objects.new(f"{w.wid}_{name}", None))
        g.parent = root
        g.location = T(origin)
        for k, v in props.items():
            g[k] = float(v)
        nodes[name] = (g, origin)
    for (group, key), part in sorted(w.parts.items(), key=lambda kv: (kv[0][0] or "", kv[0][1])):
        parent, gorigin = nodes[group]
        origin = part["origin"] if part["origin"] is not None else gorigin
        name = f"{w.wid}_{group}_{key}" if group else f"{w.wid}_{key}"
        o = _object(name, part["mesh"], part["smooth"], mats[part["mat"]], origin)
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
