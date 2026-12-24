"""
The Tidewarden, keeper of a drowned gate (a weekly rush master): a broad,
scaled figure of the deep, dark teal over a pale belly, under a crown of
coral, with shell pauldrons, a skirt of kelp, a ribbed shell shield on the
left arm and a long trident in the right. Its eyes and the trident's prongs
glow sea-blue.

Original design. Built like the creatures in creatures.py: a skeleton, a
body grown along it, rigid parts on bones, and the clips the game plays.
"""
import math
import random

import lib
from lib import boulder, chisel, cone, material, painted, s, sphere, tube
from creatures import blow, ease, flat, grade, hide, humanoid_bones, piece, stone, weigh

TEAL, BELLY, CORAL, SHELL = 0x1e4a52, 0x9ec8c0, 0xd0705a, 0xd8cdb4


def tidewarden():
    skin = painted("skin", rough=0.55)
    shell = painted("shell", rough=0.5)
    kelp = painted("kelp", rough=0.9)
    steel = painted("bronze", rough=0.35, metal=0.7)
    glow = material("accent", 0x40d0ff, emit=0x40d0ff, strength=5)
    H = 2.2
    bones = humanoid_bones(H, wide=1.25)
    bones.append(("skirt", (0, 0, H * 0.5), (0, 0, H * 0.2), "pelvis", 0, 0, False))
    arm = lib.armature("tidewarden", bones)
    body = lib.blob_body("tidewarden_body", bones, skin, blobs=[((0.02, 0, H * 0.7), (0.2, 0.26, 0.18)), ((0.06, 0, H * 0.86), (0.13, 0.13, 0.12))], bumps=0.015, keep=0.45)
    lib.paint(body, hide(TEAL, BELLY, mottle=0.22, freq=6, stripes=(0x12333a, 9, 0.5), seed=3))
    lib.bind(body, arm)
    coral = grade(0x8a3a30, 0xffb090, (0, 0, H * 0.9), 0.4)

    # The head: a heavy brow, gill fans at the jaw, a crown of coral branches.
    hz = H * 0.86
    piece(chisel(0.3, 0.03), skin, arm, "head", loc=(0.12, 0, hz + 0.04), scale=(0.1, 0.13, 0.04), name="brow", colour=flat(0x163a40), smooth=False)
    for side in (1, -1):
        piece(sphere(0.03, 8), glow, arm, "head", loc=(0.19, side * 0.06, hz), name=f"eye_{side}")
        piece(tube([(0, 0, 0), (-0.06, side * 0.1, 0.02), (-0.1, side * 0.16, -0.05)], [0.05, 0.04, 0.0], 5), skin, arm, "head", loc=(0.04, side * 0.1, hz - 0.06), name=f"gill_{side}", colour=flat(0x2a6a70))
    rnd = random.Random(4)
    for i in range(7):
        a = (i - 3) * 0.42
        base = (0.0 + math.cos(a) * 0.06, math.sin(a) * 0.11, hz + 0.1)
        top = (rnd.uniform(-0.05, 0.05), math.sin(a) * 0.08, 0.16 + 0.06 * (3 - abs(i - 3)) * 0.4 + rnd.uniform(0, 0.05))
        mid = (top[0] * 0.5 - 0.02, top[1] * 0.5, top[2] * 0.55)
        piece(tube([(0, 0, 0), mid, top], [0.028, 0.02, 0.0], 5), shell, arm, "head", loc=base, name=f"coral_{i}", colour=coral)

    # Shell pauldrons over each shoulder, a ridged plate on the chest, barnacles.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(boulder(0.12, seed=10 + side, subdiv=2), shell, arm, f"arm_{sd}", loc=(0, side * 0.33, H * 0.76), scale=(0.16, 0.14, 0.09), name=f"pauldron_{sd}", colour=stone(SHELL, 0xf0e8d8, var=0.08, seed=side), smooth=False)
        for j in range(3):
            piece(cone(0.03, 0.08, 6), shell, arm, f"arm_{sd}", loc=(-0.04 + j * 0.05, side * (0.36 + 0.03 * j), H * 0.79), rot=(side * -0.5, 0, 0), name=f"spine_{sd}{j}", colour=flat(0xf0e8d8))
        piece(tube([(0, 0, 0), (0.06, 0, -0.26)], [0.07, 0.06], 7), steel, arm, f"fore_{sd}", loc=(0.03, side * 0.36, H * 0.56), name=f"bracer_{sd}", colour=stone(0x6a5a3a, 0xb09a60, var=0.06), smooth=False)
    for j, z in enumerate((0.74, 0.68, 0.62)):
        piece(chisel(0.35, 0.01, seed=j), shell, arm, "chest", loc=(0.16, 0, H * z), scale=(0.05, 0.2 - j * 0.03, 0.04), name=f"plate_{j}", colour=stone(SHELL, 0xf0e8d8, var=0.06, seed=j), smooth=False)
    for j in range(6):
        a = rnd.uniform(-1.2, 1.2)
        piece(sphere(0.022, 6), shell, arm, "chest", loc=(math.cos(a) * 0.2, math.sin(a) * 0.24, H * rnd.uniform(0.6, 0.72)), name=f"barnacle_{j}", skin=0.022, colour=flat(0xc8c0a8))

    # A skirt of kelp strands from a bronze belt.
    piece(tube([(0, 0, 0), (0, 0, 0.06)], [0.2, 0.2], 12), steel, arm, "pelvis", loc=(0, 0, H * 0.5), name="belt", colour=stone(0x6a5a3a, 0xb09a60, var=0.06), smooth=False)
    for i in range(12):
        a = i / 12 * math.tau
        r = 0.2
        ln = rnd.uniform(0.38, 0.55)
        strand = piece(tube([(0, 0, 0), (math.cos(a) * 0.05, math.sin(a) * 0.05, -ln * 0.5), (math.cos(a) * 0.08 + rnd.uniform(-0.03, 0.03), math.sin(a) * 0.08, -ln)], [0.04, 0.035, 0.0], 4), kelp, arm, "skirt", loc=(math.cos(a) * r, math.sin(a) * r, H * 0.5), name=f"kelp_{i}", colour=grade(0x2a4a28, 0x6a8a3a, (0, 0, H * 0.5), 0.6))
        strand.parent_bone = "skirt"

    # The shield: a ribbed shell on the left forearm.
    piece(boulder(0.05, seed=31, subdiv=2), shell, arm, "fore_l", loc=(0.12, 0.44, H * 0.47), scale=(0.05, 0.22, 0.26), name="shield", colour=lambda p, n, i: lib.srgb(SHELL) if int((p.z * 30 + p.y * 10)) % 2 else lib.srgb(0xb8a888))
    piece(sphere(0.05, 8), glow, arm, "fore_l", loc=(0.16, 0.46, H * 0.47), scale=(0.6, 1, 1), name="pearl")

    # The trident, upright in the right hand at rest: a long bronze shaft, three glowing prongs.
    hx, hy, hz2 = 0.12, -0.4, H * 0.45
    piece(tube([(0, 0, -0.55), (0, 0, 1.05)], [0.025, 0.025], 7), steel, arm, "fore_r", loc=(hx, hy, hz2), name="shaft", colour=grade(0x4a3a22, 0xb09a60, (hx, hy, hz2 - 0.55), 1.6))
    piece(tube([(0, -0.14, 0), (0, 0.14, 0)], [0.025, 0.025], 6), steel, arm, "fore_r", loc=(hx, hy, hz2 + 1.05), name="crossbar", colour=flat(0xb09a60))
    for k, dy in enumerate((-0.13, 0.0, 0.13)):
        tall = 0.3 if dy == 0 else 0.22
        piece(tube([(0, 0, 0), (0, dy * 0.15, tall * 0.6), (0, 0, tall)], [0.022, 0.018, 0.0], 5), glow, arm, "fore_r", loc=(hx, hy + dy, hz2 + 1.05), name=f"prong_{k}")

    def stance(k=1.0):
        # Trident held upright before it, shield across the body.
        return {"arm_r": [("y", -0.35 * k)], "fore_r": [("y", -0.7 * k)], "arm_l": [("y", -0.3 * k), ("x", -0.2 * k)], "fore_l": [("y", -0.8 * k)]}

    def idle(t):
        return {**stance(), "chest": [("y", 0.04 * s(t)), ("z", 0.03 * s(t, 1, 0.25))], "head": [("z", 0.12 * s(t, 1, 0.3))], "skirt": [("x", 0.05 * s(t, 1, 0.2))], "_root": (0, 0, -0.012 * abs(s(t)))}

    def walk(t):
        pose = {**stance(), "_root": (0, 0, 0.03 * math.cos(2 * math.tau * t)), "chest": [("z", -0.12 * s(t))], "pelvis": [("z", 0.1 * s(t))], "skirt": [("y", 0.1 * s(t, 2))]}
        for sd, ph in (("l", 0), ("r", 0.5)):
            th = (t + ph) * math.tau
            pose[f"leg_{sd}"] = [("y", -0.45 * math.sin(th))]
            pose[f"shin_{sd}"] = [("y", 0.8 * max(0, math.cos(th)) ** 2)]
        return pose

    def windup(t):
        # The trident drawn back level at the hip, the body coiled to thrust.
        k = ease(t / 0.6)
        return {**stance(1 - k), "arm_r": [("y", -0.35 + 0.9 * k), ("z", -0.4 * k)], "fore_r": [("y", -0.7 - 0.9 * k)], "arm_l": [("y", -0.6 * k), ("x", -0.3 * k)], "fore_l": [("y", -0.8)], "chest": [("z", 0.45 * k)], "leg_l": [("y", -0.4 * k)], "shin_l": [("y", 0.4 * k)], "leg_r": [("y", 0.3 * k)], "_root": (-0.05 * k, 0, -0.06 * k)}

    def attack(t):
        # The thrust: the arm drives straight out, the body follows it.
        k = blow(t, rise=0.4)
        back = 1 - ease(t / 0.4)
        return {"arm_r": [("y", -0.35 + 0.9 * back - 1.25 * k), ("z", -0.4 * back + 0.25 * k)], "fore_r": [("y", -1.6 * back - 0.3 * (1 - k))], "arm_l": [("y", -0.5), ("x", -0.3)], "fore_l": [("y", -0.8)], "chest": [("z", 0.45 * back - 0.4 * k), ("y", 0.2 * k)], "leg_l": [("y", -0.6 * k)], "shin_l": [("y", 0.5 * k)], "leg_r": [("y", 0.45 * k)], "_root": (0.18 * k, 0, -0.08 * k)}

    def cast(t):
        # The trident lifted upright and the shield hand raised high, swaying: the sea answers.
        k = ease(t / 0.25) * (1 - ease((t - 0.85) / 0.15))
        return {"arm_r": [("y", -0.7 * k), ("x", 0.25 * k)], "fore_r": [("y", 0.35 * k)], "arm_l": [("y", -2.4 * k), ("x", -0.4 * k)], "fore_l": [("y", -0.6 * k)], "head": [("y", -0.3 * k)], "chest": [("y", -0.12 * k), ("z", 0.1 * s(t, 2))], "skirt": [("x", 0.1 * s(t, 2))], "_root": (0, 0, 0.04 * k * abs(s(t, 2)))}

    def leap(t):
        crouch = ease(t / 0.3) * (1 - ease((t - 0.3) / 0.3))
        air = ease((t - 0.3) / 0.4)
        return {**stance(), "_root": (0, 0, -0.12 * crouch), "leg_l": [("y", -0.5 * crouch - 0.8 * air)], "shin_l": [("y", 0.9 * crouch + 1.1 * air)], "leg_r": [("y", -0.5 * crouch - 0.3 * air)], "shin_r": [("y", 0.9 * crouch + 0.8 * air)], "arm_r": [("y", -0.35 - 1.6 * air)]}

    def die(t):
        # The trident falls; it sinks to its knees and over, as if into water.
        kneel = ease(t / 0.35)
        fall = ease((t - 0.4) / 0.45)
        return {"root": [("y", 1.45 * fall)], "_root": (0, 0, -0.5 * kneel * (1 - fall) + 0.22 * fall), "leg_l": [("y", -1.2 * kneel)], "leg_r": [("y", -1.2 * kneel)], "shin_l": [("y", 1.9 * kneel)], "shin_r": [("y", 1.9 * kneel)], "chest": [("y", 0.35 * kneel)], "head": [("y", 0.3 * kneel)], "arm_r": [("y", 0.3 * kneel), ("x", 0.6 * fall)], "arm_l": [("x", -0.6 * fall)], "fore_l": [("y", -0.4)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 34, walk)
    lib.clip(arm, "windup", 18, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 42, die)
    return arm


def built():
    arm = tidewarden()
    lib.drop_uvs()
    return arm


BUILDERS = {"tidewarden": built}
