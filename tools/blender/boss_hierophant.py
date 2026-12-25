"""
The Bell Hierophant, a master of the weekly rush: a tall hovering priest in
ivory and gold, a bell hung in an arch over its crown, four lamps down its
chest (the four beats it keeps), and a staff with a bell at its head. When
it tolls (cast) it lifts the staff high and the bells swing.

Built like the creatures in creatures.py (whose helpers it borrows): a
skeleton, a body grown along it, a robe weighted by hand, rigid parts on
bones, and the clips the game plays.
"""
import math

import bpy

import lib
from creatures import blow, chisel, ease, flat, grade, hide, mixc, piece, ramp, stone, weigh
from lib import cone, material, painted, s, sphere, srgb, tube

IVORY, GOLD, TRIM, SKIN = 0xd8ccb0, 0xc89a3c, 0x4a3420, 0x3a2e26


def hierophant():
    cloth = painted("cloth", rough=0.75)
    bronze = painted("bronze", rough=0.35, metal=0.85)
    glow = material("accent", 0xffd060, emit=0xffd060, strength=4)
    H = 2.6
    sw = 0.28
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, 1.2), (0, 0, 1.5), "root", 0.22, 0.22),
        ("chest", (0, 0, 1.5), (0, 0, 2.02), "pelvis", 0.23, 0.27),
        ("head", (0.03, 0, 2.06), (0.06, 0, 2.34), "chest", 0.14, 0.12),
        ("skirt", (0, 0, 1.2), (0, 0, 0.3), "pelvis", 0, 0, False),
        ("bell", (0.03, 0, 2.62), (0.03, 0, 2.48), "head", 0, 0, False),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"arm_{side}", (0, y * sw, 1.94), (0.02, y * (sw + 0.06), 1.5), "chest", 0.09, 0.075),
            (f"fore_{side}", (0.02, y * (sw + 0.06), 1.5), (0.14, y * (sw + 0.08), 1.12), f"arm_{side}", 0.075, 0.06),
            (f"hand_{side}", (0.14, y * (sw + 0.08), 1.12), (0.2, y * (sw + 0.08), 0.98), f"fore_{side}", 0.04, 0.03, False),
        ]
    arm = lib.armature("hierophant", bones)
    sleeves = [((0.1, y * (sw + 0.08), 1.22), (0.12, 0.11, 0.17)) for y in (1, -1)]
    body = lib.blob_body("hierophant_body", bones, cloth, blobs=[((0, 0, 1.84), (0.28, 0.33, 0.2))] + sleeves, keep=0.5)
    lib.paint(body, hide(IVORY, 0xa89878, mottle=0.08, freq=6, seed=3))
    lib.bind(body, arm)

    # The robe: ivory, a gold band at the hem and a dark stole down the front.
    rings = [1.5 - i * 0.085 for i in range(15)]
    radii = [0.25 + (1.5 - z) * 0.16 + ((1.5 - z) ** 2) * 0.06 for z in rings]

    def robe_colour(p, n, i):
        a = math.atan2(p.y, p.x)
        if abs(a) < 0.3:
            return mixc(srgb(TRIM), srgb(GOLD), 0.15 if int(p.z / 0.18) % 2 else 0.0)
        c = mixc(srgb(IVORY), srgb(0x9a8a6a), ramp(1.4, 0.3, p.z) * 0.5)
        return mixc(c, srgb(GOLD), ramp(0.5, 0.36, p.z))

    tube([(0, 0, z) for z in rings], radii, 22)()
    robe = bpy.context.active_object
    robe.name = "robe"
    robe.data.materials.append(cloth)
    lib.paint(robe, robe_colour)
    weigh(robe, arm, lambda p: {"pelvis": ramp(0.9, 1.45, p.z), "skirt": 1 - ramp(0.9, 1.45, p.z)})

    # A face hidden by a gold mask with a lit slit, and a tall crown.
    piece(sphere(0.12, 12), bronze, arm, "head", loc=(0.1, 0, 2.18), scale=(0.55, 0.9, 1.05), name="mask", colour=stone(GOLD, 0xffe0a0, var=0.05))
    piece(chisel(0.1, 0.0), glow, arm, "head", loc=(0.17, 0, 2.2), scale=(0.01, 0.07, 0.01), name="slit")
    piece(tube([(0, 0, 0), (0, 0, 0.12), (0, 0, 0.2)], [0.13, 0.12, 0.09], 10), cloth, arm, "head", loc=(0.02, 0, 2.28), name="crown", colour=hide(IVORY, GOLD, mottle=0.05))
    # The arch over the crown, and its bell.
    for side in (1, -1):
        piece(tube([(0, 0, 0), (0, side * 0.02, 0.18), (0, 0, 0.3)], [0.018, 0.016, 0.014], 5), bronze, arm, "head", loc=(0.03, side * 0.11, 2.46), name=f"arch_{side}", colour=flat(GOLD))
    piece(cone(0.075, 0.12, 12), bronze, arm, "bell", loc=(0.03, 0, 2.62), rot=(math.pi, 0, 0), name="crown_bell", colour=grade(0x8a6420, GOLD, (0.03, 0, 2.66), 0.12))
    piece(sphere(0.022, 6), glow, arm, "bell", loc=(0.03, 0, 2.55), name="crown_tongue")
    # Four lamps down the chest: the beats it keeps.
    for k in range(4):
        piece(sphere(0.035 if k else 0.045, 8), glow, arm, "chest", loc=(0.27 - k * 0.006, 0, 1.92 - k * 0.11), name=f"lamp_{k}")
    # Shoulder mantle of gold scales.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(sphere(0.14, 10), bronze, arm, f"arm_{sd}", loc=(0, side * (sw + 0.02), 1.95), scale=(1.1, 1, 0.6), name=f"pauldron_{sd}", colour=stone(GOLD, 0xffe0a0, var=0.08))
        piece(sphere(0.05, 8), cloth, arm, f"hand_{sd}", loc=(0.19, side * (sw + 0.08), 1.04), name=f"hand_{sd}", colour=flat(SKIN))
    # The staff in the right hand, a bell hung from a hook at its head.
    hx, hy, hz = 0.19, -(sw + 0.08), 1.06
    piece(tube([(0, 0, -0.95), (0, 0, 0), (0, 0, 0.95)], [0.025, 0.025, 0.02], 6), bronze, arm, "hand_r", loc=(hx, hy, hz), name="staff", colour=grade(TRIM, GOLD, (hx, hy, hz - 0.95), 1.9))
    piece(tube([(0, 0, 0), (0.12, 0, 0.06), (0.16, 0, -0.04)], [0.02, 0.018, 0.016], 5), bronze, arm, "hand_r", loc=(hx, hy, hz + 0.95), name="hook", colour=flat(GOLD))
    piece(cone(0.11, 0.18, 14), bronze, arm, "hand_r", loc=(hx + 0.16, hy, hz + 0.84), rot=(math.pi, 0, 0), name="staff_bell", colour=grade(0x8a6420, GOLD, (hx + 0.16, hy, hz + 0.93), 0.18))
    piece(sphere(0.03, 6), glow, arm, "hand_r", loc=(hx + 0.16, hy, hz + 0.74), name="staff_tongue")

    def hover(t, k=1.0):
        return (0, 0, (0.16 + 0.04 * s(t)) * k)

    def idle(t):
        return {"_root": hover(t), "skirt": [("y", 0.04 * s(t, 1, 0.2))], "chest": [("y", 0.03 * s(t))], "head": [("z", 0.1 * s(t, 1, 0.3))], "bell": [("x", 0.15 * s(t, 2))], "arm_r": [("y", -0.15)], "fore_r": [("y", -0.4)], "arm_l": [("x", 0.05 * s(t))]}

    def walk(t):
        # It glides, the robe trailing and the crown bell swaying.
        return {"_root": hover(t * 2), "pelvis": [("y", 0.1)], "skirt": [("y", 0.25 + 0.05 * s(t, 2))], "bell": [("y", 0.3 * s(t, 2))], "arm_r": [("y", -0.1)], "fore_r": [("y", -0.4)], "arm_l": [("y", 0.2 + 0.05 * s(t))]}

    def windup(t):
        # The censer swing gathers: staff drawn back low across the body.
        k = ease(t / 0.6)
        return {"_root": hover(t), "arm_r": [("y", 0.6 * k), ("x", -0.6 * k)], "fore_r": [("y", -0.4 - 0.5 * k)], "chest": [("z", -0.5 * k), ("y", 0.1 * k)], "arm_l": [("y", -0.8 * k), ("x", -0.4 * k)], "head": [("z", -0.2 * k)], "bell": [("y", -0.4 * k)], "skirt": [("z", -0.2 * k)]}

    def attack(t):
        # The swing: the staff sweeps round in a wide arc.
        k = blow(t, rise=0.4)
        up = 1 - ease(t / 0.4)
        return {"_root": hover(t), "arm_r": [("y", 0.6 * up - 1.2 * k), ("x", -0.6 * up + 1.0 * k)], "fore_r": [("y", -0.9 * up - 0.2 * k)], "chest": [("z", -0.5 * up + 0.7 * k)], "skirt": [("z", 0.3 * k)], "bell": [("y", 0.6 * k)]}

    def cast(t):
        # The toll: the staff raised high and rung, the crown bell swinging hard.
        ring = s(t, 2)
        return {"_root": (0, 0, 0.22 + 0.04 * s(t, 2)), "arm_r": [("y", -2.6 + 0.15 * ring)], "fore_r": [("y", -0.2)], "arm_l": [("x", -1.0), ("y", -0.6)], "fore_l": [("y", -0.3)], "head": [("y", -0.25)], "chest": [("y", -0.1)], "bell": [("x", 0.6 * ring)], "skirt": [("x", 0.05 * s(t))]}

    def leap(t):
        k = ease(t / 0.5)
        return {"_root": (0, 0, 0.16 + 0.4 * k), "skirt": [("y", 0.25 * k)], "arm_l": [("x", -0.6 * k)], "arm_r": [("y", -1.0 * k)]}

    def die(t):
        # Its count stops: it sinks, the staff falls, and it lies folded on the floor.
        k = ease(t / 0.5)
        fall = ease((t - 0.35) / 0.5)
        return {"_root": (0, 0, 0.16 * (1 - k) - 0.45 * k + 0.55 * fall), "root": [("y", 1.4 * fall)], "chest": [("y", 0.45 * k)], "head": [("y", 0.4 * k)], "arm_l": [("x", -0.6 * k)], "arm_r": [("x", 0.6 * k)], "skirt": [("y", -0.5 * k)], "bell": [("x", 0.8 * k)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 40, walk)
    lib.clip(arm, "windup", 20, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 30, cast)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 40, die)
    lib.drop_uvs()
    return arm


BUILDERS = {"hierophant": hierophant}
