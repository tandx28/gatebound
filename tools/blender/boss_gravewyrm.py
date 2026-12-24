"""
The Gravewyrm (a weekly rush master): a great pale-bellied worm of an old
ossuary gate, its back armoured in plates of old bone, its blind head split
into four hooked mandibles round a throat that glows sickly green. At rest
its tail lies coiled on the floor and its front half stands raised, ready to
strike or dive.

Original design. Built like the creatures in creatures.py: a chain of bones
from the tail to the head, a body grown along it, plates and spines riding
on the bones, and the clips the game plays.
"""
import math

import lib
from lib import chisel, cone, material, painted, s, sphere, tube
from creatures import ease, flat, grade, hide, piece, stone

HIDE, BELLY, BONE = 0x5a5040, 0xb8a888, 0x847860

# The spine, tail to head: lying in a curve on the floor, then rising into a neck.
SPINE = [
    (-0.42, 0.46, 0.1),
    (-0.62, 0.18, 0.13),
    (-0.56, -0.18, 0.16),
    (-0.3, -0.36, 0.2),
    (0.0, -0.22, 0.24),
    (0.14, 0.0, 0.36),
    (0.25, 0.0, 0.6),
    (0.34, 0.0, 0.84),
    (0.54, 0.0, 0.96),
]
RADII = [0.05, 0.09, 0.13, 0.16, 0.18, 0.18, 0.165, 0.15, 0.14]
SEGS = len(SPINE) - 1


