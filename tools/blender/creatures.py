"""
The game's creatures, built in Blender: the kinds that are not people or
skeletons (those use the KayKit models). Each is a skeleton with a body grown
along it, rigid parts (horns, eyes, runes) riding on its bones, and the
clips the game plays: idle, walk, windup, attack, cast, leap, die.

All original designs. Sizes are body units; the game fits each model to the
footprint the simulation gives that kind.
"""
import math

import lib
from lib import cone, cube, material, part, s, sphere

PI = math.pi


def quad(L, H, g, w, neck=0.35, head=0.3, tail=0.45, legs=0.55):
    """
    A four-legged skeleton: L long, the back H high, girth g, the legs w
    apart. Bone tuples: (name, head, tail, parent, r_head, r_tail[, flesh]).
    """
    xb, xs = -0.36 * L, 0.36 * L
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1 * H), None, 0, 0, False),
        ("pelvis", (-0.5 * L, 0, H * 0.98), (xb, 0, H), "root", g * 0.75, g * 0.9),
        ("back", (xb, 0, H), (0, 0, H * 1.04), "pelvis", g * 0.9, g),
        ("chest", (0, 0, H * 1.04), (xs, 0, H * 1.08), "back", g, g * 1.1),
        ("withers", (xs, 0, H * 1.08), (0.5 * L, 0, H * 1.1), "chest", g * 1.1, g * 0.8),
        ("neck", (0.5 * L, 0, H * 1.1), (0.5 * L + neck * L, 0, H * 1.0), "withers", g * 0.75, g * 0.55),
        ("head", (0.5 * L + neck * L, 0, H * 1.0), (0.5 * L + (neck + head) * L, 0, H * 0.82), "neck", g * 0.6, g * 0.32),
        ("tail", (-0.5 * L, 0, H * 0.98), (-0.5 * L - tail * L, 0, H * 0.85), "pelvis", g * 0.35, g * 0.08),
    ]
    for side, y in (("l", w), ("r", -w)):
        for end, x, parent in (("f", xs, "chest"), ("b", xb, "back")):
            knee = H * legs
            bones.append((f"leg_{end}{side}", (x, 0, H * 1.02), (x, y, knee), parent, g * 0.55, g * 0.32))
            bones.append((f"shin_{end}{side}", (x, y, knee), (x + 0.04 * L, y, 0.03 * H), f"leg_{end}{side}", g * 0.3, g * 0.2))
    return bones


def quad_clips(arm, gait=1.0, lunge=0.5):
    """The clips every four-legged creature shares."""
    legs = {"fl": 0, "br": 0, "fr": 0.5, "bl": 0.5}

    def walk(t):
        pose = {"_root": (0, 0, 0.04 * abs(s(t, 2)))}
        for leg, ph in legs.items():
            pose[f"leg_{leg}"] = [("y", -0.45 * gait * s(t, 1, ph))]
            pose[f"shin_{leg}"] = [("y", 0.35 * gait * max(0, s(t, 1, ph + 0.25)))]
        pose["head"] = [("y", 0.06 * s(t, 2))]
        pose["tail"] = [("z", 0.3 * s(t, 1))]
        return pose

    def idle(t):
        return {"chest": [("y", 0.03 * s(t))], "neck": [("y", 0.05 * s(t)), ("z", 0.08 * s(t, 0.5))], "tail": [("z", 0.25 * s(t, 1))], "_root": (0, 0, 0.015 * s(t))}

    def windup(t):
        k = min(1, t * 2)
        return {
            "_root": (-0.08 * k, 0, -0.12 * k),
            "pelvis": [("y", -0.1 * k)],
            "neck": [("y", 0.35 * k)],
            "head": [("y", 0.2 * k)],
            "leg_bl": [("y", 0.4 * k)], "leg_br": [("y", 0.4 * k)],
            "shin_bl": [("y", -0.5 * k)], "shin_br": [("y", -0.5 * k)],
            "tail": [("y", -0.4 * k)],
        }

    def attack(t):
        k = math.sin(min(1, t * 1.6) * PI)
        return {
            "_root": (lunge * k, 0, 0.05 * k),
            "neck": [("y", 0.45 * k)],
            "head": [("y", 0.25 * k)],
            "leg_fl": [("y", -0.7 * k)], "leg_fr": [("y", -0.6 * k)],
            "leg_bl": [("y", 0.6 * k)], "leg_br": [("y", 0.7 * k)],
            "tail": [("y", -0.3 * k)],
        }

    def leap(t):
        k = math.sin(t * PI)
        return {
            "_root": (0, 0, 0.3 * k),
            "back": [("y", -0.15 * k)],
            "leg_fl": [("y", -0.9 * k)], "leg_fr": [("y", -0.9 * k)],
            "shin_fl": [("y", 0.9 * k)], "shin_fr": [("y", 0.9 * k)],
            "leg_bl": [("y", 0.9 * k)], "leg_br": [("y", 0.9 * k)],
            "tail": [("y", 0.4 * k)],
        }

    def die(t):
        k = min(1, t * 1.4)
        return {
            "root": [("x", PI / 2 * k)],
            "_root": (0, 0, -0.1 * k),
            "neck": [("y", 0.5 * k)],
            "leg_fl": [("y", -0.3 * k)], "leg_bl": [("y", 0.3 * k)],
        }

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", int(24 / gait), walk)
    lib.clip(arm, "windup", 16, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 30, die)


