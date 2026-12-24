"""
The Storm Herald, a master of the weekly rush: a lean hovering figure in a
storm-grey cloak torn at the hem, a crown of iron spikes that crackle, pale
blue eyes, a long forked spear in its right hand and a ball of light in its
left. Its windup aims the spear along the line it is about to ride; its
cast lifts both arms to call the sky.

Built like the creatures in creatures.py (whose helpers it borrows).
"""
import math
import random

import bpy

import lib
from creatures import blow, chisel, ease, flat, grade, hide, mixc, piece, ramp, stone, weigh
from lib import cone, material, painted, s, sphere, srgb, tube

CLOAK, CLOAK_HEM, IRON, SKIN = 0x5e6c86, 0x2c3446, 0x5a6070, 0x9aa4b8


def herald():
    cloth = painted("cloak", rough=0.7)
    iron = painted("iron", rough=0.4, metal=0.8)
    glow = material("accent", 0x9fd0ff, emit=0x9fd0ff, strength=5)
    sw = 0.26
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, 1.15), (0, 0, 1.42), "root", 0.18, 0.18),
        ("chest", (0, 0, 1.42), (0, 0, 1.92), "pelvis", 0.19, 0.24),
        ("head", (0.03, 0, 1.96), (0.06, 0, 2.22), "chest", 0.12, 0.11),
        ("skirt", (0, 0, 1.15), (0, 0, 0.35), "pelvis", 0, 0, False),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"arm_{side}", (0, y * sw, 1.84), (0.02, y * (sw + 0.05), 1.42), "chest", 0.07, 0.06),
            (f"fore_{side}", (0.02, y * (sw + 0.05), 1.42), (0.14, y * (sw + 0.07), 1.06), f"arm_{side}", 0.06, 0.05),
            (f"hand_{side}", (0.14, y * (sw + 0.07), 1.06), (0.2, y * (sw + 0.07), 0.94), f"fore_{side}", 0.04, 0.03, False),
        ]
    arm = lib.armature("herald", bones)
    body = lib.blob_body("herald_body", bones, cloth, blobs=[((0, 0, 1.76), (0.22, 0.29, 0.16)), ((-0.04, 0, 2.18), (0.13, 0.12, 0.16))], keep=0.5)
    lib.paint(body, hide(CLOAK, 0x3a4256, mottle=0.14, seed=5))
    lib.bind(body, arm)

    # The cloak: long, dark at the hem, ending in tatters.
    rings = [1.42 - i * 0.08 for i in range(14)]
    radii = [0.22 + (1.42 - z) * 0.14 + ((1.42 - z) ** 2) * 0.05 for z in rings]
    tube([(0, 0, z) for z in rings], radii, 20)()
    robe = bpy.context.active_object
    robe.name = "cloak"
    robe.data.materials.append(cloth)
    lib.paint(robe, lambda p, n, i: mixc(srgb(CLOAK), srgb(CLOAK_HEM), ramp(1.3, 0.4, p.z)))
    weigh(robe, arm, lambda p: {"pelvis": ramp(0.9, 1.38, p.z), "skirt": 1 - ramp(0.9, 1.38, p.z)})
    rnd = random.Random(4)
    for i in range(12):
        a = i / 12 * math.tau + rnd.uniform(-0.12, 0.12)
        r = radii[-1] * 0.96
        piece(tube([(0, 0, 0), (0, 0, -0.1), (0, 0, -rnd.uniform(0.15, 0.28))], [0.08, 0.06, 0.0], 5), cloth, arm, "skirt", loc=(math.cos(a) * r, math.sin(a) * r, rings[-1] + 0.02), name=f"tatter_{i}", colour=flat(CLOAK_HEM))

    # A dark hood, two pale eyes, and a crown of iron spikes with lit tips.
    piece(sphere(0.12, 12), cloth, arm, "head", loc=(0.1, 0, 2.08), scale=(0.5, 0.85, 1.0), name="face", colour=flat(0x0a0c12))
    for side in (1, -1):
        piece(sphere(0.018, 6), glow, arm, "head", loc=(0.16, side * 0.04, 2.1), name=f"eye_{side}")
    for k in range(7):
        a = (k - 3) / 7 * 2.2
        base = (0.0 + math.cos(a) * 0.1, math.sin(a) * 0.12, 2.24)
        lean = (math.cos(a) * 0.05, math.sin(a) * 0.07, 0.2 + 0.06 * (k % 2))
        piece(tube([(0, 0, 0), lean], [0.016, 0.0], 5), iron, arm, "head", loc=base, name=f"spike_{k}", colour=grade(IRON, 0xc0d8ff, base, 0.26))
        piece(sphere(0.014, 5), glow, arm, "head", loc=(base[0] + lean[0], base[1] + lean[1], base[2] + lean[2]), name=f"spark_{k}")
    # Iron shoulder guards, pale hands.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(sphere(0.12, 8), iron, arm, f"arm_{sd}", loc=(0, side * (sw + 0.02), 1.85), scale=(1.1, 1, 0.65), name=f"pauldron_{sd}", colour=stone(IRON, 0x8a94a8, var=0.08))
        piece(sphere(0.04, 8), cloth, arm, f"hand_{sd}", loc=(0.19, side * (sw + 0.07), 0.99), name=f"hand_{sd}", colour=flat(SKIN))
    # The spear: long iron shaft, forked lit head, held level-ish forward.
    hx, hy, hz = 0.19, -(sw + 0.07), 1.0
    piece(tube([(-0.7, 0, -0.1), (0, 0, 0), (0.75, 0, 0.1)], [0.02, 0.022, 0.02], 6), iron, arm, "hand_r", loc=(hx, hy, hz), name="shaft", colour=flat(0x2a2e38))
    for side in (1, -1):
        piece(tube([(0, 0, 0), (0.12, side * 0.04, 0.03), (0.24, side * 0.02, 0.06)], [0.02, 0.014, 0.0], 5), iron, arm, "hand_r", loc=(hx + 0.75, hy, hz + 0.1), name=f"fork_{side}", colour=grade(IRON, 0xdff0ff, (hx + 0.75, hy, hz + 0.1), 0.24))
    piece(sphere(0.03, 8), glow, arm, "hand_r", loc=(hx + 0.78, hy, hz + 0.11), name="spear_spark")
    # The ball of light in the left hand.
    piece(sphere(0.07, 10), glow, arm, "hand_l", loc=(0.24, sw + 0.07, 1.02), name="orb")

    def hover(t, k=1.0):
        return (0, 0, (0.2 + 0.05 * s(t)) * k)

    def idle(t):
        return {"_root": hover(t), "skirt": [("y", 0.05 * s(t, 1, 0.2)), ("x", 0.04 * s(t, 1, 0.5))], "chest": [("y", 0.03 * s(t))], "head": [("z", 0.12 * s(t, 1, 0.3))], "arm_r": [("y", -0.3)], "fore_r": [("y", -0.5)], "arm_l": [("y", -0.4), ("x", -0.2)], "fore_l": [("y", -0.6)]}

    def walk(t):
        # It glides low and fast, leaning in.
        return {"_root": hover(t * 2), "pelvis": [("y", 0.18)], "skirt": [("y", 0.4 + 0.06 * s(t, 2))], "chest": [("y", 0.1)], "arm_r": [("y", -0.2)], "fore_r": [("y", -0.5)], "arm_l": [("y", 0.4)]}

    def windup(t):
        # The spear drawn back along the line it will ride, low and ready.
        k = ease(t / 0.6)
        return {"_root": (0, 0, 0.2 - 0.08 * k), "arm_r": [("y", -0.3 + 0.4 * k), ("x", -0.3 * k)], "fore_r": [("y", -0.5 - 0.3 * k)], "chest": [("y", 0.3 * k), ("z", -0.3 * k)], "pelvis": [("y", 0.2 * k)], "arm_l": [("y", -1.2 * k)], "skirt": [("y", 0.4 * k)]}

    def attack(t):
        # The thrust: spear driven forward, body stretched after it.
        k = blow(t, rise=0.3)
        return {"_root": (0.2 * k, 0, 0.18), "arm_r": [("y", 0.1 - 1.3 * k)], "fore_r": [("y", -0.8 + 0.7 * k)], "chest": [("y", 0.3 - 0.1 * k), ("z", -0.3 + 0.5 * k)], "pelvis": [("y", 0.35 * k)], "skirt": [("y", 0.7 * k)], "arm_l": [("y", 0.6 * k)]}

    def cast(t):
        # Both arms up to the sky, the cloak lifting.
        return {"_root": (0, 0, 0.3 + 0.06 * s(t, 2)), "arm_l": [("x", -0.9), ("y", -2.2 + 0.15 * s(t, 2))], "arm_r": [("x", 0.5), ("y", -1.8 + 0.15 * s(t, 2, 0.5))], "fore_l": [("y", -0.2)], "fore_r": [("y", -0.3)], "head": [("y", -0.35)], "chest": [("y", -0.15)], "skirt": [("x", 0.08 * s(t, 2)), ("y", -0.1)]}

    def leap(t):
        k = ease(t / 0.5)
        return {"_root": (0, 0, 0.2 + 0.4 * k), "skirt": [("y", 0.5 * k)], "arm_l": [("x", -0.6 * k)], "arm_r": [("y", -0.6 * k)]}

    def die(t):
        # The storm leaves it: it sags, drifts down, and lies spread on the floor.
        k = ease(t / 0.5)
        fall = ease((t - 0.35) / 0.5)
        return {"_root": (0, 0, 0.2 * (1 - k) - 0.4 * k + 0.5 * fall), "root": [("y", 1.4 * fall)], "chest": [("y", 0.45 * k)], "head": [("y", 0.45 * k)], "arm_l": [("x", -0.7 * k)], "arm_r": [("x", 0.7 * k)], "skirt": [("y", -0.5 * k)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 30, walk)
    lib.clip(arm, "windup", 20, windup)
    lib.clip(arm, "attack", 16, attack)
    lib.clip(arm, "cast", 36, cast)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 40, die)
    lib.drop_uvs()
    return arm


BUILDERS = {"herald": herald}
