"""
Forgeheart, the Ember Colossus (a weekly rush master): a walking furnace of
riveted iron, hunched and huge. A grated firebox in its chest burns
white-gold, two chimney stacks rise from its back, its fists are anvils,
and seams of fire run between its plates. Its head is small and low, a
slotted helm sunk between the shoulders.

Original design. Built like the creatures in creatures.py: a skeleton, a
dark core grown along it, iron plates and parts riding on the bones, and
the clips the game plays.
"""
import math
import random

from mathutils import Vector

import lib
from lib import chisel, material, painted, sphere, tube
from creatures import blow, ease, flat, hide, piece, stone

IRON, RUST, SOOT = 0x52504c, 0x9a6440, 0x1a1412


def forgeheart():
    iron = painted("iron", rough=0.55, metal=0.6)
    core = painted("dark", rough=0.9)
    fire = material("accent", 0xffa040, emit=0xffa040, strength=5)
    H = 2.4
    g = 0.3
    sw, hw = 0.68, 0.26
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, H * 0.4), (0, 0, H * 0.55), "root", g, g * 1.1),
        ("chest", (0, 0, H * 0.55), (0.04, 0, H * 0.8), "pelvis", g * 1.35, g * 1.5),
        ("head", (0.2, 0, H * 0.78), (0.3, 0, H * 0.88), "chest", g * 0.4, g * 0.35),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"shoulder_{side}", (0, 0, H * 0.78), (0, y * sw, H * 0.8), "chest", g * 0.8, g * 0.75),
            (f"arm_{side}", (0, y * sw, H * 0.8), (0.06, y * sw * 1.08, H * 0.5), f"shoulder_{side}", g * 0.6, g * 0.5),
            (f"fore_{side}", (0.06, y * sw * 1.08, H * 0.5), (0.16, y * sw * 1.1, H * 0.2), f"arm_{side}", g * 0.55, g * 0.6),
            (f"hip_{side}", (0, 0, H * 0.42), (0, y * hw, H * 0.38), "pelvis", g * 0.7, g * 0.65),
            (f"leg_{side}", (0, y * hw, H * 0.38), (0.03, y * hw, H * 0.19), f"hip_{side}", g * 0.62, g * 0.58),
            (f"shin_{side}", (0.03, y * hw, H * 0.19), (0.06, y * hw, 0.04), f"leg_{side}", g * 0.58, g * 0.52),
        ]
    arm = lib.armature("forgeheart", bones)
    body = lib.blob_body("forgeheart_core", bones, core, blobs=[((0, 0, H * 0.68), (g * 1.4, g * 1.7, g * 1.2))], bumps=0.03, keep=0.28)
    lib.paint(body, hide(SOOT, 0x2a1a10, mottle=0.3, freq=5))
    lib.bind(body, arm)
    seed = [0]
    plate_colour = lambda sd: stone(IRON, RUST, var=0.12, seed=sd, top_k=0.55)

    def plate(bone, c, half, rot=(0, 0, 0), cut=0.18):
        seed[0] += 1
        r = random.Random(seed[0])
        tilt = tuple(a + r.uniform(-0.05, 0.05) for a in rot)
        return piece(chisel(cut, 0.05, seed=seed[0]), iron, arm, bone, loc=c, rot=tilt, scale=half, name=f"plate_{seed[0]}", colour=plate_colour(seed[0]), smooth=False)

    def rivets(bone, centre, normal, across, n=4, r=0.025):
        # A row of rivet heads across a plate.
        c, nv, av = Vector(centre), Vector(normal), Vector(across)
        for k in range(n):
            seed[0] += 1
            at = c + av * ((k - (n - 1) / 2) / max(1, n - 1)) + nv * 0.01
            piece(sphere(r, 6), iron, arm, bone, loc=tuple(at), name=f"rivet_{seed[0]}", colour=flat(0x5a5652))

    def seam(bone, pts, r=0.024):
        o = Vector(pts[0])
        seed[0] += 1
        piece(tube([tuple(Vector(p) - o) for p in pts], [r] * (len(pts) - 1) + [r * 0.4], 4), fire, arm, bone, loc=tuple(o), name=f"seam_{seed[0]}")

    # The firebox: a barrel chest of iron round a grate of glowing bars.
    zc = H * 0.68
    plate("chest", (-0.06, 0, zc + 0.1), (0.36, 0.52, 0.34))
    plate("pelvis", (0, 0, H * 0.46), (0.3, 0.38, 0.14))
    plate("chest", (0.27, 0, zc + 0.27), (0.12, 0.44, 0.08))
    plate("chest", (0.27, 0, zc - 0.2), (0.12, 0.44, 0.07))
    for side in (1, -1):
        plate("chest", (0.27, side * 0.34, zc + 0.03), (0.12, 0.1, 0.26))
    piece(chisel(0.1, 0.0), core, arm, "chest", loc=(0.3, 0, zc + 0.03), scale=(0.06, 0.25, 0.2), name="firebox", colour=flat(0x2a0a04))
    piece(chisel(0.15, 0.0), fire, arm, "chest", loc=(0.33, 0, zc + 0.03), scale=(0.02, 0.22, 0.17), name="fire")
    for k in range(5):
        y = (k - 2) * 0.1
        piece(tube([(0, 0, -0.19), (0, 0, 0.19)], [0.022, 0.022], 6), iron, arm, "chest", loc=(0.37, y, zc + 0.03), name=f"grate_{k}", colour=flat(0x2a2826))
    rivets("chest", (0.39, 0, zc + 0.3), (1, 0, 0), (0, 0.7, 0), n=4)
    rivets("chest", (0.39, 0, zc - 0.24), (1, 0, 0), (0, 0.7, 0), n=4)
    # Two chimney stacks on its back, mouths glowing.
    for side in (1, -1):
        base = (-0.3, side * 0.24, zc + 0.3)
        piece(tube([(0, 0, 0), (-0.04, side * 0.02, 0.4), (-0.06, side * 0.03, 0.62)], [0.09, 0.08, 0.1], 8), iron, arm, "chest", loc=base, name=f"stack_{side}", colour=stone(IRON, SOOT, var=0.08, seed=side, top_k=0.7), smooth=False)
        piece(tube([(0, 0, 0), (0, 0, 0.02)], [0.07, 0.07], 8), fire, arm, "chest", loc=(base[0] - 0.06, base[1] + side * 0.03, base[2] + 0.62), name=f"smoke_{side}")
    # The helm sunk between the shoulders, its slit burning.
    hz = H * 0.83
    plate("head", (0.26, 0, hz), (0.14, 0.14, 0.12), cut=0.28)
    piece(chisel(0.1, 0.0), fire, arm, "head", loc=(0.4, 0, hz + 0.01), scale=(0.01, 0.1, 0.012), name="slit")
    # Shoulders, arms and anvil fists.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        plate(f"shoulder_{sd}", (0.0, side * 0.66, H * 0.86), (0.3, 0.26, 0.2), rot=(side * 0.2, 0, 0))
        rivets(f"shoulder_{sd}", (0.0, side * 0.66, H * 0.86 + 0.2), (0, 0, 1), (0.4, 0, 0), n=3)
        plate(f"arm_{sd}", (0.03, side * 0.7, H * 0.66), (0.15, 0.15, 0.2))
        plate(f"fore_{sd}", (0.1, side * 0.72, H * 0.4), (0.17, 0.17, 0.16))
        # The anvil: a flat-topped block with a horn reaching forward.
        plate(f"fore_{sd}", (0.18, side * 0.74, H * 0.15), (0.24, 0.17, 0.12), cut=0.08)
        piece(tube([(0, 0, 0), (0.18, 0, -0.02), (0.28, 0, -0.05)], [0.09, 0.06, 0.0], 6), iron, arm, f"fore_{sd}", loc=(0.38, side * 0.74, H * 0.17), name=f"horn_{sd}", colour=flat(0x4a4642))
        plate(f"leg_{sd}", (0.02, side * 0.26, H * 0.3), (0.17, 0.16, 0.16))
        plate(f"shin_{sd}", (0.05, side * 0.26, H * 0.13), (0.18, 0.18, 0.13))
        plate(f"shin_{sd}", (0.12, side * 0.26, 0.05), (0.28, 0.2, 0.05))
        seam(f"shoulder_{sd}", [(0.22, side * 0.5, H * 0.9), (0.28, side * 0.6, H * 0.85), (0.3, side * 0.72, H * 0.88), (0.3, side * 0.82, H * 0.8)])
        seam(f"fore_{sd}", [(0.27, side * 0.64, H * 0.47), (0.27, side * 0.72, H * 0.4), (0.27, side * 0.68, H * 0.33)])
        seam(f"leg_{sd}", [(0.2, side * 0.2, H * 0.36), (0.2, side * 0.28, H * 0.3), (0.2, side * 0.24, H * 0.24)])

    def walk(t):
        # A siege's pace: the whole body heaves over each planted foot.
        pose = {"_root": (0, 0, 0.05 * math.cos(2 * math.tau * t)), "pelvis": [("x", 0.07 * lib.s(t))], "chest": [("z", 0.12 * lib.s(t)), ("x", -0.05 * lib.s(t))], "head": [("z", -0.08 * lib.s(t))]}
        for sd, ph in (("l", 0), ("r", 0.5)):
            th = (t + ph) * math.tau
            pose[f"leg_{sd}"] = [("y", -0.42 * math.sin(th))]
            pose[f"shin_{sd}"] = [("y", 0.65 * max(0, math.cos(th)) ** 2)]
            pose[f"arm_{sd}"] = [("y", 0.3 * math.sin(th))]
            pose[f"fore_{sd}"] = [("y", -0.2 - 0.1 * math.sin(th))]
        return pose

    def idle(t):
        return {"chest": [("y", 0.04 * lib.s(t))], "head": [("z", 0.1 * lib.s(t, 1, 0.3))], "fore_l": [("y", -0.15)], "fore_r": [("y", -0.15)], "_root": (0, 0, -0.012 * abs(lib.s(t)))}

    def windup(t):
        # Both anvils raised high overhead: the slam is coming.
        k = ease(t / 0.6)
        return {"arm_l": [("y", -2.6 * k), ("x", -0.2 * k)], "arm_r": [("y", -2.6 * k), ("x", 0.2 * k)], "fore_l": [("y", -0.5 * k)], "fore_r": [("y", -0.5 * k)], "chest": [("y", -0.25 * k)], "head": [("y", -0.15 * k)], "leg_l": [("y", -0.3 * k)], "shin_l": [("y", 0.45 * k)], "leg_r": [("y", -0.3 * k)], "shin_r": [("y", 0.45 * k)], "_root": (0, 0, -0.08 * k)}

    def attack(t):
        k = blow(t, rise=0.35)
        up = 1 - ease(t / 0.35)
        return {"arm_l": [("y", -2.6 * up - 1.1 * k)], "arm_r": [("y", -2.6 * up - 1.1 * k)], "fore_l": [("y", -0.5 * up - 0.3 * k)], "fore_r": [("y", -0.5 * up - 0.3 * k)], "chest": [("y", -0.25 * up + 0.55 * k)], "pelvis": [("y", 0.1 * k)], "leg_l": [("y", -0.5 * k)], "shin_l": [("y", 0.7 * k)], "leg_r": [("y", -0.5 * k)], "shin_r": [("y", 0.7 * k)], "_root": (0, 0, -0.18 * k)}

    def cast(t):
        # Chest thrown out and arms flung wide: drawing breath, or the core laid open.
        k = ease(t / 0.25) * (1 - ease((t - 0.85) / 0.15))
        return {"arm_l": [("x", -1.0 * k), ("y", -0.3 * k)], "arm_r": [("x", 1.0 * k), ("y", -0.3 * k)], "fore_l": [("y", -0.4 * k)], "fore_r": [("y", -0.4 * k)], "chest": [("y", -0.28 * k)], "head": [("y", -0.3 * k)], "_root": (0, 0, 0.02 * k * lib.s(t, 2))}

    def leap(t):
        crouch = ease(t / 0.3) * (1 - ease((t - 0.3) / 0.3))
        air = ease((t - 0.3) / 0.4)
        return {"_root": (0, 0, -0.15 * crouch), "leg_l": [("y", -0.5 * crouch - 0.6 * air)], "leg_r": [("y", -0.5 * crouch - 0.6 * air)], "shin_l": [("y", 0.8 * crouch + 1.0 * air)], "shin_r": [("y", 0.8 * crouch + 1.0 * air)], "arm_l": [("y", -2.2 * air)], "arm_r": [("y", -2.2 * air)], "chest": [("y", 0.2 * crouch - 0.15 * air)]}

    def die(t):
        # The fire gutters: down on its knees, then over on its face.
        kneel = ease(t / 0.35)
        fall = ease((t - 0.35) / 0.45)
        return {"root": [("y", 1.45 * fall)], "_root": (0, 0, -0.32 * kneel * (1 - fall) + 0.34 * fall), "leg_l": [("y", -1.0 * kneel)], "leg_r": [("y", -1.0 * kneel)], "shin_l": [("y", 1.5 * kneel)], "shin_r": [("y", 1.5 * kneel)], "chest": [("y", 0.25 * kneel)], "arm_l": [("x", 0.7 * fall), ("y", -0.5 * fall)], "arm_r": [("x", -0.7 * fall), ("y", -0.5 * fall)], "head": [("z", 0.4 * fall)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 44, walk)
    lib.clip(arm, "windup", 22, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 42, die)
    return arm


def built():
    arm = forgeheart()
    lib.drop_uvs()
    return arm


BUILDERS = {"forgeheart": built}