def charger():
    """A boar-like ram of the low gates: a heavy hump, a skull plate and two great horns."""
    hide = material("hide", 0x3b2a20, rough=0.9)
    horn = material("horn", 0xd8c8a8, rough=0.5)
    plate = material("plate", 0x5a4a3c, rough=0.6, metal=0.2)
    eye = material("accent", 0xff5a20, emit=0xff5a20, strength=6)
    bones = quad(L=2.0, H=1.0, g=0.37, w=0.32, neck=0.18, head=0.32, tail=0.22, legs=0.5)
    arm = lib.armature("charger", bones)
    # The hump over the shoulders, and a heavy jowl.
    body = lib.blob_body("charger_body", bones, hide, blobs=[((0.45, 0, 1.2), (0.6, 0.45, 0.42)), ((1.05, 0, 0.82), (0.28, 0.24, 0.22))], bumps=0.04, keep=0.5)
    lib.bind(body, arm)
    # A plate of bone on the brow, and the horns sweeping forward from it.
    hx, hz = 1.18, 1.02
    part(sphere(0.32, 12), plate, arm, "head", loc=(hx, 0, hz + 0.12), scale=(1.1, 1.0, 0.55), name="brow")
    for side in (1, -1):
        part(cone(0.11, 0.75, 10), horn, arm, "head", loc=(hx + 0.2, side * 0.3, hz + 0.18), rot=(side * -0.9, 1.3, 0), name=f"horn_{side}")
        part(sphere(0.06, 8), eye, arm, "head", loc=(hx + 0.28, side * 0.19, hz + 0.02), name=f"eye_{side}", skin=0.06)
    quad_clips(arm, gait=1.1, lunge=0.6)
    return arm




def leaper():
    """A long-backed hunter that falls on its prey from across the room: ridged spine, long hind legs, a whip of a tail."""
    hide = material("hide", 0x3a3b46, rough=0.7)
    ridge = material("ridge", 0x6a5a60, rough=0.5)
    eye = material("accent", 0xff3030, emit=0xff3030, strength=7)
    bones = quad(L=2.0, H=0.95, g=0.31, w=0.28, neck=0.25, head=0.3, tail=0.6, legs=0.45)
    arm = lib.armature("leaper", bones)
    body = lib.blob_body("leaper_body", bones, hide, blobs=[((-0.75, 0, 0.82), (0.36, 0.3, 0.3))], bumps=0.03, keep=0.5)
    lib.bind(body, arm)
    # A row of bone ridges down the spine.
    for i in range(6):
        x = 0.7 - i * 0.28
        bone = "chest" if x > 0 else "back"
        part(cone(0.07, 0.34, 6), ridge, arm, bone, loc=(x, 0, 1.12 - abs(x) * 0.05), rot=(0, -0.5, 0), name=f"ridge_{i}")
    hx = 1.1 + 0.55 * 1.0
    for side in (1, -1):
        part(sphere(0.055, 8), eye, arm, "head", loc=(1.55, side * 0.12, 0.88), name=f"eye_{side}", skin=0.055)
        part(cone(0.05, 0.25, 6), ridge, arm, "head", loc=(1.5, side * 0.16, 0.98), rot=(side * 0.5, -1.2, 0), name=f"ear_{side}")
    quad_clips(arm, gait=1.3, lunge=0.9)
    return arm


