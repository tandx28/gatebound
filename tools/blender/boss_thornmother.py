"""
The Thornmother, a master of the weekly rush (src/game/weekly/thornmother.ts).

A tall, stooped figure grown rather than born: a trunk of twisted bark for a
body, no legs but a skirt of roots that spread over the floor and drag her
along, long arms that end in thorned branches, a head like a closed bud
under a crown of thorns, and a pale green flower glowing in her chest where
a heart would be. Original design.

Clips (see creatures.py for the timing the game relies on): idle sways,
walk drags the roots, windup rears back with the branches raised (the
bramble burst), attack slams them down, cast spreads the arms to sow seeds
and grow the bud, leap rises on the roots, die sags and settles into a heap.
"""
import math
import random

import bpy
from mathutils import Vector

import lib
from creatures import blow, built, ease, grade, hide, mixc, no_deform, piece, ramp, weigh
from lib import material, painted, s, sphere, srgb, tube

BARK, BARK_PALE = 0x5a4630, 0x9a8458
MOSS = 0x5f8a32
ROOT, ROOT_TIP = 0x4a3a26, 0x8a7448
THORN, THORN_TIP = 0x3a3020, 0xc8c098
PETAL, PETAL_EDGE = 0x9cc060, 0xe8f8b0


def thornmother():
    bark = painted("bark", rough=0.9)
    petal = painted("petal", rough=0.6)
    glow = material("accent", 0xd8ff80, emit=0xc8ff70, strength=4)
    sw = 0.34
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, 0.95), (0, 0, 1.3), "root", 0.3, 0.27),
        ("chest", (0.02, 0, 1.3), (0.1, 0, 1.95), "pelvis", 0.27, 0.32),
        ("head", (0.14, 0, 2.0), (0.2, 0, 2.32), "chest", 0.15, 0.13),
        ("skirt", (0, 0, 0.95), (0, 0, 0.2), "pelvis", 0, 0, False),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"arm_{side}", (0.08, y * sw, 1.88), (0.14, y * (sw + 0.1), 1.36), "chest", 0.13, 0.11),
            (f"fore_{side}", (0.14, y * (sw + 0.1), 1.36), (0.3, y * (sw + 0.12), 0.92), f"arm_{side}", 0.11, 0.08),
            (f"hand_{side}", (0.3, y * (sw + 0.12), 0.92), (0.4, y * (sw + 0.12), 0.7), f"fore_{side}", 0.05, 0.03, False),
        ]
    arm = lib.armature("thornmother", bones)

    # The trunk: bark over a hunched back, a knot at each shoulder, a long neck stooping forward.
    body = lib.blob_body(
        "thornmother_body",
        bones,
        bark,
        blobs=[
            ((-0.06, 0, 1.72), (0.28, 0.34, 0.26)),
            ((0.05, sw * 0.95, 1.86), (0.17, 0.17, 0.15)),
            ((0.05, -sw * 0.95, 1.86), (0.17, 0.17, 0.15)),
            ((0.0, 0, 1.05), (0.34, 0.36, 0.22)),
        ],
        bumps=0.05,
        keep=0.45,
        seed=3,
    )
    moss = srgb(MOSS)
    base = hide(BARK, BARK_PALE, mottle=0.3, freq=7, stripes=(0x241c12, 18, 0.5), seed=4)
    # Bark, furrowed down its length, with moss gathered on the shoulders and back.
    lib.paint(body, lambda p, n, i: mixc(base(p, n, i), moss, ramp(0.35, 0.9, n.z) * 0.7))
    lib.bind(body, arm)

    # The skirt of roots: a flared trunk base, and roots spreading over the floor from it.
    rings = [1.0 - i * 0.08 for i in range(12)]
    radii = [0.3 + (1.0 - z) * 0.18 + ((1.0 - z) ** 2) * 0.16 for z in rings]
    tube([(0, 0, z) for z in rings], radii, 20)()
    skirt = bpy.context.active_object
    skirt.name = "trunk"
    skirt.data.materials.append(bark)
    lib.paint(skirt, hide(ROOT, BARK_PALE, mottle=0.35, freq=6, stripes=(0x1a140c, 22, 0.6), seed=6))
    weigh(skirt, arm, lambda p: {"pelvis": ramp(0.55, 0.95, p.z), "skirt": 1 - ramp(0.55, 0.95, p.z)})
    rnd = random.Random(11)
    foot = radii[-1]
    for i in range(9):
        a = i / 9 * math.tau + rnd.uniform(-0.15, 0.15)
        reach = rnd.uniform(0.55, 0.85)
        bend = rnd.uniform(-0.25, 0.25)
        pts = []
        for k in range(5):
            f = k / 4
            r = foot * 0.8 + reach * f
            aa = a + bend * f
            pts.append((math.cos(aa) * r, math.sin(aa) * r, 0.18 * (1 - f) ** 1.6 + 0.02))
        start = Vector(pts[0])
        piece(tube(pts, [0.09, 0.075, 0.055, 0.035, 0.0], 6), bark, arm, "skirt", loc=(0, 0, 0.04), name=f"root_{i}", colour=grade(ROOT, ROOT_TIP, start, reach))

    # Thorns on her back and arms: curved spikes, pale at the tips.
    def thorn(at, d, length, bone, name):
        p = Vector(at)
        dv = Vector(d).normalized()
        pts = [(0, 0, 0), tuple(dv * length * 0.55 + Vector((0, 0, length * 0.12))), tuple(dv * length)]
        piece(tube(pts, [0.035, 0.022, 0.0], 5), bark, arm, bone, loc=tuple(p), name=name, colour=grade(THORN, THORN_TIP, p, length))

    for i in range(7):
        z = 1.25 + i * 0.1
        y = (i % 2 * 2 - 1) * 0.1
        at = lib.on_skin((-0.38, y, z), size=0.03)
        thorn(tuple(at), (-1, y * 2, 0.5), 0.22 + 0.04 * (i % 3), "chest", f"back_thorn_{i}")
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        for k in range(3):
            at = lib.on_skin((0.12 + k * 0.06, side * (sw + 0.18), 1.6 - k * 0.22), size=0.03)
            thorn(tuple(at), (0.1, side, 0.3), 0.16, f"arm_{sd}" if k < 2 else f"fore_{sd}", f"arm_thorn_{sd}{k}")
        # The hands: three long branching fingers each, thorned.
        for f in range(3):
            base = (0.38, side * (sw + 0.08 + f * 0.05), 0.76)
            pts = [(0, 0, 0), (0.1, side * 0.03 * (f - 1), -0.16), (0.16, side * 0.06 * (f - 1), -0.42)]
            piece(tube(pts, [0.04, 0.028, 0.0], 5), bark, arm, f"hand_{sd}", loc=base, name=f"finger_{sd}{f}", colour=grade(BARK, THORN_TIP, base, 0.3))

    # The head: a closed bud of leaves, two pale eyes in the gap between them, a crown of thorns.
    head_at = Vector((0.22, 0, 2.2))
    for k in range(5):
        a = k / 5 * math.tau
        piece(sphere(0.5, 10), petal, arm, "head", loc=tuple(head_at + Vector((0.02 * math.cos(a), 0.06 * math.sin(a), 0.02))), rot=(0.35 * math.sin(a), 0.35 * math.cos(a) - 0.2, a), scale=(0.17, 0.12, 0.36), name=f"bud_{k}", colour=hide(PETAL, PETAL_EDGE, mottle=0.2, freq=9, seed=k))
    for side in (1, -1):
        piece(sphere(0.03, 8), glow, arm, "head", loc=tuple(head_at + Vector((0.13, side * 0.05, 0.02))), name=f"eye_{side}")
    for k in range(7):
        a = k / 7 * math.tau
        at = head_at + Vector((math.cos(a) * 0.12 - 0.02, math.sin(a) * 0.12, 0.14))
        thorn(tuple(at), (math.cos(a) * 0.5, math.sin(a) * 0.5, 1), 0.2 + 0.05 * (k % 2), "head", f"crown_{k}")

    # The heart: a pale flower open in her chest, glowing.
    heart = Vector((0.33, 0, 1.62))
    for k in range(6):
        a = k / 6 * math.tau
        piece(sphere(0.5, 8), petal, arm, "chest", loc=tuple(heart + Vector((0, math.cos(a) * 0.06, math.sin(a) * 0.06))), rot=(a, 0, 0), scale=(0.03, 0.07, 0.15), name=f"petal_{k}", colour=hide(PETAL_EDGE, PETAL, mottle=0.1, freq=10, seed=k + 9))
    piece(sphere(0.07, 10), glow, arm, "chest", loc=tuple(heart + Vector((0.02, 0, 0))), name="heart")
    # Leaves hanging from her shoulders like a shawl.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        for k in range(3):
            piece(sphere(0.5, 8), petal, arm, f"arm_{sd}", loc=(0.02 - k * 0.12, side * (sw + 0.04), 1.86 - k * 0.05), rot=(side * (1.0 - k * 0.12), 0.25, 0), scale=(0.22, 0.04, 0.34), name=f"shawl_{sd}{k}", colour=hide(MOSS, PETAL, mottle=0.25, freq=8, seed=k + 20))

    no_deform(arm, ["hand_l", "hand_r"])

    def idle(t):
        return {
            "skirt": [("y", 0.03 * s(t)), ("x", 0.02 * s(t, 1, 0.3))],
            "chest": [("y", 0.1 + 0.04 * s(t)), ("x", 0.03 * s(t, 1, 0.25))],
            "head": [("y", 0.15), ("z", 0.15 * s(t, 1, 0.4))],
            "arm_l": [("x", -0.08 + 0.05 * s(t)), ("y", -0.1)],
            "arm_r": [("x", 0.08 - 0.05 * s(t)), ("y", -0.1)],
            "fore_l": [("y", -0.25)],
            "fore_r": [("y", -0.25)],
        }

    def walk(t):
        # She drags herself on her roots: the trunk rocks, the roots heave, the arms trail.
        return {
            "_root": (0, 0, 0.03 * abs(s(t, 2))),
            "skirt": [("y", -0.08 + 0.06 * s(t, 2)), ("x", 0.06 * s(t))],
            "pelvis": [("y", 0.12), ("x", 0.05 * s(t))],
            "chest": [("y", 0.15), ("z", 0.08 * s(t))],
            "head": [("y", 0.1)],
            "arm_l": [("y", 0.2 + 0.15 * s(t)), ("x", -0.1)],
            "arm_r": [("y", 0.2 - 0.15 * s(t)), ("x", 0.1)],
            "fore_l": [("y", -0.3)],
            "fore_r": [("y", -0.3)],
        }

    def windup(t):
        # Rearing back, both branches raised high: the burst is coming.
        k = ease(t / 0.7)
        return {
            "_root": (0, 0, 0.08 * k),
            "pelvis": [("y", -0.15 * k)],
            "chest": [("y", -0.35 * k)],
            "head": [("y", -0.25 * k)],
            "arm_l": [("y", -2.4 * k), ("x", -0.5 * k)],
            "arm_r": [("y", -2.4 * k), ("x", 0.5 * k)],
            "fore_l": [("y", -0.5 * k)],
            "fore_r": [("y", -0.5 * k)],
            "skirt": [("y", 0.08 * k)],
        }

    def attack(t):
        # Both branches driven down into the floor in front of her.
        k = blow(t, rise=0.4)
        up = 1 - ease(t / 0.4)
        return {
            "_root": (0.05 * k, 0, 0.08 * up),
            "pelvis": [("y", -0.15 * up + 0.2 * k)],
            "chest": [("y", -0.35 * up + 0.45 * k)],
            "head": [("y", -0.25 * up + 0.2 * k)],
            "arm_l": [("y", -2.4 * up - 0.6 * k), ("x", -0.5 * up - 0.2 * k)],
            "arm_r": [("y", -2.4 * up - 0.6 * k), ("x", 0.5 * up + 0.2 * k)],
            "fore_l": [("y", -0.5 * up - 0.3 * k)],
            "fore_r": [("y", -0.5 * up - 0.3 * k)],
        }

    def cast(t):
        # Arms spread wide and low, palms to the floor, swaying: sowing.
        return {
            "_root": (0, 0, 0.04 + 0.03 * s(t, 2)),
            "chest": [("y", -0.08), ("z", 0.1 * s(t))],
            "head": [("y", -0.2)],
            "arm_l": [("x", -1.2), ("y", -0.5 + 0.2 * s(t, 2))],
            "arm_r": [("x", 1.2), ("y", -0.5 + 0.2 * s(t, 2, 0.5))],
            "fore_l": [("y", -0.3), ("x", -0.2)],
            "fore_r": [("y", -0.3), ("x", 0.2)],
            "skirt": [("x", 0.05 * s(t))],
        }

    def leap(t):
        k = ease(t / 0.5)
        return {"_root": (0, 0, 0.35 * k), "skirt": [("y", 0.2 * k)], "arm_l": [("x", -0.7 * k)], "arm_r": [("x", 0.7 * k)], "chest": [("y", -0.2 * k)]}

    def die(t):
        # The strength goes out of her: she sags, folds over and sinks into her own roots.
        k = ease(t / 0.55)
        fall = ease((t - 0.3) / 0.6)
        return {
            "_root": (0, 0, -0.35 * fall),
            "pelvis": [("y", 0.4 * k + 0.4 * fall)],
            "chest": [("y", 0.5 * k)],
            "head": [("y", 0.5 * k), ("z", 0.3 * k)],
            "arm_l": [("x", -0.5 * k), ("y", 0.4 * k)],
            "arm_r": [("x", 0.5 * k), ("y", 0.4 * k)],
            "fore_l": [("y", -0.2 * k)],
            "fore_r": [("y", -0.2 * k)],
            "skirt": [("y", -0.4 * fall)],
        }

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 44, walk)
    lib.clip(arm, "windup", 24, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 44, die)
    return arm


BUILDERS = {"thornmother": built(thornmother)}