def gravewyrm():
    skin = painted("hide", rough=0.7)
    bone = painted("bone", rough=0.6)
    glow = material("accent", 0x90ff40, emit=0x90ff40, strength=5)
    bones = [("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False)]
    for i in range(SEGS):
        bones.append((f"seg{i}", SPINE[i], SPINE[i + 1], "root" if i == 0 else f"seg{i - 1}", RADII[i], RADII[i + 1]))
    head_at = SPINE[-1]
    bones.append(("head", head_at, (head_at[0] + 0.22, 0, head_at[2] - 0.04), f"seg{SEGS - 1}", RADII[-1], 0.1))
    for side in ("l", "r"):
        y = 0.06 if side == "l" else -0.06
        bones.append((f"jaw_{side}", (head_at[0] + 0.18, y, head_at[2] - 0.02), (head_at[0] + 0.36, y * 2.2, head_at[2] - 0.06), "head", 0, 0, False))
    arm = lib.armature("gravewyrm", bones)
    for side in ("l", "r"):
        arm.data.bones[f"jaw_{side}"].use_deform = False
    body = lib.blob_body("gravewyrm_body", bones, skin, blobs=[((head_at[0] + 0.1, 0, head_at[2]), (0.17, 0.15, 0.13))], bumps=0.02, keep=0.4)
    # Rings round the body: dark bands between the plates, pale beneath.
    lib.paint(body, hide(HIDE, BELLY, mottle=0.2, freq=5, stripes=(0x2a241c, 26, 0.55), seed=9))
    lib.bind(body, arm)

    # Plates of bone down the back, one or two per segment, and spines between them.
    for i in range(1, SEGS):
        a, b = SPINE[i], SPINE[i + 1]
        mid = tuple((a[k] + b[k]) / 2 for k in range(3))
        r = (RADII[i] + RADII[i + 1]) / 2
        dx, dz = b[0] - a[0], b[2] - a[2]
        pitch = -math.atan2(dz, math.hypot(dx, b[1] - a[1]))
        yaw = math.atan2(b[1] - a[1], dx)
        piece(chisel(0.3, 0.03, seed=i), bone, arm, f"seg{i}", loc=(mid[0], mid[1], mid[2] + r * 0.85), rot=(0, pitch, yaw), scale=(r * 0.72, r * 0.7, r * 0.2), name=f"plate_{i}", colour=stone(BONE, 0xa89c80, var=0.12, seed=i), smooth=False)
        piece(cone(r * 0.18, r * 0.9, 5), bone, arm, f"seg{i}", loc=(a[0], a[1], a[2] + r * 1.05), rot=(0, -0.5, 0), name=f"spine_{i}", colour=grade(0x6a5e4a, 0xc8bca0, (a[0], a[1], a[2] + r), r))
    # The head: a bony hood, four hooked mandibles, a glowing throat.
    hx, hz = head_at[0], head_at[2]
    piece(chisel(0.35, 0.03, seed=40), bone, arm, "head", loc=(hx + 0.08, 0, hz + 0.1), rot=(0, 0.25, 0), scale=(0.17, 0.15, 0.05), name="hood", colour=stone(0x6a604c, 0x9a8e74, var=0.08, seed=40), smooth=False)
    piece(sphere(0.07, 10), glow, arm, "head", loc=(hx + 0.22, 0, hz - 0.02), scale=(0.5, 1, 0.8), name="throat")
    for side, bn in ((1, "jaw_l"), (-1, "jaw_r")):
        for k, dz in enumerate((0.05, -0.07)):
            base = (hx + 0.2, side * 0.07, hz + dz)
            piece(tube([(0, 0, 0), (0.12, side * 0.08, dz * 0.6), (0.2, side * 0.02, dz * 0.2 - 0.02)], [0.03, 0.022, 0.0], 5), bone, arm, bn, loc=base, name=f"mandible_{side}{k}", colour=grade(0xb8a888, 0x3a3228, base, 0.24))
        piece(sphere(0.022, 6), glow, arm, "head", loc=(hx + 0.14, side * 0.12, hz + 0.06), name=f"pit_{side}")
    # The tail ends in a spike.
    t0 = SPINE[0]
    piece(cone(0.05, 0.2, 6), bone, arm, "seg0", loc=(t0[0] - 0.05, t0[1] + 0.08, t0[2]), rot=(0, -math.pi / 2, 1.0), name="tail_spike", colour=flat(0xd8ccb0))

    front = [f"seg{i}" for i in range(4, SEGS)]

    def coil(t, amp, speed=1.0):
        # A wave running down the body from the head to the tail.
        return {f"seg{i}": [("z", amp * (0.4 + 0.6 * i / SEGS) * s(t, speed, -i * 0.12))] for i in range(SEGS)}

    def jaws(k):
        return {"jaw_l": [("z", 0.5 * k)], "jaw_r": [("z", -0.5 * k)]}

    def idle(t):
        pose = coil(t, 0.06)
        pose["seg5"] = pose["seg5"] + [("y", 0.04 * s(t, 1, 0.2))]
        pose["head"] = [("z", 0.15 * s(t, 1, 0.3)), ("y", 0.05 * s(t, 2))]
        pose.update(jaws(0.15 + 0.1 * s(t, 2)))
        return pose

    def walk(t):
        pose = coil(t, 0.22, 1)
        pose["head"] = [("z", -0.1 * s(t, 1, 0.4))]
        pose["_root"] = (0.0, 0.0, 0.01 * s(t, 2))
        return pose

    def windup(t):
        # It rears back, the head high and drawn back, mandibles spreading.
        k = ease(t / 0.6)
        pose = {b: [("y", -0.22 * k)] for b in front}
        pose["seg3"] = [("y", -0.12 * k)]
        pose["head"] = [("y", 0.35 * k)]
        pose.update(jaws(0.9 * k))
        return pose

    def attack(t):
        # The strike: the neck drives down and forward, jaws snapping shut on the blow.
        k = ease(t / 0.35)
        back = 1 - k
        pose = {b: [("y", -0.22 * back + 0.2 * k)] for b in front}
        pose["seg3"] = [("y", -0.12 * back + 0.1 * k)]
        pose["head"] = [("y", 0.35 * back + 0.25 * k)]
        pose.update(jaws(0.9 * back + 0.1))
        pose["_root"] = (0.25 * k, 0, 0)
        return pose

    def cast(t):
        # Reared high and swaying, the throat open: spitting.
        k = ease(t / 0.25) * (1 - ease((t - 0.85) / 0.15))
        pose = {b: [("y", -0.18 * k), ("z", 0.12 * s(t, 2, -0.1 * j))] for j, b in enumerate(front)}
        pose["head"] = [("y", -0.25 * k)]
        pose.update(jaws(0.8 * k))
        return pose

    def leap(t):
        # It dives: the head turns down into the floor and the body follows.
        k = ease(t / 0.7)
        pose = {b: [("y", 0.35 * k)] for b in front}
        pose["head"] = [("y", 0.6 * k)]
        pose["_root"] = (0.1 * k, 0, -0.5 * k)
        return pose

    def die(t):
        # The front falls, the body curls tight and is still.
        k = ease(t / 0.6)
        pose = {f"seg{i}": [("z", 0.35 * k * (i / SEGS))] for i in range(SEGS)}
        for b in front:
            pose[b] = pose[b] + [("y", 0.32 * k)]
        pose["head"] = [("y", 0.4 * k), ("x", 0.6 * k)]
        pose.update(jaws(0.6 * k))
        return pose

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 36, walk)
    lib.clip(arm, "windup", 20, windup)
    lib.clip(arm, "attack", 16, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 40, die)
    return arm


def built():
    arm = gravewyrm()
    lib.drop_uvs()
    return arm


BUILDERS = {"gravewyrm": built}