def exploder():
    """It carries its own funeral: a swollen, glowing sac on four spindly legs."""
    hide = material("hide", 0x3a1414, rough=0.6)
    leg = material("leg", 0x4a3814, rough=0.8)
    core = material("accent", 0xff5a20, emit=0xff5a20, strength=5)
    bones = quad(L=0.9, H=0.75, g=0.18, w=0.42, neck=0.15, head=0.18, tail=0.1, legs=0.5)
    arm = lib.armature("exploder", bones)
    body = lib.blob_body("exploder_body", bones, hide, blobs=[((0, 0, 1.0), (0.62, 0.58, 0.55))], bumps=0.06, keep=0.5)
    lib.bind(body, arm)
    # Glowing cracks across the sac, and a burning eye at the front.
    for i, (x, y, z) in enumerate([(0.3, 0.38, 1.15), (-0.2, 0.45, 1.0), (0.1, -0.45, 1.2), (-0.35, -0.3, 1.25), (0, 0.1, 1.52), (0.45, -0.1, 1.3)]):
        part(sphere(0.09, 8), core, arm, "chest" if x >= 0 else "back", loc=(x, y, z), scale=(1.6, 0.5, 0.5), rot=(0, 0, i), name=f"crack_{i}", skin=0.09)
    part(sphere(0.12, 10), core, arm, "head", loc=(0.68, 0, 0.78), name="eye", skin=0.12)
    quad_clips(arm, gait=1.6, lunge=0.3)
    return arm


def chain(points, radii, parent="root"):
    """A single chain of bones through the points, for stakes, eggs and stalks."""
    bones = [("root", (0, 0, 0), (0, 0, 0.05), None, 0, 0, False)]
    for i in range(len(points) - 1):
        bones.append((f"seg{i}", points[i], points[i + 1], parent if i == 0 else f"seg{i - 1}", radii[i], radii[i + 1]))
    return bones


def prop_clips(arm, n, wobble=0.05, cast_spin=0.0):
    """Clips for things that stand in one place: they sway, shudder and topple."""
    segs = [f"seg{i}" for i in range(n)]

    def idle(t):
        return {b: [("y", wobble * s(t, 1, i * 0.2)), ("x", wobble * 0.6 * s(t, 1, 0.25 + i * 0.2))] for i, b in enumerate(segs)}

    def shudder(t):
        return {b: [("y", wobble * 3 * s(t, 6, i * 0.3)), ("x", wobble * 2 * s(t, 7))] for i, b in enumerate(segs)}

    def cast(t):
        return {"root": [("z", cast_spin * t * math.tau)], **{b: [("y", wobble * 2 * s(t, 2, i * 0.3))] for i, b in enumerate(segs)}}

    def die(t):
        k = min(1, t * 1.3)
        return {"root": [("y", 1.45 * k)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 30, idle)
    lib.clip(arm, "windup", 20, shudder)
    lib.clip(arm, "attack", 18, shudder)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 20, shudder)
    lib.clip(arm, "die", 30, die)


def egg():
    """Left alone, it hatches: a leathery egg with veins that glow brighter as it ripens."""
    shell = material("shell", 0x3d4426, rough=0.55)
    vein = material("accent", 0xc8e060, emit=0xc8e060, strength=4)
    bones = chain([(0, 0, 0.05), (0, 0, 0.6), (0, 0, 1.25)], [0.3, 0.42, 0.22])
    arm = lib.armature("egg", bones)
    body = lib.blob_body("egg_body", bones, shell, blobs=[((0, 0, 0.62), (0.5, 0.5, 0.62))], bumps=0.05, keep=0.5)
    lib.bind(body, arm)
    for i in range(7):
        a = i / 7 * math.tau
        part(sphere(0.06, 8), vein, arm, "seg0" if i % 2 else "seg1", loc=(math.cos(a) * 0.47, math.sin(a) * 0.47, 0.45 + (i % 3) * 0.2), scale=(0.6, 0.6, 2.4), name=f"vein_{i}", skin=0.06)
    prop_clips(arm, 2, wobble=0.06)
    return arm


