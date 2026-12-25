"""
Shared parts for the weekly rush's duellists and deceivers (boss_ashduelist,
boss_twins, boss_choir): a lean standing figure on the humanoid skeleton of
creatures.py, a coat or robe that rides the hips, and the seven clips the
game plays, in one of three ways of moving:

- "blade": one sword in the right hand. The wind-up draws it far back over
  the shoulder and holds there (the game holds a wind-up's last frame, so a
  held cut reads as a held cut); the attack is a long flat cut across.
- "twin": a short blade in each hand, crossed in the wind-up, both thrown
  out in the attack.
- "song": empty hands that rise to sing; the body floats a little above the
  floor and its robe sways.

All original designs; sizes in body units (the game fits each to its kind).
"""
import math

import lib
from lib import chisel, material, painted, s, sphere, tube
from creatures import blow, ease, flat, grade, hide, humanoid_bones, piece, stone


def figure(name, H, skin_back, skin_belly, slim=0.9):
    """The skeleton and the body grown along it, painted."""
    bones = humanoid_bones(H, wide=slim)
    arm = lib.armature(name, bones)
    flesh = painted(name + "_flesh", rough=0.7)
    body = lib.blob_body(name + "_body", bones, flesh, keep=0.45)
    lib.paint(body, hide(skin_back, skin_belly, mottle=0.08, freq=7))
    lib.bind(body, arm)
    return arm


def coat(arm, mat, colour, H, flare=0.24, length=0.42, top=0.56, name="coat", waist=0.085):
    """A skirt of cloth from the waist, wider at the hem: a long coat's tails or a robe."""
    z0 = H * top
    z1 = z0 - H * length
    piece(tube([(0, 0, 0), (0, 0, z1 - z0)], [H * waist, H * flare * 0.5], 10), mat, arm, "pelvis", loc=(-0.01, 0, z0), name=name, colour=colour, smooth=False)


def sword(arm, side, mat, glow, H, length=0.62, width=0.035, curve=0.06, colour=0xb8bcc6, edge=0xffffff, bone="fore", name="sword"):
    """A blade in one hand, pointing forward and a little down at rest, its edge lit."""
    sd = "l" if side > 0 else "r"
    hx, hy, hz = 0.12 * H / 2, side * 0.3 * H / 2, 0.88 * H / 2
    pts = [(0, 0, 0), (length * 0.5, 0, -curve * 0.3), (length, 0, curve)]
    piece(tube(pts, [width, width * 0.9, 0.0], 4), mat, arm, f"{bone}_{sd}", loc=(hx + 0.04, hy, hz), name=f"{name}_{sd}", colour=grade(colour, edge, (hx, hy, hz), length * 1.2), smooth=False)
    piece(tube([(0, 0, 0), (length * 0.92, 0, curve * 0.9)], [width * 0.25, width * 0.2], 4), glow, arm, f"{bone}_{sd}", loc=(hx + 0.05, hy, hz + width * 0.35), name=f"{name}_edge_{sd}")
    piece(tube([(0, 0, 0), (-0.13, 0, 0)], [0.022, 0.022], 6), mat, arm, f"{bone}_{sd}", loc=(hx + 0.04, hy, hz), name=f"{name}_grip_{sd}", colour=flat(0x1a1410))
    piece(chisel(0.2, 0.0), mat, arm, f"{bone}_{sd}", loc=(hx + 0.05, hy, hz), scale=(0.015, 0.06, 0.02), name=f"{name}_guard_{sd}", colour=flat(0x6a5a4a), smooth=False)


def walk_legs(t, pose, stride=0.5, knee=0.9):
    for sd, ph in (("l", 0), ("r", 0.5)):
        th = (t + ph) * math.tau
        pose[f"leg_{sd}"] = [("y", -stride * math.sin(th))]
        pose[f"shin_{sd}"] = [("y", knee * max(0, math.cos(th)) ** 2)]
    return pose


