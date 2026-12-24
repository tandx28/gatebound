"""
The Clockwork Magistrate, a master of the weekly rush: a broad brass
automaton in a dark judge's robe, a clock face for a chest whose hands glow,
a tall square cap, gears turning on its back, and a heavy gavel in its right
hand. It walks with a stiff, ticking gait; its windup raises the gavel, its
cast holds out a hand to stop the clock.

Built like the creatures in creatures.py (whose helpers it borrows).
"""
import math

import bpy

import lib
from creatures import blow, chisel, ease, flat, grade, hide, humanoid_bones, mixc, piece, ramp, stone, weigh
from lib import material, painted, s, sphere, srgb, tube

BRASS, DARK_BRASS, ROBE, ROBE_HEM, FACE = 0xb88a3a, 0x5a4220, 0x5a2220, 0x2e1412, 0xe8dcc0


def disc(r, depth, verts=24):
    return lambda: bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts)


def magistrate():
    metal = painted("brass", rough=0.35, metal=0.85)
    cloth = painted("robe", rough=0.8)
    glow = material("accent", 0xffc040, emit=0xffc040, strength=4)
    H = 2.4
    bones = humanoid_bones(H, wide=1.25)
    bones.append(("skirt", (0, 0, H * 0.5), (0, 0, H * 0.12), "pelvis", 0, 0, False))
    arm = lib.armature("magistrate", bones)
    body = lib.blob_body("magistrate_body", bones, metal, blobs=[((0, 0, H * 0.7), (0.24, 0.32, 0.2))], keep=0.45)
    lib.paint(body, stone(BRASS, 0xe0b860, var=0.06))
    lib.bind(body, arm)

    # A judge's robe from the chest down, open at the front over brass legs.
    top = H * 0.62
    rings = [top - i * 0.08 for i in range(13)]
    radii = [0.3 + (top - z) * 0.12 for z in rings]

    def robe_colour(p, n, i):
        return mixc(srgb(ROBE), srgb(ROBE_HEM), ramp(0.9, 0.35, p.z))

    tube([(0, 0, z) for z in rings], radii, 18)()
    robe = bpy.context.active_object
    robe.name = "robe"
    robe.data.materials.append(cloth)
    lib.paint(robe, robe_colour)
    weigh(robe, arm, lambda p: {"pelvis": ramp(0.8, 1.3, p.z), "skirt": 1 - ramp(0.8, 1.3, p.z)})

    # The clock face on the chest: a pale dial, a brass rim, twelve marks and two glowing hands.
    cz = H * 0.7
    piece(disc(0.2, 0.04, 28), metal, arm, "chest", loc=(0.27, 0, cz), rot=(0, math.pi / 2, 0), name="rim", colour=flat(DARK_BRASS))
    piece(disc(0.17, 0.05, 28), metal, arm, "chest", loc=(0.28, 0, cz), rot=(0, math.pi / 2, 0), name="dial", colour=flat(FACE))
    for k in range(12):
        a = k / 12 * math.tau
        piece(chisel(0.1, 0.0), metal, arm, "chest", loc=(0.31, math.cos(a) * 0.14, cz + math.sin(a) * 0.14), scale=(0.008, 0.012, 0.012), name=f"mark_{k}", colour=flat(0x2a2010))
    piece(chisel(0.1, 0.0), glow, arm, "chest", loc=(0.315, 0.0, cz + 0.05), scale=(0.008, 0.012, 0.06), name="hand_hour")
    piece(chisel(0.1, 0.0), glow, arm, "chest", loc=(0.315, 0.05, cz + 0.03), rot=(1.0, 0, 0), scale=(0.008, 0.01, 0.1), name="hand_minute")
    # Head: a brass mask with a lit visor, under a tall square cap with a tassel.
    hz = H * 0.85
    piece(chisel(0.25, 0.0), metal, arm, "head", loc=(0.04, 0, hz), scale=(0.11, 0.11, 0.13), name="mask", colour=stone(BRASS, 0xe0b860, var=0.05), smooth=False)
    piece(chisel(0.1, 0.0), glow, arm, "head", loc=(0.15, 0, hz + 0.02), scale=(0.01, 0.08, 0.012), name="visor")
    piece(chisel(0.1, 0.0), cloth, arm, "head", loc=(0.03, 0, hz + 0.22), scale=(0.13, 0.13, 0.1), name="cap", colour=flat(ROBE), smooth=False)
    piece(chisel(0.1, 0.0), cloth, arm, "head", loc=(0.03, 0, hz + 0.33), scale=(0.17, 0.17, 0.012), name="board", colour=flat(0x14120f), smooth=False)
    piece(sphere(0.025, 6), glow, arm, "head", loc=(0.03, 0.17, hz + 0.28), name="tassel")
    # Gears on its back, and broad brass shoulders.
    for k, (y, z, r) in enumerate(((0.12, H * 0.72, 0.13), (-0.1, H * 0.64, 0.1), (0.0, H * 0.56, 0.08))):
        piece(disc(r, 0.04, 12), metal, arm, "chest", loc=(-0.26, y, z), rot=(0, math.pi / 2, 0), name=f"gear_{k}", colour=stone(DARK_BRASS, BRASS, var=0.1), smooth=False)
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(sphere(0.16, 10), metal, arm, f"arm_{sd}", loc=(0, side * 0.34, H * 0.76), scale=(1.1, 1, 0.7), name=f"pauldron_{sd}", colour=stone(BRASS, 0xe0b860, var=0.06))
        piece(chisel(0.3, 0.01), metal, arm, f"fore_{sd}", loc=(0.12, side * 0.37, H * 0.44), scale=(0.07, 0.06, 0.06), name=f"fist_{sd}", colour=stone(DARK_BRASS), smooth=False)
        piece(chisel(0.3, 0.01), metal, arm, f"shin_{sd}", loc=(0.06, side * 0.14, 0.05), scale=(0.13, 0.07, 0.05), name=f"foot_{sd}", colour=stone(DARK_BRASS), smooth=False)
    # The gavel in the right hand: a short haft and a heavy drum head.
    gx, gy, gz = 0.14, -0.37, H * 0.44
    piece(tube([(0, 0, -0.06), (0, 0, 0.42)], [0.022, 0.02], 6), metal, arm, "fore_r", loc=(gx, gy, gz), name="haft", colour=flat(0x3a2a18))
    piece(disc(0.09, 0.32, 14), metal, arm, "fore_r", loc=(gx, gy, gz + 0.46), rot=(math.pi / 2, 0, 0), name="gavel", colour=grade(DARK_BRASS, BRASS, (gx, gy - 0.16, gz + 0.46), 0.32))
    for side in (1, -1):
        piece(disc(0.095, 0.03, 14), glow, arm, "fore_r", loc=(gx, gy + side * 0.16, gz + 0.46), rot=(math.pi / 2, 0, 0), name=f"band_{side}")

    def tick(t, n=4):
        """A stiff, stepped motion: eased only near each step."""
        x = t * n
        f = x - math.floor(x)
        return (math.floor(x) + ease(min(1.0, f * 3))) / n

    def walk(t):
        pose = {"_root": (0, 0, 0.03 * abs(math.cos(math.tau * t))), "chest": [("z", -0.08 * s(t))], "arm_r": [("y", -0.25)], "fore_r": [("y", -0.8)]}
        for sd, ph in (("l", 0), ("r", 0.5)):
            th = (tick(t) + ph) * math.tau
            pose[f"leg_{sd}"] = [("y", -0.45 * math.sin(th))]
            pose[f"shin_{sd}"] = [("y", 0.7 * max(0, math.cos(th)) ** 2)]
        pose["arm_l"] = [("y", 0.3 * s(tick(t), 1, 0.5))]
        return pose

    def idle(t):
        return {"chest": [("z", 0.06 * s(tick(t, 2)))], "head": [("z", 0.12 * s(tick(t, 4), 1, 0.25))], "arm_r": [("y", -0.25)], "fore_r": [("y", -0.8)], "arm_l": [("y", -0.1)]}

    def windup(t):
        # The gavel lifted high over its head.
        k = ease(t / 0.6)
        return {"arm_r": [("y", -0.25 - 2.6 * k)], "fore_r": [("y", -0.8 - 0.4 * k)], "chest": [("y", -0.18 * k)], "head": [("y", -0.1 * k)], "leg_l": [("y", -0.25 * k)], "shin_l": [("y", 0.3 * k)], "_root": (0, 0, -0.04 * k)}

    def attack(t):
        # It brings the gavel down on the floor before it.
        k = blow(t, rise=0.35)
        up = 1 - ease(t / 0.35)
        return {"arm_r": [("y", -2.85 * up - 1.4 * k)], "fore_r": [("y", -1.2 * up - 0.2 * k)], "chest": [("y", -0.18 * up + 0.4 * k)], "pelvis": [("y", 0.1 * k)], "leg_l": [("y", -0.5 * k)], "shin_l": [("y", 0.6 * k)], "_root": (0.08 * k, 0, -0.12 * k)}

    def cast(t):
        # One hand held out flat: the clock stops.
        k = ease(t / 0.25)
        return {"arm_l": [("y", -1.5 * k)], "fore_l": [("y", -0.1 * k)], "arm_r": [("y", -0.25)], "fore_r": [("y", -0.8)], "head": [("y", -0.1 * k), ("z", 0.04 * s(t, 3))], "chest": [("z", 0.15 * k)]}

    def leap(t):
        crouch = ease(t / 0.3) * (1 - ease((t - 0.3) / 0.3))
        air = ease((t - 0.3) / 0.4)
        return {"_root": (0, 0, -0.1 * crouch), "leg_l": [("y", -0.5 * crouch - 0.6 * air)], "shin_l": [("y", 0.8 * crouch + 0.9 * air)], "leg_r": [("y", -0.5 * crouch)], "shin_r": [("y", 0.8 * crouch + 0.6 * air)], "arm_r": [("y", -0.25 - 2.0 * air)]}

    def die(t):
        # It winds down: to its knees, then over onto its face.
        kneel = ease(t / 0.4)
        fall = ease((t - 0.45) / 0.45)
        return {"root": [("y", 1.45 * fall)], "_root": (0, 0, -0.45 * kneel * (1 - fall) + 0.2 * fall), "leg_l": [("y", -1.2 * kneel)], "leg_r": [("y", -1.2 * kneel)], "shin_l": [("y", 1.9 * kneel)], "shin_r": [("y", 1.9 * kneel)], "chest": [("y", 0.3 * kneel)], "head": [("y", 0.4 * kneel)], "arm_r": [("y", 0.3 * kneel)], "arm_l": [("x", -0.4 * fall)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 36, walk)
    lib.clip(arm, "windup", 20, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 30, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 42, die)
    lib.drop_uvs()
    return arm


BUILDERS = {"magistrate": magistrate}