def totem():
    """A carved stake that makes everything near it angrier: three stacked faces and a crest of horns."""
    wood = material("wood", 0x4a3524, rough=0.9)
    dark = material("dark", 0x2a1d14, rough=0.9)
    rune = material("accent", 0xff4f6a, emit=0xff4f6a, strength=5)
    bones = chain([(0, 0, 0.0), (0, 0, 0.7), (0, 0, 1.35), (0, 0, 1.9)], [0.4, 0.33, 0.36, 0.26])
    arm = lib.armature("totem", bones)
    body = lib.blob_body("totem_body", bones, wood, blobs=[((0, 0, 0.45), (0.42, 0.42, 0.3)), ((0, 0, 1.1), (0.38, 0.38, 0.28)), ((0, 0, 1.65), (0.4, 0.4, 0.26))], bumps=0.03, keep=0.45)
    lib.bind(body, arm)
    for k, (z, bone) in enumerate([(0.45, "seg0"), (1.1, "seg1"), (1.65, "seg2")]):
        for side in (1, -1):
            part(sphere(0.07, 8), rune, arm, bone, loc=(0.4, side * 0.13, z + 0.06), name=f"eye_{k}_{side}", skin=0.07)
        part(cube(1), dark, arm, bone, loc=(0.42, 0, z - 0.1), scale=(0.06, 0.2, 0.05), name=f"mouth_{k}")
    for side in (1, -1):
        part(cone(0.08, 0.5, 8), dark, arm, "seg2", loc=(0, side * 0.32, 1.95), rot=(side * -0.7, 0, 0), name=f"horn_{side}")
    prop_clips(arm, 3, wobble=0.03, cast_spin=0.0)
    return arm


def queen():
    """The Brood Queen: a great swollen abdomen, six legs and a crown of mandibles. She fills the room with children."""
    carapace = material("carapace", 0x2c3318, rough=0.35, metal=0.1)
    belly = material("belly", 0x5a6a2a, rough=0.6)
    glow = material("accent", 0xc8ff40, emit=0xc8ff40, strength=5)
    H = 0.85
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("thorax", (-0.2, 0, H), (0.35, 0, H * 1.05), "root", 0.32, 0.3),
        ("abdomen", (-0.2, 0, H), (-1.3, 0, H * 0.9), "thorax", 0.4, 0.3),
        ("neck", (0.35, 0, H * 1.05), (0.62, 0, H * 1.15), "thorax", 0.22, 0.2),
        ("head", (0.62, 0, H * 1.15), (0.95, 0, H * 1.0), "neck", 0.24, 0.14),
    ]
    for side, y in (("l", 1), ("r", -1)):
        for i, x in enumerate((0.3, 0.05, -0.2)):
            bones.append((f"leg{i}{side}", (x, 0, H), (x + (0.3 - i * 0.3), y * 0.7, H * 1.25), "thorax", 0.11, 0.09))
            bones.append((f"foot{i}{side}", (x + (0.3 - i * 0.3), y * 0.7, H * 1.25), (x + (0.5 - i * 0.5), y * 1.15, 0.02), f"leg{i}{side}", 0.09, 0.04))
    arm = lib.armature("queen", bones)
    body = lib.blob_body("queen_body", bones, carapace, blobs=[((-1.0, 0, H * 0.98), (0.75, 0.6, 0.5))], bumps=0.03, keep=0.5)
    lib.bind(body, arm)
    # A pale, ribbed belly under the abdomen and glowing egg-sacs along it.
    for i in range(5):
        part(sphere(0.13, 10), glow, arm, "abdomen", loc=(-0.55 - i * 0.2, (i % 2 - 0.5) * 0.5, H * 0.72), name=f"sac_{i}", skin=0.13)
    part(sphere(0.5, 16), belly, arm, "abdomen", loc=(-1.0, 0, H * 0.72), scale=(1.4, 1.0, 0.55), name="belly")
    for side in (1, -1):
        part(cone(0.06, 0.4, 8), carapace, arm, "head", loc=(1.0, side * 0.12, H * 0.98), rot=(0, 1.75, side * 0.5), name=f"mandible_{side}")
        part(sphere(0.06, 8), glow, arm, "head", loc=(0.86, side * 0.15, H * 1.12), name=f"eye_{side}", skin=0.06)
        part(cone(0.04, 0.6, 6), carapace, arm, "head", loc=(0.75, side * 0.1, H * 1.4), rot=(side * -0.4, -0.5, 0), name=f"feeler_{side}")
    legs = [f"leg{i}{sd}" for i in range(3) for sd in "lr"]
    tripod = {"leg0l": 0, "leg1r": 0, "leg2l": 0, "leg0r": 0.5, "leg1l": 0.5, "leg2r": 0.5}

    def walk(t):
        pose = {"abdomen": [("z", 0.08 * s(t))]}
        for name, ph in tripod.items():
            pose[name] = [("z", 0.25 * s(t, 1, ph)), ("x", 0.12 * max(0, s(t, 1, ph + 0.25)) * (1 if name.endswith("l") else -1))]
        return pose

    def idle(t):
        return {"abdomen": [("y", -0.05 * s(t))], "head": [("z", 0.1 * s(t, 0.5))], "neck": [("y", 0.05 * s(t))]}

    def windup(t):
        k = min(1, t * 2)
        return {"neck": [("y", -0.4 * k)], "head": [("y", -0.3 * k)], "abdomen": [("y", 0.15 * k)], "_root": (-0.1 * k, 0, 0)}

    def attack(t):
        k = math.sin(min(1, t * 1.6) * PI)
        return {"neck": [("y", 0.35 * k)], "head": [("y", 0.3 * k)], "_root": (0.35 * k, 0, 0)}

    def cast(t):
        k = math.sin(t * PI)
        return {"abdomen": [("y", 0.35 * k)], "neck": [("y", -0.3 * k)], **{l: [("x", 0.15 * k * (1 if l.endswith("l") else -1))] for l in legs}}

    def die(t):
        k = min(1, t * 1.3)
        return {"root": [("x", PI * k)], "_root": (0, 0, 0.6 * k), **{l: [("x", -0.6 * k * (1 if l.endswith("l") else -1))] for l in legs}}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 24, walk)
    lib.clip(arm, "windup", 16, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 30, cast)
    lib.clip(arm, "leap", 20, attack)
    lib.clip(arm, "die", 30, die)
    return arm