def clips(arm, style, hover=0.0):
    """The seven clips, in one of the three styles (see the module's doc)."""
    lift = (0, 0, hover)

    def up(pose, extra=(0, 0, 0)):
        r = pose.get("_root", (0, 0, 0))
        pose["_root"] = (r[0] + extra[0] + lift[0], r[1] + extra[1] + lift[1], r[2] + extra[2] + lift[2])
        return pose

    if style == "blade":
        def rest():
            # Sword low and forward, the free hand back: a duellist's ease.
            return {"arm_r": [("y", -0.35)], "fore_r": [("y", -0.5)], "arm_l": [("y", 0.2), ("x", -0.25)], "fore_l": [("y", -0.3)]}

        def idle(t):
            return up({**rest(), "chest": [("y", 0.03 * s(t)), ("z", -0.15)], "pelvis": [("z", 0.12)], "head": [("z", 0.12 + 0.05 * s(t, 1, 0.3))]}, (0, 0, -0.012 * abs(s(t))))

        def walk(t):
            p = {**rest(), "chest": [("z", -0.12 * s(t) - 0.15)], "pelvis": [("z", 0.1 * s(t) + 0.12)], "arm_l": [("y", 0.35 * s(t, 1, 0.5)), ("x", -0.2)]}
            return up(walk_legs(t, p, 0.6, 1.0), (0, 0, 0.03 * math.cos(2 * math.tau * t)))

        def windup(t):
            # Drawn far back over the right shoulder, the body coiled: held here.
            k = ease(t / 0.7)
            return up({"arm_r": [("y", -0.35 - 1.9 * k), ("z", -0.9 * k), ("x", 0.6 * k)], "fore_r": [("y", -0.5 - 0.9 * k)], "arm_l": [("y", -0.9 * k), ("x", -0.3)], "fore_l": [("y", -0.6 * k)], "chest": [("z", 0.7 * k), ("y", -0.12 * k)], "pelvis": [("z", 0.25 * k)], "leg_l": [("y", -0.5 * k)], "shin_l": [("y", 0.5 * k)], "leg_r": [("y", 0.35 * k)], "shin_r": [("y", 0.3 * k)]}, (0, 0, -0.08 * k))

        def attack(t):
            # A long flat cut, right to left across the body, the weight thrown forward.
            k = blow(t, rise=0.4)
            back = 1 - ease(t / 0.4)
            return up({"arm_r": [("y", -2.25 * back - 0.6 * k), ("z", -0.9 * back + 1.5 * k), ("x", 0.6 * back)], "fore_r": [("y", -1.4 * back - 0.15 * k)], "arm_l": [("y", 0.5 * k), ("x", -0.4)], "chest": [("z", 0.7 * back - 0.8 * k), ("y", 0.2 * k)], "pelvis": [("z", -0.3 * k)], "leg_l": [("y", -0.8 * k)], "shin_l": [("y", 0.6 * k)], "leg_r": [("y", 0.5 * k)]}, (0.2 * k, 0, -0.1 * k))

        def cast(t):
            # The guard: blade upright before the face, perfectly still but for breath.
            k = ease(t / 0.25)
            return up({"arm_r": [("y", -1.3 * k), ("z", 0.5 * k)], "fore_r": [("y", -1.2 * k), ("z", 0.3 * k)], "arm_l": [("y", -0.4 * k)], "fore_l": [("y", -1.0 * k)], "chest": [("y", 0.02 * s(t))], "leg_l": [("y", -0.3)], "shin_l": [("y", 0.35)]}, (0, 0, -0.04))

    elif style == "twin":
        def rest():
            return {"arm_r": [("y", -0.4), ("x", 0.15)], "fore_r": [("y", -0.7)], "arm_l": [("y", -0.4), ("x", -0.15)], "fore_l": [("y", -0.7)]}

        def idle(t):
            return up({**rest(), "chest": [("y", 0.04 * s(t))], "head": [("z", 0.06 * s(t, 1, 0.3))]}, (0, 0, -0.012 * abs(s(t))))

        def walk(t):
            p = {**rest(), "chest": [("z", -0.1 * s(t))], "pelvis": [("z", 0.08 * s(t))]}
            return up(walk_legs(t, p, 0.6, 1.0), (0, 0, 0.03 * math.cos(2 * math.tau * t)))

        def windup(t):
            # Both blades crossed before the chest, low in a crouch.
            k = ease(t / 0.7)
            return up({"arm_r": [("y", -1.0 * k - 0.4), ("z", 0.7 * k), ("x", 0.15)], "fore_r": [("y", -0.7 - 0.8 * k)], "arm_l": [("y", -1.0 * k - 0.4), ("z", -0.7 * k), ("x", -0.15)], "fore_l": [("y", -0.7 - 0.8 * k)], "chest": [("y", 0.2 * k)], "leg_l": [("y", -0.5 * k)], "shin_l": [("y", 0.8 * k)], "leg_r": [("y", -0.3 * k)], "shin_r": [("y", 0.7 * k)]}, (0, 0, -0.12 * k))

        def attack(t):
            # The blades thrown wide apart: a scissor cut.
            k = blow(t, rise=0.35)
            c = 1 - ease(t / 0.35)
            return up({"arm_r": [("y", -1.4 * c - 1.2 * k), ("z", 0.7 * c - 1.1 * k)], "fore_r": [("y", -1.5 * c - 0.2 * k)], "arm_l": [("y", -1.4 * c - 1.2 * k), ("z", -0.7 * c + 1.1 * k)], "fore_l": [("y", -1.5 * c - 0.2 * k)], "chest": [("y", 0.25 * k)], "leg_l": [("y", -0.7 * k)], "shin_l": [("y", 0.6 * k)], "leg_r": [("y", 0.4 * k)]}, (0.18 * k, 0, -0.08 * k))

        def cast(t):
            # One hand raised, the other blade low: calling her sister's light or dark.
            k = ease(t / 0.3)
            return up({**rest(), "arm_l": [("y", -2.6 * k), ("x", -0.2)], "fore_l": [("y", -0.3 * k)], "head": [("y", -0.2 * k)], "chest": [("y", -0.08 * k + 0.02 * s(t))]})

    else:
        def rest():
            return {"arm_r": [("y", -0.3), ("x", 0.35)], "fore_r": [("y", -0.8)], "arm_l": [("y", -0.3), ("x", -0.35)], "fore_l": [("y", -0.8)]}

        def idle(t):
            return up({**rest(), "chest": [("y", 0.05 * s(t))], "head": [("y", -0.06 * s(t))], "fore_r": [("y", -0.8 - 0.1 * s(t))], "fore_l": [("y", -0.8 - 0.1 * s(t, 1, 0.5))]}, (0, 0, 0.03 * s(t)))

        def walk(t):
            # It glides: the robe leans into the way it goes.
            return up({**rest(), "chest": [("y", 0.18)], "pelvis": [("y", 0.06)], "head": [("y", -0.1)]}, (0, 0, 0.03 * s(t, 2)))

        def windup(t):
            k = ease(t / 0.7)
            return up({"arm_r": [("y", -1.2 * k - 0.3), ("x", 0.9 * k + 0.35)], "fore_r": [("y", -0.8 - 0.4 * k)], "arm_l": [("y", -1.2 * k - 0.3), ("x", -0.9 * k - 0.35)], "fore_l": [("y", -0.8 - 0.4 * k)], "chest": [("y", -0.2 * k)], "head": [("y", -0.3 * k)]}, (0, 0, 0.06 * k))

        def attack(t):
            # The note released: arms flung forward and wide.
            k = blow(t, rise=0.35)
            return up({"arm_r": [("y", -1.5 - 0.3 * k), ("x", 1.2 - 0.9 * k)], "fore_r": [("y", -1.2 + 0.9 * k)], "arm_l": [("y", -1.5 - 0.3 * k), ("x", -1.2 + 0.9 * k)], "fore_l": [("y", -1.2 + 0.9 * k)], "chest": [("y", 0.25 * k)], "head": [("y", 0.15 * k)]}, (0.1 * k, 0, 0))

        def cast(t):
            # Singing: both arms raised and swaying, the head thrown back.
            k = ease(t / 0.25)
            return up({"arm_r": [("y", -2.4 * k), ("x", 0.4 + 0.15 * s(t))], "fore_r": [("y", -0.4 * k)], "arm_l": [("y", -2.4 * k), ("x", -0.4 - 0.15 * s(t))], "fore_l": [("y", -0.4 * k)], "head": [("y", -0.35 * k)], "chest": [("y", -0.12 * k + 0.03 * s(t))]}, (0, 0, 0.05 * k))

    def leap(t):
        crouch = ease(t / 0.3) * (1 - ease((t - 0.3) / 0.3))
        air = ease((t - 0.3) / 0.4)
        return up({**(windup(1.0) if style == "blade" else {}), "leg_l": [("y", -0.5 * crouch - 0.9 * air)], "shin_l": [("y", 0.9 * crouch + 1.2 * air)], "leg_r": [("y", -0.5 * crouch - 0.3 * air)], "shin_r": [("y", 0.9 * crouch + 0.9 * air)]}, (0, 0, -0.12 * crouch))

    def die(t):
        kneel = ease(t / 0.35)
        fall = ease((t - 0.4) / 0.45)
        return {"root": [("y", 1.45 * fall)], "_root": (0, 0, -0.5 * kneel * (1 - fall) + 0.2 * fall + hover * (1 - kneel)), "leg_l": [("y", -1.2 * kneel)], "leg_r": [("y", -1.2 * kneel)], "shin_l": [("y", 1.9 * kneel)], "shin_r": [("y", 1.9 * kneel)], "chest": [("y", 0.35 * kneel)], "head": [("y", 0.3 * kneel)], "arm_r": [("y", 0.3 * kneel), ("x", 0.5 * fall)], "arm_l": [("y", 0.3 * kneel), ("x", -0.5 * fall)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 30, walk)
    lib.clip(arm, "windup", 18, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 42, die)


def accent(colour, strength=4):
    """The model's one lit material (the game caps how bright an "accent" glows)."""
    return material("accent", colour, emit=colour, strength=strength)