def golem(name, stone_hex, rune_hex, H=2.0, bulk=1.0, crown=False):
    """A stone giant: heavy shoulders and fists, short legs, runes burning in its chest."""
    stone = material("stone", stone_hex, rough=0.95)
    dark = material("dark", 0x2a2622, rough=0.9)
    rune = material("accent", rune_hex, emit=rune_hex, strength=5)
    g = 0.3 * bulk
    sw, hw = 0.55 * bulk, 0.22 * bulk
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, H * 0.42), (0, 0, H * 0.58), "root", g, g * 1.1),
        ("chest", (0, 0, H * 0.58), (0, 0, H * 0.82), "pelvis", g * 1.25, g * 1.45),
        ("head", (0.08, 0, H * 0.82), (0.16, 0, H * 0.97), "chest", g * 0.45, g * 0.4),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"shoulder_{side}", (0, 0, H * 0.8), (0, y * sw, H * 0.8), "chest", g * 0.8, g * 0.75),
            (f"arm_{side}", (0, y * sw, H * 0.8), (0.04, y * sw * 1.08, H * 0.52), f"shoulder_{side}", g * 0.6, g * 0.5),
            (f"fore_{side}", (0.04, y * sw * 1.08, H * 0.52), (0.12, y * sw * 1.1, H * 0.25), f"arm_{side}", g * 0.55, g * 0.75),
            (f"hip_{side}", (0, 0, H * 0.44), (0, y * hw, H * 0.4), "pelvis", g * 0.7, g * 0.65),
            (f"leg_{side}", (0, y * hw, H * 0.4), (0.03, y * hw, H * 0.2), f"hip_{side}", g * 0.6, g * 0.55),
            (f"shin_{side}", (0.03, y * hw, H * 0.2), (0.06, y * hw, 0.04), f"leg_{side}", g * 0.55, g * 0.62),
        ]
    arm = lib.armature(name, bones)
    # A barrel chest, and boulders of shoulder grown into it.
    blobs = [((0, 0, H * 0.74), (g * 1.3, g * 1.6, g * 1.1))] + [((0, y * sw * 0.9, H * 0.86), (g * 0.8, g * 0.75, g * 0.65)) for y in (1, -1)]
    body = lib.blob_body(f"{name}_body", bones, stone, blobs=blobs, bumps=0.08, keep=0.45)
    lib.bind(body, arm)
    # Slabs of stone on the shoulders, runes in the chest and eyes deep in the head.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        part(sphere(g * 0.12, 8), rune, arm, "head", loc=(0.12 + g * 0.42, side * g * 0.16, H * 0.92), name=f"eye_{side}", skin=g * 0.12)
    for i, (y, z) in enumerate([(0, 0.76), (0.18, 0.7), (-0.18, 0.7), (0, 0.64)]):
        part(cube(1), rune, arm, "chest", loc=(g * 1.25, y * bulk, H * z), scale=(0.06, 0.1 * bulk, 0.05), name=f"rune_{i}", skin=0.08)
    if crown:
        for i in range(5):
            a = (i - 2) * 0.45
            part(cone(g * 0.12, g * 0.7, 6), dark, arm, "head", loc=(0.12, math.sin(a) * g * 0.4, H * 0.99), rot=(-a * 0.6, 0, 0), name=f"crown_{i}")

    def walk(t):
        pose = {"_root": (0, 0, 0.03 * abs(s(t, 2))), "chest": [("z", 0.08 * s(t))]}
        for sd, ph in (("l", 0), ("r", 0.5)):
            pose[f"leg_{sd}"] = [("y", -0.4 * s(t, 1, ph))]
            pose[f"shin_{sd}"] = [("y", 0.35 * max(0, s(t, 1, ph + 0.25)))]
            pose[f"arm_{sd}"] = [("y", 0.3 * s(t, 1, ph))]
        return pose

    def idle(t):
        return {"chest": [("y", 0.03 * s(t))], "head": [("z", 0.06 * s(t, 0.5))], "arm_l": [("x", 0.04 * s(t))], "arm_r": [("x", -0.04 * s(t))]}

    def windup(t):
        k = min(1, t * 2)
        return {"arm_l": [("y", -2.4 * k)], "arm_r": [("y", -2.4 * k)], "fore_l": [("y", -0.4 * k)], "fore_r": [("y", -0.4 * k)], "chest": [("y", 0.2 * k)], "_root": (0, 0, -0.05 * k)}

    def attack(t):
        k = min(1, t * 2.5)
        up = 1 - k
        return {"arm_l": [("y", -2.4 * up - 0.9 * k)], "arm_r": [("y", -2.4 * up - 0.9 * k)], "chest": [("y", 0.2 * up - 0.45 * k)], "_root": (0, 0, -0.12 * k)}

    def cast(t):
        k = math.sin(t * PI)
        return {"arm_l": [("x", 1.2 * k), ("y", -0.6 * k)], "arm_r": [("x", -1.2 * k), ("y", -0.6 * k)], "head": [("y", -0.3 * k)]}

    def leap(t):
        k = math.sin(t * PI)
        return {"_root": (0, 0, 0.5 * k), "leg_l": [("y", -0.7 * k)], "leg_r": [("y", -0.7 * k)], "shin_l": [("y", 0.9 * k)], "shin_r": [("y", 0.9 * k)], "arm_l": [("y", -1.8 * k)], "arm_r": [("y", -1.8 * k)]}

    def die(t):
        k = min(1, t * 1.2)
        return {"root": [("y", -1.5 * k)], "_root": (0, 0, -0.05 * k), "arm_l": [("x", 0.6 * k)], "arm_r": [("x", -0.6 * k)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 36, walk)
    lib.clip(arm, "windup", 18, windup)
    lib.clip(arm, "attack", 16, attack)
    lib.clip(arm, "cast", 36, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 36, die)
    return arm


def warden():
    """The first master of the low gates: grey stone, slow and patient, red runes in its chest."""
    return golem("warden", 0x6b6258, 0xff5a40, crown=True)


def colossus():
    """Each step sets the floor alight: dark basalt cracked through with fire."""
    return golem("colossus", 0x3a3430, 0xffa040, H=2.2, bulk=1.25)


CREATURES = {
    "charger": charger,
    "leaper": leaper,
    "exploder": exploder,
    "egg": egg,
    "totem": totem,
    "queen": queen,
    "warden": warden,
    "colossus": colossus,
}
