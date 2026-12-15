"""
The game's creatures, built in Blender: the kinds that are not people or
skeletons (those use the KayKit models), and the two bosses drawn their own
way, the Knight Commander and the Redactor. Each is a skeleton with a body
grown along it, rigid parts (horns, plates, runes) riding on its bones, and
the clips the game plays: idle, walk, windup, attack, cast, leap, die.

Clip timing the game relies on (src/render/models.ts):
- idle, walk and cast loop; every other clip plays once and holds its last
  frame, so a wind-up ends on its clearest warning, a leap on its flight
  pose and a death on the body at rest on the floor.
- attack is not played but held at the point the simulation's swing has
  reached, which is 0.7 of the way through; the blow is at its fullest from
  about 0.45 to 0.85.

Bodies are painted (vertex colours), not one flat colour: darker over the
back than underneath, mottled, striped, cut stone shaded face by face.

All original designs. Sizes are body units; the game fits each model to the
footprint the simulation gives that kind.
"""
import math
import random

import bpy
from mathutils import Matrix, Vector, noise

import lib
from lib import boulder, chisel, cone, material, painted, part, s, sphere, srgb, tube

PI = math.pi


# Colour and timing helpers ------------------------------------------------

def mixc(a, b, k):
    return tuple(x + (y - x) * k for x, y in zip(a, b))


def mul(c, k):
    return tuple(x * k for x in c)


def ramp(a, b, x):
    """0 below a, 1 above b, smooth between."""
    k = min(1.0, max(0.0, (x - a) / (b - a)))
    return k * k * (3 - 2 * k)


def ease(x):
    return ramp(0.0, 1.0, x)


def blow(t, rise=0.45, hold=0.85):
    """A strike's strength through its clip: up by `rise`, held, then easing off."""
    return ease(t / rise) if t < hold else 1 - 0.6 * ease((t - hold) / (1 - hold))


def hide(back, belly, mottle=0.16, freq=2.6, stripes=None, seed=0):
    """
    Colour for a living body: darker over the back, paler underneath, and
    mottled. `stripes` = (colour, how many per unit along the body, strength)
    lays bands across the back only.
    """
    B, L = srgb(back), srgb(belly)
    off = Vector((seed * 7.1, seed * 3.3, seed * 1.7))
    S = srgb(stripes[0]) if stripes else None

    def at(p, n, i):
        c = mixc(B, L, ramp(-0.25, 0.55, -n.z))
        c = mul(c, 1 + mottle * noise.noise(p * freq + off))
        if S:
            wave = math.sin(p.x * stripes[1] + noise.noise(p * 1.7 + off) * 1.6)
            c = mixc(c, S, ramp(0.25, 0.75, wave) * ramp(-0.1, 0.5, n.z) * stripes[2])
        return c
    return at


def stone(base, top=None, var=0.13, under=0.55, seed=0, top_k=0.85):
    """
    Colour for cut stone or plate: each face its own shade, the faces that
    look up catching dust (or moss), those that look down in shadow.
    """
    C = srgb(base)
    T = srgb(top) if top else mul(C, 1.3)

    def at(p, n, i):
        c = mul(C, random.Random(i * 7919 + seed).uniform(1 - var, 1 + var))
        c = mixc(c, T, ramp(0.45, 0.9, n.z) * top_k)
        return mul(c, 1 - (1 - under) * ramp(0.1, 0.9, -n.z))
    return at


def grade(base, tip, start, length):
    """Colour that runs from `base` at `start` to `tip` `length` away: horns, claws, tusks."""
    A, Z = srgb(base), srgb(tip)
    o = Vector(start)
    return lambda p, n, i: mixc(A, Z, ramp(0.0, 1.0, (p - o).length / length))


def flat(h):
    c = srgb(h)
    return lambda p, n, i: c


def piece(mesh_fn, mat, arm, bone, loc, rot=(0, 0, 0), scale=(1, 1, 1), name="part", skin=0.0, colour=None, smooth=True):
    """
    A rigid part on a bone (lib.part), shaded flat if cut, and painted when its
    material takes painted colour (it must be: an unpainted one shows white).
    """
    obj = part(mesh_fn, mat, arm, bone, loc=loc, rot=rot, scale=scale, name=name, skin=skin)
    if not smooth:
        bpy.ops.object.shade_flat()
    if colour is not None:
        lib.paint(obj, colour if callable(colour) else flat(colour))
    return obj


def no_deform(arm, names):
    """Bones that carry rigid parts only: the body is never weighted to them."""
    for n in names:
        arm.data.bones[n].use_deform = False


def weigh(obj, arm, weights):
    """
    Bind a mesh to chosen bones by hand: `weights(point)` gives {bone: weight}.
    For a robe or skirt, which automatic weights would hand to whatever bone
    happens to hang near it (a hand at the hip).
    """
    groups = {}
    for v in obj.data.vertices:
        for bone, wgt in weights(obj.matrix_world @ v.co).items():
            if wgt <= 0:
                continue
            g = groups.get(bone) or obj.vertex_groups.new(name=bone)
            groups[bone] = g
            g.add([v.index], wgt, "REPLACE")
    world = obj.matrix_world.copy()
    obj.parent = arm
    obj.matrix_world = world
    mod = obj.modifiers.new("skin", "ARMATURE")
    mod.object = arm


# Four-legged creatures ----------------------------------------------------

def quad(L, H, g, w, neck=0.35, head=0.3, tail=0.45, legs=0.55, rise=0.0):
    """
    A four-legged skeleton: L long, the back H high, girth g, the feet w
    apart, the neck lifted by `rise`. Bone tuples: (name, head, tail, parent,
    r_head, r_tail[, flesh]). The hind legs bend back at the hock, as a
    hunting animal's do.
    """
    xb, xs = -0.36 * L, 0.36 * L
    nz = H * (1.1 + rise)
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1 * H), None, 0, 0, False),
        ("pelvis", (-0.5 * L, 0, H * 0.98), (xb, 0, H), "root", g * 0.75, g * 0.9),
        ("back", (xb, 0, H), (0, 0, H * 1.04), "pelvis", g * 0.9, g),
        ("chest", (0, 0, H * 1.04), (xs, 0, H * 1.08), "back", g, g * 1.1),
        ("withers", (xs, 0, H * 1.08), (0.5 * L, 0, H * 1.1), "chest", g * 1.1, g * 0.8),
        ("neck", (0.5 * L, 0, H * 1.1), (0.5 * L + neck * L, 0, nz), "withers", g * 0.75, g * 0.55),
        ("head", (0.5 * L + neck * L, 0, nz), (0.5 * L + (neck + head) * L, 0, nz - H * 0.18), "neck", g * 0.6, g * 0.32),
        ("tail", (-0.5 * L, 0, H * 0.98), (-0.5 * L - tail * L, 0, H * 0.85), "pelvis", g * 0.35, g * 0.08),
    ]
    knee = H * legs
    for side, y in (("l", w), ("r", -w)):
        bones.append((f"leg_f{side}", (xs, y * 0.55, H * 0.95), (xs - 0.02 * L, y, knee), "chest", g * 0.55, g * 0.3))
        bones.append((f"shin_f{side}", (xs - 0.02 * L, y, knee), (xs + 0.02 * L, y, 0.03 * H), f"leg_f{side}", g * 0.28, g * 0.2))
        bones.append((f"leg_b{side}", (xb, y * 0.55, H * 0.95), (xb + 0.08 * L, y, knee), "back", g * 0.62, g * 0.32))
        bones.append((f"shin_b{side}", (xb + 0.08 * L, y, knee), (xb - 0.04 * L, y, 0.03 * H), f"leg_b{side}", g * 0.3, g * 0.2))
    return bones


def feet_of(bones):
    """Where each leg meets the ground: {leg: (x, y)}."""
    return {b[0][5:]: (b[2][0], b[2][1]) for b in bones if b[0].startswith("shin_")}


LEGS = ("fl", "fr", "bl", "br")


def quad_clips(arm, gait=1.0, lunge=0.3, bound=False, windup=None, attack=None, g=0.35, extra=None):
    """
    The clips every four-legged creature shares. A trot moves the diagonal
    pairs together; a bound (`bound`) the front pair then the back, with the
    spine flexing between. `windup` and `attack` replace the shared ones;
    `extra(t)` adds to the idle and the walk (a rider sitting the stride).
    """
    phase = {"fl": 0, "fr": 0.08, "bl": 0.5, "br": 0.58} if bound else {"fl": 0, "br": 0, "fr": 0.5, "bl": 0.5}
    swing = 0.55 if bound else 0.5

    def walk(t):
        pose = {
            "_root": (0, 0, 0.035 * math.cos(2 * math.tau * t) + (0.04 * s(t, 1, 0.1) if bound else 0)),
            "back": [("y", (0.16 if bound else 0.04) * s(t, 1, 0.2))],
            "pelvis": [("y", (-0.12 if bound else -0.03) * s(t, 1, 0.2)), ("x", 0.04 * s(t))],
            "chest": [("x", -0.04 * s(t))],
            "neck": [("y", 0.08 * s(t, 2, 0.1))],
            "head": [("y", -0.06 * s(t, 2, 0.1))],
            "tail": [("z", 0.3 * s(t)), ("y", -0.1 * s(t, 2))],
        }
        for leg, ph in phase.items():
            th = (t + ph) * math.tau
            pose[f"leg_{leg}"] = [("y", -swing * gait * math.sin(th))]
            # The joint folds as the foot travels forward off the ground.
            fold = max(0.0, math.cos(th))
            pose[f"shin_{leg}"] = [("y", (0.9 if leg[0] == "f" else -0.7) * gait * fold * fold)]
        return pose

    def idle(t):
        return {
            "back": [("y", 0.025 * s(t))],
            "chest": [("y", -0.03 * s(t))],
            "neck": [("y", 0.06 * s(t)), ("z", 0.14 * s(t, 1, 0.25))],
            "head": [("z", 0.08 * s(t, 2))],
            "tail": [("z", 0.3 * s(t, 2)), ("y", -0.1 * s(t))],
            "_root": (0, 0, 0.012 * s(t)),
        }

    def crouch(t):
        # Low on bent legs, head down, tail up: the beast gathering itself.
        k = ease(t / 0.6)
        return {
            "_root": (-0.08 * k, 0, -0.12 * k),
            "pelvis": [("y", 0.12 * k)],
            "back": [("y", -0.1 * k)],
            "neck": [("y", 0.4 * k)],
            "head": [("y", 0.2 * k)],
            "leg_fl": [("y", 0.35 * k)], "leg_fr": [("y", 0.35 * k)],
            "shin_fl": [("y", -0.55 * k)], "shin_fr": [("y", -0.55 * k)],
            "leg_bl": [("y", -0.4 * k)], "leg_br": [("y", -0.4 * k)],
            "shin_bl": [("y", 0.55 * k)], "shin_br": [("y", 0.55 * k)],
            "tail": [("y", -0.5 * k)],
        }

    def strike(t):
        # Stretched out in the lunge: front legs reaching, back legs driving.
        k = blow(t)
        return {
            "_root": (lunge * k, 0, 0.06 * k),
            "back": [("y", -0.08 * k)],
            "neck": [("y", 0.25 * k)],
            "head": [("y", 0.15 * k)],
            "leg_fl": [("y", -0.85 * k)], "leg_fr": [("y", -0.7 * k)],
            "shin_fl": [("y", 0.3 * k)], "shin_fr": [("y", 0.5 * k)],
            "leg_bl": [("y", 0.7 * k)], "leg_br": [("y", 0.85 * k)],
            "shin_bl": [("y", -0.2 * k)], "shin_br": [("y", -0.1 * k)],
            "tail": [("y", -0.35 * k)],
        }

    def leap(t):
        # Ends in flight and is held there while the game carries it through the air.
        k = ease(t / 0.5)
        return {
            "back": [("y", -0.12 * k)],
            "neck": [("y", -0.15 * k)],
            "leg_fl": [("y", -1.05 * k)], "leg_fr": [("y", -0.95 * k)],
            "shin_fl": [("y", 0.7 * k)], "shin_fr": [("y", 0.8 * k)],
            "leg_bl": [("y", 0.95 * k)], "leg_br": [("y", 1.05 * k)],
            "shin_bl": [("y", -0.4 * k)], "shin_br": [("y", -0.4 * k)],
            "tail": [("y", -0.3 * k)],
        }

    def roar(t):
        k = math.sin(t * PI)
        return {"neck": [("y", -0.45 * k)], "head": [("y", -0.25 * k)], "_root": (-0.05 * k, 0, 0), "leg_fl": [("y", -0.3 * k)], "shin_fl": [("y", 0.6 * k)], "tail": [("y", -0.4 * k)]}

    def die(t):
        # The legs give, then it rolls onto its side and lies still.
        k = ease((t - 0.15) / 0.5)
        buckle = ease(t / 0.3)
        legs = {}
        for leg in LEGS:
            limp = 0.25 if leg[0] == "f" else -0.25
            legs[f"leg_{leg}"] = [("y", limp * k + 0.2 * buckle * (1 - k))]
            legs[f"shin_{leg}"] = [("y", limp * 0.8 * k)]
        return {
            "root": [("x", PI / 2 * k)],
            "_root": (0, 0, -0.12 * buckle * (1 - k) + g * 1.05 * k),
            "neck": [("y", 0.35 * k), ("z", 0.3 * k)],
            "head": [("y", 0.2 * k)],
            "tail": [("z", -0.3 * k)],
            **legs,
        }

    add = extra or (lambda t: {})
    lib.clip(arm, "idle", 60, lambda t: {**idle(t), **add(t)})
    lib.clip(arm, "walk", int((20 if bound else 24) / gait), lambda t: {**walk(t), **add(t)})
    lib.clip(arm, "windup", 18, windup or crouch)
    lib.clip(arm, "attack", 18, attack or strike)
    lib.clip(arm, "cast", 30, roar)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 36, die)


def hooves(arm, bones, mat, colour, r=0.1, tall=0.12):
    for leg, (x, y) in feet_of(bones).items():
        piece(tube([(0, 0, tall), (0, 0, tall * 0.35), (0.02, 0, 0)], [r * 0.85, r, r * 1.05], 8), mat, arm, f"shin_{leg}", loc=(x, y, 0), name=f"hoof_{leg}", colour=colour, smooth=False)


def claws(arm, bones, mat, length=0.16, r=0.035):
    for leg, (x, y) in feet_of(bones).items():
        for k in (-1, 0, 1):
            start = (x + 0.04, y + k * 0.05, 0.04)
            piece(tube([(0, 0, 0.02), (length * 0.6, k * 0.02, 0.0), (length, k * 0.03, -0.03)], [r, r * 0.7, 0], 5), mat, arm, f"shin_{leg}", loc=start, name=f"claw_{leg}{k}", colour=grade(0x6a6050, 0xe8e0cc, start, length))


def charger():
    """A boar-like ram of the low gates: a bristled hump, a plate of bone on the brow, two great horns and tusks."""
    skin = painted("hide", rough=0.85)
    horn = painted("horn", rough=0.45)
    bone_m = painted("plate", rough=0.55, metal=0.1)
    eye = material("accent", 0xff5a20, emit=0xff5a20, strength=6)
    bones = quad(L=2.0, H=1.15, g=0.36, w=0.3, neck=0.15, head=0.34, tail=0.2, legs=0.52)
    arm = lib.armature("charger", bones)
    # The hump over the shoulders, a heavy jowl and a blunt snout.
    body = lib.blob_body("charger_body", bones, skin, blobs=[((0.42, 0, 1.38), (0.6, 0.42, 0.42)), ((1.1, 0, 0.98), (0.28, 0.25, 0.24)), ((1.62, 0, 0.92), (0.2, 0.17, 0.15))], bumps=0.035, keep=0.5)
    lib.paint(body, hide(0x4a3022, 0x9a7656, mottle=0.2, seed=1))
    lib.bind(body, arm)
    hx, hz = 1.42, 1.24
    piece(boulder(0.12, seed=3), bone_m, arm, "head", loc=(hx, 0, hz), scale=(0.3, 0.3, 0.13), rot=(0, -0.25, 0), name="brow", colour=stone(0x8a7a62, 0xb8a888), smooth=False)
    # A mane of bristles from the brow back over the hump to the rump.
    for i in range(14):
        x = 1.15 - i * 0.16
        bone = "chest" if x > 0 else "back" if x > -0.72 else "pelvis"
        tall = 0.34 - abs(i - 4) * 0.02
        piece(tube([(0, 0, 0), (-0.08, 0, tall * 0.6), (-0.18, 0, tall)], [0.07, 0.04, 0], 5), skin, arm, bone, loc=(x, (i % 2 - 0.5) * 0.1, 1.7), name=f"bristle_{i}", skin=0.05, colour=grade(0x2a1a10, 0x5a4030, (x, 0, 1.4), 0.6))
    for side in (1, -1):
        base = (hx + 0.05, side * 0.24, hz + 0.02)
        piece(tube([(0, 0, 0), (0.02, side * 0.2, 0.14), (0.22, side * 0.36, 0.18), (0.48, side * 0.34, 0.08), (0.66, side * 0.22, 0.04)], [0.11, 0.095, 0.075, 0.045, 0.0], 8), horn, arm, "head", loc=base, name=f"horn_{side}", colour=grade(0x5a4a38, 0xeadcc0, base, 0.85))
        tusk = (1.66, side * 0.12, 0.86)
        piece(tube([(0, 0, 0), (0.08, side * 0.05, 0.06), (0.13, side * 0.09, 0.17)], [0.045, 0.034, 0], 6), horn, arm, "head", loc=tusk, name=f"tusk_{side}", colour=grade(0xb8a888, 0xf4ecd8, tusk, 0.2))
        piece(sphere(0.06, 8), eye, arm, "head", loc=(1.5, side * 0.2, 1.1), name=f"eye_{side}", skin=0.06)
    hooves(arm, bones, horn, stone(0x1e1813, 0x3a3028), r=0.11)
    piece(tube([(0, 0, 0), (-0.12, 0, -0.1), (-0.18, 0, -0.22)], [0.07, 0.08, 0.0], 6), skin, arm, "tail", loc=(-1.36, 0, 0.97), name="tuft", colour=flat(0x24160e))

    def charge_up(t):
        # Head down behind the horns, one forehoof raised to paw: the charge is coming.
        k = ease(t / 0.55)
        paw = ease((t - 0.4) / 0.4)
        return {
            "_root": (-0.12 * k, 0, -0.08 * k),
            "pelvis": [("y", 0.1 * k)],
            "neck": [("y", 0.45 * k)],
            "head": [("y", 0.3 * k)],
            "leg_fr": [("y", -0.45 * paw)], "shin_fr": [("y", 1.1 * paw)],
            "leg_fl": [("y", 0.2 * k)], "shin_fl": [("y", -0.2 * k)],
            "leg_bl": [("y", -0.35 * k)], "leg_br": [("y", -0.35 * k)],
            "shin_bl": [("y", 0.5 * k)], "shin_br": [("y", 0.5 * k)],
            "tail": [("y", -0.6 * k)],
        }

    quad_clips(arm, gait=1.1, lunge=0.3, windup=charge_up, g=0.36)
    return arm


def leaper():
    """A long-backed hunter that falls on its prey from across the room: pale-bellied, striped, a ridge of blades down its spine and a bladed tail."""
    skin = painted("hide", rough=0.7)
    ivory = painted("ivory", rough=0.4)
    eye = material("accent", 0xff3030, emit=0xff3030, strength=7)
    # Short enough nose to tail that the game can draw it full height inside its footprint.
    bones = quad(L=1.8, H=0.95, g=0.35, w=0.27, neck=0.22, head=0.32, tail=0.4, legs=0.48, rise=0.05)
    arm = lib.armature("leaper", bones)
    # Heavy haunches for the spring, a deep chest, a long skull.
    body = lib.blob_body("leaper_body", bones, skin, blobs=[((-0.62, 0, 0.92), (0.38, 0.34, 0.34)), ((0.43, 0, 0.9), (0.4, 0.3, 0.36)), ((1.34, 0, 0.9), (0.24, 0.16, 0.14))], bumps=0.025, keep=0.5)
    lib.paint(body, hide(0x6f7890, 0xd0c6ae, mottle=0.12, stripes=(0x23262f, 11, 0.9), seed=2))
    lib.bind(body, arm)
    for i in range(8):
        x = 0.68 - i * 0.2
        bone = "chest" if x > 0 else "back" if x > -0.65 else "pelvis"
        start = (x, 0, 1.2)
        piece(tube([(0, 0, 0), (-0.06, 0, 0.12), (-0.18, 0, 0.24 - abs(i - 3) * 0.02)], [0.06, 0.04, 0], 5), ivory, arm, bone, loc=start, name=f"ridge_{i}", skin=0.03, colour=grade(0x8a8070, 0xf0e8d4, (0, 0, 0.9), 0.5))
    for side in (1, -1):
        # Two horns swept back off the skull, and four eyes.
        base = (1.29, side * 0.12, 1.04)
        piece(tube([(0, 0, 0), (-0.15, side * 0.08, 0.08), (-0.38, side * 0.14, 0.1), (-0.58, side * 0.16, 0.04)], [0.06, 0.05, 0.03, 0], 6), ivory, arm, "head", loc=base, name=f"horn_{side}", colour=grade(0x6a6458, 0xf0e8d4, base, 0.6))
        piece(sphere(0.05, 8), eye, arm, "head", loc=(1.45, side * 0.13, 0.95), name=f"eye_{side}", skin=0.05)
        piece(sphere(0.035, 8), eye, arm, "head", loc=(1.37, side * 0.16, 1.0), name=f"eye2_{side}", skin=0.035)
        for k in range(3):
            piece(cone(0.025, 0.1, 5), ivory, arm, "head", loc=(1.54 - k * 0.07, side * 0.09, 0.78), rot=(PI, 0, 0), name=f"fang_{side}{k}", colour=flat(0xf0e8d4))
    claws(arm, bones, ivory)
    # The tail ends in a blade.
    piece(chisel(0.3, 0.02, seed=5), ivory, arm, "tail", loc=(-1.55, 0, 0.84), rot=(0, 0.2, 0), scale=(0.18, 0.03, 0.09), name="tail_blade", colour=stone(0xc8bea8, 0xf0e8d4), smooth=False)

    def coil(t):
        # Belly to the floor, haunches up, tail raised: about to spring.
        k = ease(t / 0.6)
        return {
            "_root": (-0.1 * k, 0, -0.2 * k),
            "pelvis": [("y", -0.15 * k)],
            "back": [("y", 0.12 * k)],
            "neck": [("y", 0.15 * k)],
            "head": [("y", -0.2 * k)],
            "leg_fl": [("y", 0.65 * k)], "leg_fr": [("y", 0.65 * k)],
            "shin_fl": [("y", -1.0 * k)], "shin_fr": [("y", -1.0 * k)],
            "leg_bl": [("y", -0.75 * k)], "leg_br": [("y", -0.75 * k)],
            "shin_bl": [("y", 1.1 * k)], "shin_br": [("y", 1.1 * k)],
            "tail": [("y", -0.7 * k), ("z", 0.2 * s(t, 3) * k)],
        }

    quad_clips(arm, gait=1.3, lunge=0.4, bound=True, windup=coil, g=0.35)
    return arm


def exploder():
    """It carries its own funeral: a swollen sac, split with burning cracks, carried on four jointed legs."""
    skin = painted("hide", rough=0.55)
    chitin = painted("chitin", rough=0.5)
    core = material("accent", 0xff5a20, emit=0xff5a20, strength=5)
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("sac", (0, 0, 0.5), (0, 0, 1.25), "root", 0.48, 0.4),
        ("head", (0.4, 0, 0.6), (0.72, 0, 0.52), "root", 0.15, 0.1),
    ]
    legs = {}
    for leg, fx, fy in (("fl", 1, 1), ("fr", 1, -1), ("bl", -1, 1), ("br", -1, -1)):
        hip = (fx * 0.28, fy * 0.3, 0.62)
        knee = (fx * 0.62, fy * 0.66, 0.95)
        foot = (fx * 0.82, fy * 0.88, 0.02)
        legs[leg] = (hip, knee, foot)
        bones.append((f"leg_{leg}", hip, knee, "root", 0.07, 0.06, False))
        bones.append((f"shin_{leg}", knee, foot, f"leg_{leg}", 0.06, 0.03, False))
    arm = lib.armature("exploder", bones)
    body = lib.blob_body("exploder_body", bones, skin, blobs=[((0, 0, 0.92), (0.62, 0.58, 0.55)), ((0.1, 0, 1.3), (0.35, 0.32, 0.3))], bumps=0.07, keep=0.5)
    lib.paint(body, hide(0x5a1c16, 0x8a4a2c, mottle=0.3, freq=4.0, seed=3))
    lib.bind(body, arm)
    # Glowing cracks across the sac: short broken lines on its skin.
    rnd = random.Random(4)
    for i in range(14):
        a = i / 14 * math.tau + rnd.uniform(-0.2, 0.2)
        z = 0.75 + rnd.uniform(0, 0.75)
        pts = []
        for j in range(4):
            aa = a + j * 0.13 * (1 if i % 2 else -1)
            zz = z + j * 0.07 * (1 if i % 3 else -1)
            r = 0.6 * math.sqrt(max(0.05, 1 - ((zz - 0.92) / 0.72) ** 2))
            pts.append(lib.on_skin((math.cos(aa) * r, math.sin(aa) * r, zz), size=0.02) - lib.on_skin((math.cos(a) * 0.6, math.sin(a) * 0.6, z), size=0.02))
        start = lib.on_skin((math.cos(a) * 0.6, math.sin(a) * 0.6, z), size=0.02)
        piece(tube([tuple(p) for p in pts], [0.035, 0.03, 0.028, 0.0], 5), core, arm, "sac", loc=tuple(start), name=f"crack_{i}")
    piece(sphere(0.1, 10), core, arm, "head", loc=(0.74, 0, 0.6), name="eye", skin=0.1)
    for side in (1, -1):
        piece(tube([(0, 0, 0), (0.08, side * 0.02, -0.1), (0.14, -side * 0.02, -0.16)], [0.03, 0.022, 0], 5), chitin, arm, "head", loc=(0.72, side * 0.08, 0.5), name=f"mandible_{side}", colour=flat(0x2a1a10))
    for leg, (hip, knee, foot) in legs.items():
        h, k_, f = Vector(hip), Vector(knee), Vector(foot)
        piece(tube([(0, 0, 0), tuple((k_ - h) * 0.5 + Vector((0, 0, 0.04))), tuple(k_ - h)], [0.075, 0.06, 0.05], 6), chitin, arm, f"leg_{leg}", loc=hip, name=f"thigh_{leg}", colour=stone(0x3a2618, 0x6a4a2c, var=0.08), smooth=False)
        piece(tube([(0, 0, 0), tuple((f - k_) * 0.45), tuple(f - k_)], [0.055, 0.04, 0.0], 6), chitin, arm, f"shin_{leg}", loc=knee, name=f"shin_{leg}", colour=stone(0x3a2618, 0x6a4a2c, var=0.08, seed=2), smooth=False)
        piece(sphere(0.07, 8), chitin, arm, f"shin_{leg}", loc=knee, name=f"knee_{leg}", colour=flat(0x5a3a22))
    sac = ("sac",)

    def step(t, gait=1.0):
        pose = {"_root": (0, 0, 0.03 * abs(s(t, 2))), "sac": [("x", 0.06 * s(t))], "_scale": {"sac": 1 + 0.03 * s(t, 2)}}
        for leg, ph in (("fl", 0), ("br", 0), ("fr", 0.5), ("bl", 0.5)):
            th = (t + ph) * math.tau
            pose[f"leg_{leg}"] = [("z", 0.4 * gait * math.sin(th)), ("y", -0.25 * gait * max(0, math.cos(th)))]
        return pose

    def idle(t):
        return {"sac": [("y", 0.03 * s(t))], "head": [("z", 0.15 * s(t, 1, 0.3))], "_scale": {"sac": 1 + 0.04 * s(t, 2)}, "_root": (0, 0, 0.01 * s(t))}

    def swell(t):
        # The fuse: it swells and shudders, legs braced wide.
        k = ease(t / 0.7)
        brace = {f"leg_{leg}": [("x", (0.2 if leg[1] == "l" else -0.2) * k)] for leg in legs}
        return {"_scale": {"sac": 1 + 0.32 * k}, "sac": [("y", 0.05 * s(t, 5) * k), ("x", 0.05 * s(t, 6) * k)], "_root": (0, 0, -0.08 * k), **brace}

    def burst(t):
        k = blow(t)
        return {"_scale": {"sac": 1 + 0.4 * k}, "_root": (0.15 * k, 0, 0.05 * k), "head": [("y", -0.3 * k)]}

    def hop(t):
        k = ease(t / 0.5)
        return {f"leg_{leg}": [("y", (0.5 if leg[0] == "b" else -0.5) * k)] for leg in legs} | {"_scale": {"sac": 1.0}}

    def cast(t):
        return {"_scale": {"sac": 1 + 0.12 * abs(s(t, 2))}}

    def die(t):
        # The sac sags and empties; the legs curl in under it.
        k = ease(t / 0.6)
        curl = {f"leg_{leg}": [("x", (-0.9 if leg[1] == "l" else 0.9) * k)] for leg in legs}
        return {"_scale": {"sac": 1 - 0.35 * k}, "_root": (0, 0, -0.35 * k), "head": [("y", 0.5 * k)], **curl}

    lib.clip(arm, "idle", 60, idle, scaled=sac)
    lib.clip(arm, "walk", 14, step, scaled=sac)
    lib.clip(arm, "windup", 24, swell, scaled=sac)
    lib.clip(arm, "attack", 18, burst, scaled=sac)
    lib.clip(arm, "cast", 30, cast, scaled=sac)
    lib.clip(arm, "leap", 20, hop, scaled=sac)
    lib.clip(arm, "die", 30, die, scaled=sac)
    return arm


# Things that stand in one place -------------------------------------------

def chain(points, radii, parent="root", flesh=True):
    """A single chain of bones through the points, for stakes, eggs and stalks."""
    bones = [("root", (0, 0, 0), (0, 0, 0.05), None, 0, 0, False)]
    for i in range(len(points) - 1):
        bones.append((f"seg{i}", points[i], points[i + 1], parent if i == 0 else f"seg{i - 1}", radii[i], radii[i + 1], flesh))
    return bones


def prop_clips(arm, n, wobble=0.05, lie=0.4, pulse=0.0, scaled=()):
    """Clips for things that stand in one place: they sway, shudder and topple."""
    segs = [f"seg{i}" for i in range(n)]
    big = {"_scale": {b: 1.0 for b in scaled}}

    def idle(t):
        return {**{b: [("y", wobble * s(t, 1, i * 0.2)), ("x", wobble * 0.6 * s(t, 1, 0.25 + i * 0.2))] for i, b in enumerate(segs)}, "_scale": {b: 1 + pulse * s(t, 2) for b in scaled}}

    def shudder(t):
        k = ease(t / 0.4)
        return {**{b: [("y", wobble * 3 * k * s(t, 6, i * 0.3)), ("x", wobble * 2 * k * s(t, 7))] for i, b in enumerate(segs)}, "_scale": {b: 1 + pulse * 3 * k for b in scaled}}

    def cast(t):
        return {**{b: [("y", wobble * 2 * s(t, 2, i * 0.3))] for i, b in enumerate(segs)}, "_scale": {b: 1 + pulse * 2 * abs(s(t, 2)) for b in scaled}}

    def die(t):
        # Rocks once, then goes over and lies on the floor.
        k = ease((t - 0.1) / 0.6)
        rock = 0.12 * math.sin(min(1, t / 0.2) * PI)
        return {"root": [("y", -rock + 1.5 * k)], "_root": (0, 0, lie * k), **{b: [("y", 0.1 * k)] for b in segs[1:]}, **big}

    lib.clip(arm, "idle", 60, idle, scaled=scaled)
    lib.clip(arm, "walk", 30, idle, scaled=scaled)
    lib.clip(arm, "windup", 20, shudder, scaled=scaled)
    lib.clip(arm, "attack", 18, shudder, scaled=scaled)
    lib.clip(arm, "cast", 40, cast, scaled=scaled)
    lib.clip(arm, "leap", 20, shudder, scaled=scaled)
    lib.clip(arm, "die", 30, die, scaled=scaled)


def egg():
    """Left alone, it hatches: a leathery egg rooted to the floor, its veins glowing brighter as it ripens."""
    shell = painted("shell", rough=0.5)
    root_m = painted("roots", rough=0.9)
    vein = material("accent", 0xc8e060, emit=0xc8e060, strength=4)
    bones = chain([(0, 0, 0.05), (0, 0, 0.6), (0, 0, 1.25)], [0.3, 0.42, 0.22])
    arm = lib.armature("egg", bones)
    body = lib.blob_body("egg_body", bones, shell, blobs=[((0, 0, 0.62), (0.5, 0.5, 0.62)), ((0, 0, 0.15), (0.36, 0.36, 0.14))], bumps=0.05, keep=0.5)
    lib.paint(body, hide(0x6a7444, 0x262a18, mottle=0.25, freq=5.0, stripes=(0x3a4022, 14, 0.5), seed=4))
    lib.bind(body, arm)
    # Veins climbing the shell, each in two lengths so it bends with the shell.
    for i in range(6):
        a = i / 6 * math.tau + 0.3
        pts = []
        for j in range(7):
            z = 0.2 + j * 0.15
            aa = a + 0.18 * math.sin(j * 1.3 + i)
            pts.append(lib.on_skin((math.cos(aa) * 0.6, math.sin(aa) * 0.6, z), size=0.025))
        for half, (lo, hi, bone) in enumerate(((0, 4, "seg0"), (3, 7, "seg1"))):
            run = pts[lo:hi]
            o = run[0]
            piece(tube([tuple(p - o) for p in run], [0.03, 0.028, 0.024, 0.0 if half else 0.024][:len(run)], 5), vein, arm, bone, loc=tuple(o), name=f"vein_{i}_{half}")
    # Knotted roots holding it to the floor.
    for i in range(7):
        a = i / 7 * math.tau
        o = (math.cos(a) * 0.3, math.sin(a) * 0.3, 0.12)
        out = (math.cos(a), math.sin(a))
        piece(tube([(0, 0, 0), (out[0] * 0.2, out[1] * 0.2, -0.06), (out[0] * 0.42, out[1] * 0.42 + 0.06, -0.1), (out[0] * 0.6, out[1] * 0.55, -0.12)], [0.08, 0.06, 0.04, 0.0], 6), root_m, arm, "seg0", loc=o, name=f"root_{i}", colour=grade(0x3a3220, 0x1c1810, o, 0.6))
    # The crown, where it will split: a few hard scutes and a glowing seam.
    for i in range(5):
        a = i / 5 * math.tau
        piece(boulder(0.2, seed=i), shell, arm, "seg1", loc=(math.cos(a) * 0.16, math.sin(a) * 0.16, 1.27), scale=(0.12, 0.12, 0.06), name=f"scute_{i}", skin=0.05, colour=stone(0x4a5230, 0x7a8450, seed=i), smooth=False)
    piece(tube([(0, -0.18, 0), (0.04, -0.06, 0.03), (-0.03, 0.06, 0.03), (0.02, 0.18, 0)], [0.025, 0.03, 0.03, 0.02], 5), vein, arm, "seg1", loc=(0, 0, 1.3), name="seam")
    prop_clips(arm, 2, wobble=0.06, lie=0.45, pulse=0.03, scaled=("seg0",))
    return arm


def totem():
    """A carved stake that makes everything near it angrier: three stacked faces, rope-bound, under a crest of horns."""
    wood = painted("wood", rough=0.9)
    paint_m = painted("paint", rough=0.7)
    rune = material("accent", 0xff4f6a, emit=0xff4f6a, strength=5)
    bones = chain([(0, 0, 0.0), (0, 0, 0.7), (0, 0, 1.35), (0, 0, 1.9)], [0.4, 0.33, 0.36, 0.26], flesh=False)
    arm = lib.armature("totem", bones)

    def carved(base, band, seed):
        # Wood face by face; the faces looking forward carry a stripe of ochre paint.
        W, B = stone(base, 0x9a7a54, var=0.16, seed=seed), srgb(band)
        return lambda p, n, i: mixc(W(p, n, i), B, 0.8) if n.x > 0.9 else W(p, n, i)

    blocks = [(0.0, 0.72, 0.46, 0.4, "seg0"), (0.7, 1.37, 0.38, 0.36, "seg1"), (1.35, 1.92, 0.42, 0.3, "seg2")]
    for k, (z0, z1, r0, r1, bone) in enumerate(blocks):
        piece(tube([(0, 0, 0), (0, 0, z1 - z0)], [r0, r1], 8), wood, arm, bone, loc=(0, 0, z0), rot=(0, 0, PI / 8), name=f"block_{k}", colour=carved(0x6e4c30, 0x8a3324, k), smooth=False)
        zf = z0 + (z1 - z0) * 0.55
        rf = r0 + (r1 - r0) * 0.55
        # A heavy brow, a wedge of a nose, sunken eyes and a mouth of teeth.
        piece(chisel(0.3, 0.03, seed=k), wood, arm, bone, loc=(rf + 0.02, 0, zf + 0.14), scale=(0.08, rf * 0.75, 0.05), name=f"brow_{k}", colour=stone(0xd8ccb0, 0xf0e8d4, seed=k), smooth=False)
        piece(chisel(0.3, 0.02, seed=k + 9), wood, arm, bone, loc=(rf + 0.04, 0, zf), rot=(0, 0.35, 0), scale=(0.07, 0.06, 0.1), name=f"nose_{k}", colour=stone(0x5a3e28, 0x7a5a3a, seed=k), smooth=False)
        for side in (1, -1):
            piece(sphere(0.085, 8), paint_m, arm, bone, loc=(rf - 0.03, side * rf * 0.4, zf + 0.06), scale=(0.6, 1, 0.8), name=f"socket_{k}_{side}", colour=flat(0x120a06))
            piece(sphere(0.06, 8), rune, arm, bone, loc=(rf + 0.005, side * rf * 0.4, zf + 0.06), name=f"eye_{k}_{side}")
        piece(chisel(0.2, 0.0), paint_m, arm, bone, loc=(rf - 0.02, 0, zf - 0.14), scale=(0.05, rf * 0.55, 0.045), name=f"mouth_{k}", colour=flat(0x120a06), smooth=False)
        for j in range(4):
            piece(cone(0.025, 0.07, 4), paint_m, arm, bone, loc=(rf + 0.01, (j - 1.5) * rf * 0.24, zf - 0.11), rot=(PI, 0, 0), name=f"tooth_{k}{j}", colour=flat(0xe0d6c0), smooth=False)
        # Rope bound round the top of each block.
        piece(lambda r=r1: bpy.ops.mesh.primitive_torus_add(major_radius=r + 0.015, minor_radius=0.035, major_segments=16, minor_segments=5), paint_m, arm, bone, loc=(0, 0, z1 - 0.05), name=f"rope_{k}", colour=stone(0x9a8a60, 0xc0b080, var=0.2))
    # The crest: two great horns and a fan of carved spikes.
    for side in (1, -1):
        base = (0, side * 0.22, 1.85)
        piece(tube([(0, 0, 0), (0, side * 0.25, 0.1), (-0.02, side * 0.42, 0.35), (0.04, side * 0.4, 0.6)], [0.09, 0.075, 0.05, 0.0], 7), paint_m, arm, "seg2", loc=base, name=f"horn_{side}", colour=grade(0x3a2a1c, 0xe0d6c0, base, 0.8))
    for i in range(5):
        a = (i - 2) * 0.32
        piece(chisel(0.3, 0.02, seed=i), wood, arm, "seg2", loc=(-0.08, math.sin(a) * 0.22, 2.0 + math.cos(a) * 0.08), rot=(-a, 0, 0), scale=(0.03, 0.06, 0.18 + (2 - abs(i - 2)) * 0.04), name=f"spike_{i}", colour=stone(0x8a3324, 0xb85a3a, seed=i), smooth=False)
    for i in range(6):
        a = i / 6 * math.tau + 0.3
        o = (math.cos(a) * 0.36, math.sin(a) * 0.36, 0.08)
        piece(tube([(0, 0, 0), (math.cos(a) * 0.18, math.sin(a) * 0.18, -0.06), (math.cos(a) * 0.34, math.sin(a) * 0.34, -0.08)], [0.08, 0.05, 0.0], 6), wood, arm, "seg0", loc=o, name=f"root_{i}", colour=flat(0x2e2016))
    prop_clips(arm, 3, wobble=0.03, lie=0.42)
    return arm


def queen():
    """The Brood Queen: a great banded abdomen hung with glowing sacs, six spined legs and a crown of mandibles. She fills the room with children."""
    shell = painted("carapace", rough=0.35, metal=0.1)
    chitin = painted("chitin", rough=0.4)
    glow = material("accent", 0xc8ff40, emit=0xc8ff40, strength=5)
    H = 0.85
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("thorax", (-0.2, 0, H), (0.35, 0, H * 1.05), "root", 0.32, 0.3),
        ("abdomen", (-0.2, 0, H), (-1.3, 0, H * 0.9), "thorax", 0.4, 0.3),
        ("neck", (0.35, 0, H * 1.05), (0.62, 0, H * 1.18), "thorax", 0.22, 0.2),
        ("head", (0.62, 0, H * 1.18), (0.95, 0, H * 1.02), "neck", 0.24, 0.14),
    ]
    legs = {}
    for side, y in (("l", 1), ("r", -1)):
        for i, x in enumerate((0.3, 0.05, -0.2)):
            hip = (x, y * 0.22, H)
            knee = (x + (0.32 - i * 0.32), y * 0.78, H * 1.45)
            foot = (x + (0.55 - i * 0.55), y * 1.2, 0.02)
            legs[f"{i}{side}"] = (hip, knee, foot)
            bones.append((f"leg{i}{side}", hip, knee, "thorax", 0.1, 0.08, False))
            bones.append((f"foot{i}{side}", knee, foot, f"leg{i}{side}", 0.08, 0.04, False))
    arm = lib.armature("queen", bones)
    body = lib.blob_body("queen_body", bones, shell, blobs=[((-1.0, 0, H * 0.98), (0.75, 0.6, 0.5)), ((0.15, 0, H * 1.1), (0.34, 0.3, 0.26))], bumps=0.02, keep=0.5)
    lib.paint(body, hide(0x3e4e22, 0xa8a860, mottle=0.12, stripes=(0x161c0a, 9, 0.8), seed=5))
    lib.bind(body, arm)
    # Overlapping plates down the abdomen, and two wing-cases over the thorax.
    for i in range(5):
        x = -0.45 - i * 0.24
        w = 0.55 - abs(i - 1.5) * 0.06
        piece(sphere(0.5, 14), shell, arm, "abdomen", loc=(x, 0, H * 1.32 - abs(i - 1.5) * 0.04), rot=(0, 0.15, 0), scale=(0.3, w, 0.16), name=f"band_{i}", skin=0.08, colour=hide(0x2a3414, 0x5a6a2a, mottle=0.1, seed=i))
    for side in (1, -1):
        piece(sphere(0.5, 12), shell, arm, "thorax", loc=(-0.25, side * 0.2, H * 1.38), rot=(side * 0.35, 0.2, side * 0.2), scale=(0.55, 0.24, 0.08), name=f"elytron_{side}", colour=hide(0x3c4a1e, 0x6a7a30, mottle=0.1, seed=side + 4))
    for i in range(5):
        piece(sphere(0.13, 10), glow, arm, "abdomen", loc=(-0.55 - i * 0.2, (i % 2 - 0.5) * 0.5, H * 0.66), name=f"sac_{i}", skin=0.13)
    for side in (1, -1):
        base = (0.95, side * 0.1, H * 0.98)
        piece(tube([(0, 0, 0), (0.15, side * 0.1, -0.04), (0.3, side * 0.04, -0.08), (0.38, -side * 0.06, -0.06)], [0.06, 0.05, 0.03, 0.0], 6), chitin, arm, "head", loc=base, name=f"mandible_{side}", colour=grade(0x1e2410, 0xd8d8a0, base, 0.45))
        for k in range(3):
            piece(sphere(0.045, 8), glow, arm, "head", loc=(0.88 - k * 0.07, side * (0.13 + k * 0.03), H * 1.18 + k * 0.03), name=f"eye_{side}{k}", skin=0.045)
        fb = (0.72, side * 0.1, H * 1.38)
        piece(tube([(0, 0, 0), (0.1, side * 0.1, 0.25), (0.3, side * 0.2, 0.42), (0.55, side * 0.24, 0.45)], [0.035, 0.03, 0.02, 0.0], 5), chitin, arm, "head", loc=fb, name=f"feeler_{side}", colour=flat(0x1e2410))
    # A crown of horns swept back off the head.
    for i in range(5):
        a = (i - 2) * 0.35
        base = (0.7, math.sin(a) * 0.16, H * 1.4)
        piece(tube([(0, 0, 0), (-0.12, math.sin(a) * 0.08, 0.14), (-0.3, math.sin(a) * 0.14, 0.2)], [0.045, 0.03, 0.0], 5), chitin, arm, "head", loc=base, name=f"crown_{i}", colour=grade(0x2a3414, 0xc8d090, base, 0.35))
    for name, (hip, knee, foot) in legs.items():
        h, k_, f = Vector(hip), Vector(knee), Vector(foot)
        piece(tube([(0, 0, 0), tuple((k_ - h) * 0.5 + Vector((0, 0, 0.05))), tuple(k_ - h)], [0.08, 0.07, 0.055], 6), chitin, arm, f"leg{name}", loc=hip, name=f"femur_{name}", colour=stone(0x2a3414, 0x5a6a2a, var=0.08), smooth=False)
        piece(tube([(0, 0, 0), tuple((f - k_) * 0.5), tuple(f - k_)], [0.06, 0.045, 0.0], 6), chitin, arm, f"foot{name}", loc=knee, name=f"tibia_{name}", colour=stone(0x2a3414, 0x5a6a2a, var=0.08, seed=3), smooth=False)
        mid = k_ + (f - k_) * 0.35
        out = Vector((0, 1 if name.endswith("l") else -1, 0.6)).normalized() * 0.16
        piece(cone(0.025, 0.16, 4), chitin, arm, f"foot{name}", loc=tuple(mid + out * 0.4), rot=(-0.7 if name.endswith("l") else 0.7, 0, 0), name=f"spine_{name}", colour=flat(0xc8d090), smooth=False)
    leg_names = [f"leg{i}{sd}" for i in range(3) for sd in "lr"]
    tripod = {"leg0l": 0, "leg1r": 0, "leg2l": 0, "leg0r": 0.5, "leg1l": 0.5, "leg2r": 0.5}

    def out(name):
        return 1 if name.endswith("l") else -1

    def walk(t):
        pose = {"abdomen": [("z", 0.08 * s(t)), ("y", -0.03 * s(t, 2))], "_root": (0, 0, 0.02 * s(t, 2))}
        for name, ph in tripod.items():
            th = (t + ph) * math.tau
            pose[name] = [("z", 0.3 * math.sin(th) * out(name)), ("x", -0.22 * max(0, math.cos(th)) * out(name))]
        return pose

    def idle(t):
        return {"abdomen": [("y", -0.05 * s(t))], "head": [("z", 0.12 * s(t, 1, 0.3))], "neck": [("y", 0.05 * s(t))], **{n: [("x", -0.03 * s(t, 1, i * 0.15) * out(n))] for i, n in enumerate(leg_names)}}

    def windup(t):
        # Reared up on her back legs, mandibles wide, abdomen curled under to strike.
        k = ease(t / 0.6)
        return {"thorax": [("y", -0.3 * k)], "neck": [("y", -0.25 * k)], "head": [("y", -0.2 * k)], "abdomen": [("y", 0.15 * k)], "_root": (-0.12 * k, 0, 0.1 * k), "leg0l": [("y", -0.6 * k), ("x", -0.3 * k)], "leg0r": [("y", -0.6 * k), ("x", 0.3 * k)]}

    def attack(t):
        k = blow(t)
        return {"thorax": [("y", 0.15 * k)], "neck": [("y", 0.35 * k)], "head": [("y", 0.3 * k)], "_root": (0.3 * k, 0, -0.04 * k), "leg0l": [("y", -0.5 * k)], "leg0r": [("y", -0.5 * k)]}

    def cast(t):
        k = math.sin(t * PI)
        return {"abdomen": [("y", 0.35 * k)], "neck": [("y", -0.3 * k)], **{n: [("x", -0.15 * k * out(n))] for n in leg_names}}

    def leap(t):
        k = ease(t / 0.5)
        return {"_root": (0, 0, 0.1 * k), **{n: [("x", 0.4 * k * out(n))] for n in leg_names}}

    def die(t):
        # She goes over on her back, legs curling up.
        k = ease((t - 0.1) / 0.55)
        return {"root": [("x", PI * k)], "_root": (0, 0, H * 1.6 * k), **{n: [("x", -0.7 * k * out(n))] for n in leg_names}}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 24, walk)
    lib.clip(arm, "windup", 18, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 30, cast)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 36, die)
    return arm


# Stone giants -------------------------------------------------------------

def golem(name, stone_hex, top_hex, rune_hex, core_hex, H=2.0, bulk=1.0, crown=False, cracks=4):
    """
    A stone giant built of cut blocks: heavy shoulders and fists, short legs,
    a dark core showing between the plates, burning seams cracked across them
    and a heart of fire in its chest.
    """
    rock = painted("stone", rough=0.95)
    core = painted("dark", rough=0.9)
    rune = material("accent", rune_hex, emit=rune_hex, strength=5)
    b = bulk
    g = 0.24 * b
    sw, hw = 0.55 * b, 0.22 * b
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, H * 0.42), (0, 0, H * 0.58), "root", g, g * 1.1),
        ("chest", (0, 0, H * 0.58), (0, 0, H * 0.82), "pelvis", g * 1.25, g * 1.4),
        ("head", (0.14, 0, H * 0.8), (0.24, 0, H * 0.92), "chest", g * 0.5, g * 0.45),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"shoulder_{side}", (0, 0, H * 0.8), (0, y * sw, H * 0.8), "chest", g * 0.8, g * 0.75),
            (f"arm_{side}", (0, y * sw, H * 0.8), (0.04, y * sw * 1.08, H * 0.52), f"shoulder_{side}", g * 0.6, g * 0.5),
            (f"fore_{side}", (0.04, y * sw * 1.08, H * 0.52), (0.12, y * sw * 1.1, H * 0.25), f"arm_{side}", g * 0.55, g * 0.6),
            (f"hip_{side}", (0, 0, H * 0.44), (0, y * hw, H * 0.4), "pelvis", g * 0.7, g * 0.65),
            (f"leg_{side}", (0, y * hw, H * 0.4), (0.03, y * hw, H * 0.2), f"hip_{side}", g * 0.6, g * 0.55),
            (f"shin_{side}", (0.03, y * hw, H * 0.2), (0.06, y * hw, 0.04), f"leg_{side}", g * 0.55, g * 0.5),
        ]
    arm = lib.armature(name, bones)
    body = lib.blob_body(f"{name}_core", bones, core, blobs=[((0, 0, H * 0.72), (g * 1.3, g * 1.6, g * 1.1))], bumps=0.03, keep=0.4)
    lib.paint(body, hide(core_hex, core_hex, mottle=0.3, freq=5))
    lib.bind(body, arm)
    seed = [0]

    def slab(bone, c, half, rot=(0, 0, 0), cut=0.22, top=top_hex):
        seed[0] += 1
        r = random.Random(seed[0])
        tilt = tuple(a + r.uniform(-0.08, 0.08) for a in rot)
        return piece(chisel(r.uniform(0.16, 0.32), 0.12, seed=seed[0]), rock, arm, bone, loc=tuple(v * (H / 2) if i == 2 else v * b for i, v in enumerate(c)), rot=tilt, scale=tuple(v * b for v in half), name=f"slab_{seed[0]}", colour=stone(stone_hex, top, seed=seed[0], top_k=0.5), smooth=False)

    def seam(bone, pts, r=0.022):
        # A glowing crack laid on a plate's face.
        o = Vector(pts[0])
        seed[0] += 1
        piece(tube([tuple(Vector(p) - o) for p in pts], [r] * (len(pts) - 1) + [r * 0.4], 4), rune, arm, bone, loc=tuple(o), name=f"seam_{seed[0]}")

    z = H / 2  # slab centres are given in heights of a 2-unit giant
    slab("pelvis", (0, 0, 0.98), (0.26, 0.34, 0.15))
    slab("chest", (0.06, 0, 1.22), (0.22, 0.3, 0.13))
    slab("chest", (0.0, 0, 1.46), (0.34, 0.46, 0.24))
    slab("chest", (-0.2, 0, 1.62), (0.2, 0.38, 0.2), rot=(0, 0.3, 0))
    for side in (1, -1):
        slab("chest", (0.27, side * 0.2, 1.5), (0.1, 0.19, 0.17), rot=(0, 0, side * 0.15))
    slab("head", (0.2, 0, 1.7), (0.17, 0.17, 0.15))
    slab("head", (0.34, 0, 1.76), (0.06, 0.17, 0.035))
    slab("head", (0.3, 0, 1.58), (0.08, 0.12, 0.05))
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        slab(f"shoulder_{sd}", (0.0, side * 0.56, 1.72), (0.28, 0.26, 0.2), rot=(side * 0.25, 0, 0))
        slab(f"arm_{sd}", (0.02, side * 0.58, 1.32), (0.15, 0.15, 0.22))
        slab(f"fore_{sd}", (0.08, side * 0.6, 0.86), (0.18, 0.18, 0.2))
        seed[0] += 1
        piece(boulder(0.2, seed=seed[0]), rock, arm, f"fore_{sd}", loc=(0.12 * b, side * 0.6 * b, 0.48 * z), scale=(0.24 * b, 0.22 * b, 0.22 * b), name=f"fist_{sd}", colour=stone(stone_hex, top_hex, seed=seed[0], top_k=0.5), smooth=False)
        slab(f"leg_{sd}", (0.02, side * 0.22, 0.62), (0.17, 0.16, 0.18))
        slab(f"shin_{sd}", (0.05, side * 0.22, 0.3), (0.17, 0.17, 0.16))
        slab(f"shin_{sd}", (0.12, side * 0.22, 0.07), (0.27, 0.2, 0.07))
        # Eyes deep under the brow.
        piece(sphere(0.04, 8), rune, arm, "head", loc=(0.37 * b, side * 0.07 * b, 1.7 * z), scale=(0.6, 1.4, 0.6), name=f"eye_{side}")
        # Cracks on the pauldrons and thighs.
        seam(f"shoulder_{sd}", [(0.18 * b, side * 0.45 * b, 1.86 * z), (0.25 * b, side * 0.56 * b, 1.78 * z), (0.26 * b, side * 0.66 * b, 1.82 * z), (0.27 * b, side * 0.74 * b, 1.7 * z)])
        if cracks > 3:
            seam(f"leg_{sd}", [(0.2 * b, side * 0.16 * b, 0.74 * z), (0.2 * b, side * 0.24 * b, 0.62 * z), (0.2 * b, side * 0.2 * b, 0.5 * z)])
    # A crack across the chest from the heart.
    xf = 0.36 * b
    seam("chest", [(xf, -0.32 * b, 1.62 * z), (xf + 0.01, -0.18 * b, 1.52 * z), (xf, -0.05 * b, 1.56 * z), (xf + 0.02, 0.0, 1.46 * z), (xf, 0.12 * b, 1.38 * z), (xf, 0.3 * b, 1.32 * z)], r=0.026)
    if cracks > 4:
        seam("chest", [(0.3 * b, -0.1 * b, 1.24 * z), (0.3 * b, 0.0, 1.16 * z), (0.3 * b, 0.12 * b, 1.2 * z)])
        seam("pelvis", [(0.28 * b, 0.2 * b, 1.04 * z), (0.28 * b, 0.05 * b, 0.96 * z), (0.28 * b, -0.15 * b, 0.98 * z)])
    piece(boulder(0.15, seed=99), rune, arm, "chest", loc=(xf + 0.02, 0, 1.47 * z), scale=(0.05 * b, 0.08 * b, 0.08 * b), name="heart", smooth=False)
    if crown:
        for i in range(5):
            a = (i - 2) * 0.42
            seed[0] += 1
            piece(chisel(0.3, 0.03, seed=seed[0]), rock, arm, "head", loc=(0.16 * b, math.sin(a) * 0.15 * b, 1.88 * z), rot=(-a * 0.7, -0.2, 0), scale=(0.035 * b, 0.05 * b, (0.12 + 0.05 * (2 - abs(i - 2))) * b), name=f"crown_{i}", colour=stone(stone_hex, top_hex, seed=seed[0], top_k=0.5), smooth=False)

    def walk(t):
        # Slow, heavy steps: the whole body rolls over the planted leg.
        pose = {"_root": (0, 0, 0.04 * math.cos(2 * math.tau * t)), "pelvis": [("x", 0.06 * s(t))], "chest": [("z", 0.12 * s(t)), ("x", -0.05 * s(t))], "head": [("z", -0.08 * s(t))]}
        for sd, ph in (("l", 0), ("r", 0.5)):
            th = (t + ph) * math.tau
            pose[f"leg_{sd}"] = [("y", -0.45 * math.sin(th))]
            pose[f"shin_{sd}"] = [("y", 0.7 * max(0, math.cos(th)) ** 2)]
            pose[f"arm_{sd}"] = [("y", 0.35 * math.sin(th))]
            pose[f"fore_{sd}"] = [("y", -0.15 - 0.1 * math.sin(th))]
        return pose

    def idle(t):
        return {"chest": [("y", 0.03 * s(t))], "head": [("z", 0.1 * s(t, 1, 0.3))], "arm_l": [("x", 0.04 * s(t))], "arm_r": [("x", -0.04 * s(t))], "fore_l": [("y", -0.1)], "fore_r": [("y", -0.1)], "_root": (0, 0, -0.01 * abs(s(t)))}

    def windup(t):
        # Both fists raised high overhead, leaning back: the slam is coming.
        k = ease(t / 0.6)
        return {"arm_l": [("y", -2.7 * k), ("x", -0.2 * k)], "arm_r": [("y", -2.7 * k), ("x", 0.2 * k)], "fore_l": [("y", -0.5 * k)], "fore_r": [("y", -0.5 * k)], "chest": [("y", -0.22 * k)], "head": [("y", -0.15 * k)], "leg_l": [("y", -0.3 * k)], "shin_l": [("y", 0.45 * k)], "leg_r": [("y", -0.3 * k)], "shin_r": [("y", 0.45 * k)], "_root": (0, 0, -0.08 * k)}

    def attack(t):
        k = blow(t, rise=0.35)
        up = 1 - ease(t / 0.35)
        return {"arm_l": [("y", -2.7 * up - 1.1 * k)], "arm_r": [("y", -2.7 * up - 1.1 * k)], "fore_l": [("y", -0.5 * up - 0.3 * k)], "fore_r": [("y", -0.5 * up - 0.3 * k)], "chest": [("y", -0.22 * up + 0.55 * k)], "pelvis": [("y", 0.1 * k)], "leg_l": [("y", -0.5 * k)], "shin_l": [("y", 0.7 * k)], "leg_r": [("y", -0.5 * k)], "shin_r": [("y", 0.7 * k)], "_root": (0, 0, -0.18 * k)}

    def cast(t):
        k = math.sin(t * PI)
        return {"arm_l": [("x", -1.1 * k), ("y", -0.4 * k)], "arm_r": [("x", 1.1 * k), ("y", -0.4 * k)], "chest": [("y", -0.15 * k)], "head": [("y", -0.35 * k)]}

    def leap(t):
        crouch = ease(t / 0.3) * (1 - ease((t - 0.3) / 0.3))
        air = ease((t - 0.3) / 0.4)
        return {"_root": (0, 0, -0.15 * crouch), "leg_l": [("y", -0.5 * crouch - 0.6 * air)], "leg_r": [("y", -0.5 * crouch - 0.6 * air)], "shin_l": [("y", 0.8 * crouch + 1.0 * air)], "shin_r": [("y", 0.8 * crouch + 1.0 * air)], "arm_l": [("y", -2.2 * air)], "arm_r": [("y", -2.2 * air)], "chest": [("y", 0.2 * crouch - 0.15 * air)]}

    def die(t):
        # Down on its knees, then over on its face.
        kneel = ease(t / 0.35)
        fall = ease((t - 0.35) / 0.45)
        return {"root": [("y", 1.45 * fall)], "_root": (0, 0, -0.32 * kneel * (1 - fall) + 0.3 * b * fall), "leg_l": [("y", -1.0 * kneel)], "leg_r": [("y", -1.0 * kneel)], "shin_l": [("y", 1.5 * kneel)], "shin_r": [("y", 1.5 * kneel)], "chest": [("y", 0.25 * kneel)], "arm_l": [("x", 0.7 * fall), ("y", -0.5 * fall)], "arm_r": [("x", -0.7 * fall), ("y", -0.5 * fall)], "head": [("z", 0.4 * fall)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 40, walk)
    lib.clip(arm, "windup", 20, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 36, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 42, die)
    return arm


def warden():
    """The first master of the low gates: grey stone grown with moss, slow and patient, red fire in its cracks."""
    return golem("warden", 0x7e766c, 0x7c8458, 0xff5a40, 0x1e1714, crown=True, cracks=4)


def colossus():
    """Each step sets the floor alight: dark basalt, ash on its shoulders, cracked through with fire."""
    return golem("colossus", 0x3e3632, 0x7a6e66, 0xffa040, 0x2a1408, H=2.2, bulk=1.25, cracks=5)


# The Knight Commander -----------------------------------------------------

ARMOUR, TRIM, CLOTH, HIDE = 0x8c929e, 0xc9a24a, 0x7a2a24, 0x4a4f5e
# The rider is drawn larger than life against the beast, so the knight reads at a glance.
RIDER = 1.35


def knight_kit():
    """The materials both of the Commander's forms share."""
    return {
        "steel": painted("steel", rough=0.35, metal=0.75),
        "cloth": painted("cloth", rough=0.85),
        "gold": material("gold", TRIM, rough=0.3, metal=0.9),
        "glow": material("accent", 0xffd070, emit=0xffd070, strength=5),
    }


def heraldry(turn):
    """A shield's paint: the field crimson, the cut edges gilt. `turn` is how far the shield is turned about the upright."""
    face = Vector((math.cos(turn), math.sin(turn), 0))
    return lambda p, n, i: srgb(CLOTH) if abs(n.dot(face)) > 0.9 else srgb(TRIM)


def helm(kit, arm, bone, c, r):
    """A barrel helm with a slit that burns gold and a crest of gold blades."""
    x, y, z = c
    piece(tube([(0, 0, -r * 0.9), (0, 0, r * 0.7), (0, 0, r * 1.05)], [r * 0.95, r, r * 0.55], 10), kit["steel"], arm, bone, loc=c, name="helm", colour=stone(ARMOUR, 0xc8ccd6, var=0.06), smooth=False)
    piece(chisel(0.1, 0.0), kit["glow"], arm, bone, loc=(x + r * 0.95, y, z + r * 0.15), scale=(r * 0.08, r * 0.7, r * 0.06), name="visor")
    for i in range(5):
        a = (i - 2) * 0.32
        piece(chisel(0.3, 0.01, seed=i), kit["gold"], arm, bone, loc=(x - math.sin(a) * r * 0.9, y, z + r * 1.05 + math.cos(a) * r * 0.5), rot=(0, a, 0), scale=(r * 0.1, r * 0.06, r * (0.55 - abs(i - 2) * 0.08)), name=f"crest_{i}", smooth=False)


def commander():
    """
    The Knight Commander, mounted (the first phase): an armoured knight on a
    horned war-beast barded in steel, lance raised, shield on the arm.
    """
    kit = knight_kit()
    skin = painted("hide", rough=0.8)
    horn = painted("horn", rough=0.4)
    L, H, g = 2.1, 1.45, 0.36
    bones = quad(L=L, H=H, g=g, w=0.28, neck=0.14, head=0.3, tail=0.35, legs=0.55, rise=0.55)
    rz = H * 1.04 + g * 1.05

    def big(p):
        # The rider's bones, grown about the saddle as the parts are below.
        return (-0.06 + (p[0] + 0.06) * RIDER, p[1] * RIDER, rz + (p[2] - rz) * RIDER)

    rider = [
        ("r_spine", (-0.08, 0, rz), (-0.04, 0, rz + 0.45), "back", 0, 0, False),
        ("r_head", (-0.04, 0, rz + 0.48), (-0.02, 0, rz + 0.72), "r_spine", 0, 0, False),
        ("r_arm_l", (-0.04, 0.22, rz + 0.4), (0.04, 0.3, rz + 0.12), "r_spine", 0, 0, False),
        ("r_fore_l", (0.04, 0.3, rz + 0.12), (0.26, 0.3, rz + 0.1), "r_arm_l", 0, 0, False),
        ("r_arm_r", (-0.04, -0.22, rz + 0.4), (0.0, -0.28, rz + 0.12), "r_spine", 0, 0, False),
        ("r_fore_r", (0.0, -0.28, rz + 0.12), (0.22, -0.28, rz + 0.14), "r_arm_r", 0, 0, False),
    ]
    rider = [(b[0], big(b[1]), big(b[2]), *b[3:]) for b in rider]
    arm = lib.armature("commander", bones + rider)
    no_deform(arm, [b[0] for b in rider])
    nx = 0.5 * L + 0.14 * L
    nz = H * 1.65
    body = lib.blob_body("commander_body", bones, skin, blobs=[((0.4, 0, H * 1.1), (0.55, 0.4, 0.42)), ((-0.6, 0, H * 1.02), (0.45, 0.38, 0.38))], bumps=0.02, keep=0.3)
    lib.paint(body, hide(HIDE, 0x8a8a90, mottle=0.12, seed=6))
    lib.bind(body, arm)
    steel = stone(ARMOUR, 0xc8ccd6, var=0.06)
    # Barding: a chamfron on the face with a single horn, plates down the neck and over the chest.
    piece(chisel(0.25, 0.02), kit["steel"], arm, "head", loc=(nx + 0.3, 0, nz - 0.02), rot=(0, 0.5, 0), scale=(0.28, 0.17, 0.08), name="chamfron", skin=0.04, colour=steel, smooth=False)
    base = (nx + 0.2, 0, nz + 0.1)
    piece(tube([(0, 0, 0), (0.15, 0, 0.2), (0.4, 0, 0.3)], [0.06, 0.045, 0.0], 7), horn, arm, "head", loc=base, name="horn", colour=grade(0x3a3630, 0xe8e0cc, base, 0.5))
    # The crinet: plates laid down the top of the neck along its slope.
    slope = math.atan2(nz - H * 1.1, nx - 0.5 * L)
    for i in range(3):
        f = (i + 0.5) / 3
        piece(chisel(0.25, 0.02, seed=i), kit["steel"], arm, "neck", loc=(0.5 * L + (nx - 0.5 * L) * f - 0.08, 0, H * 1.1 + (nz - H * 1.1) * f + g * 0.55), rot=(0, -slope, 0), scale=(0.14, 0.2, 0.04), name=f"crinet_{i}", colour=steel, smooth=False)
    piece(chisel(0.25, 0.03), kit["steel"], arm, "withers", loc=(0.95, 0, H * 0.98), rot=(0, -0.3, 0), scale=(0.1, 0.36, 0.3), name="peytral", skin=0.08, colour=steel, smooth=False)
    piece(chisel(0.3, 0.02), kit["cloth"], arm, "back", loc=(-0.12, 0, rz - 0.05), scale=(0.42, 0.42, 0.04), name="saddlecloth", skin=0.03, colour=hide(CLOTH, 0x4a1a16, mottle=0.08))
    for side in (1, -1):
        piece(chisel(0.25, 0.01), kit["gold"], arm, "back", loc=(-0.12, side * 0.4, rz - 0.3), scale=(0.4, 0.015, 0.22), name=f"caparison_{side}", smooth=False)
        piece(chisel(0.25, 0.01), kit["cloth"], arm, "back", loc=(-0.12, side * 0.39, rz - 0.3), scale=(0.38, 0.02, 0.24), name=f"skirt_{side}", colour=hide(CLOTH, 0x4a1a16, mottle=0.08), smooth=False)
        piece(sphere(0.05, 8), kit["glow"], arm, "head", loc=(nx + 0.14, side * 0.14, nz + 0.0), name=f"eye_{side}", skin=0.05)
    hooves(arm, bones, horn, stone(0x2a2622, 0x4a443c), r=0.1)
    piece(tube([(0, 0, 0), (-0.15, 0, -0.15), (-0.22, 0, -0.4)], [0.06, 0.09, 0.0], 6), skin, arm, "tail", loc=(-1.25, 0, H * 0.9), name="tail_tuft", colour=flat(0x1e2028))
    # The rider, built to the beast's own scale and then grown about the saddle.
    before = set(bpy.data.objects)
    sx = -0.06
    piece(chisel(0.25, 0.01), kit["steel"], arm, "r_spine", loc=(sx, 0, rz + 0.25), scale=(0.14, 0.19, 0.2), name="cuirass", colour=steel, smooth=False)
    piece(chisel(0.2, 0.01), kit["gold"], arm, "r_spine", loc=(sx + 0.13, 0, rz + 0.25), scale=(0.02, 0.05, 0.16), name="sigil", smooth=False)
    piece(tube([(0, 0, 0), (0, 0, 0.12)], [0.19, 0.2], 10), kit["cloth"], arm, "r_spine", loc=(sx, 0, rz - 0.02), name="tabard", colour=hide(CLOTH, 0x4a1a16, mottle=0.08), smooth=False)
    helm(kit, arm, "r_head", (-0.03, 0, rz + 0.6), 0.12)
    piece(chisel(0.2, 0.02), kit["cloth"], arm, "r_spine", loc=(sx - 0.18, 0, rz + 0.12), rot=(0, -0.35, 0), scale=(0.03, 0.22, 0.36), name="cape", colour=hide(CLOTH, 0x3a1210, mottle=0.1), smooth=False)
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(sphere(0.11, 10), kit["steel"], arm, f"r_arm_{sd}", loc=(-0.04, side * 0.24, rz + 0.4), scale=(1.1, 1, 0.8), name=f"pauldron_{sd}", colour=steel)
        piece(tube([(0, 0, 0), (0.04, side * 0.06, -0.26)], [0.06, 0.05], 7), kit["steel"], arm, f"r_arm_{sd}", loc=(-0.04, side * 0.24, rz + 0.36), name=f"upper_{sd}", colour=steel, smooth=False)
        piece(tube([(0, 0, 0), (0.22, 0, 0)], [0.055, 0.065], 7), kit["steel"], arm, f"r_fore_{sd}", loc=(0.04, side * 0.29, rz + 0.12), name=f"vambrace_{sd}", colour=steel, smooth=False)
        # Legs astride the beast.
        piece(tube([(0, 0, 0), (0.14, side * 0.16, -0.18), (0.1, side * 0.2, -0.52)], [0.08, 0.07, 0.06], 7), kit["steel"], arm, "r_spine", loc=(sx, side * 0.16, rz + 0.02), name=f"leg_{sd}", colour=steel, smooth=False)
        piece(chisel(0.2, 0.01), kit["steel"], arm, "r_spine", loc=(sx + 0.16, side * 0.37, rz - 0.52), scale=(0.11, 0.05, 0.05), name=f"boot_{sd}", colour=stone(0x3a3c44), smooth=False)
    # The lance, held upright at rest and levelled to charge.
    hand = (0.22, -0.28, rz + 0.14)
    piece(tube([(0, 0, -0.3), (0, 0, 0.1), (0, 0, 0.18), (0, 0, 1.3)], [0.035, 0.035, 0.1, 0.0], 8), kit["steel"], arm, "r_fore_r", loc=hand, name="lance", colour=grade(0x5a4a38, 0xd0d4dc, (hand[0], hand[1], hand[2] - 0.3), 1.5))
    piece(cone(0.04, 0.18, 6), kit["glow"], arm, "r_fore_r", loc=(hand[0], hand[1], hand[2] + 1.35), name="lance_tip")
    # A kite shield on the left arm.
    piece(chisel(0.35, 0.0), kit["cloth"], arm, "r_fore_l", loc=(0.22, 0.37, rz + 0.02), rot=(0, 0, 0.2), scale=(0.03, 0.17, 0.26), name="shield", colour=heraldry(0.2), smooth=False)
    piece(sphere(0.05, 8), kit["gold"], arm, "r_fore_l", loc=(0.22, 0.41, rz + 0.04), name="boss")
    grow = Matrix.Translation((sx, 0, rz)) @ Matrix.Scale(RIDER, 4) @ Matrix.Translation((-sx, 0, -rz))
    bpy.context.view_layer.update()
    for obj in set(bpy.data.objects) - before:
        obj.matrix_world = grow @ obj.matrix_world

    def ride(t):
        # The rider sits the beast's stride.
        return {"r_spine": [("y", 0.06 * s(t, 2))], "r_arm_r": [("y", 0.05 * s(t, 2))]}

    def couch(k):
        # The lance comes down level, the shield up, the rider leaning into it.
        return {"r_spine": [("y", 0.25 * k)], "r_arm_r": [("y", -0.4 * k)], "r_fore_r": [("y", 1.45 * k)], "r_arm_l": [("y", -0.5 * k)]}

    def windup(t):
        k = ease(t / 0.6)
        pose = {"_root": (-0.1 * k, 0, 0.05 * k), "pelvis": [("y", 0.2 * k)], "back": [("y", -0.15 * k)], "neck": [("y", -0.3 * k)], "leg_fl": [("y", -0.8 * k)], "shin_fl": [("y", 1.2 * k)], "leg_fr": [("y", -0.5 * k)], "shin_fr": [("y", 1.0 * k)], "leg_bl": [("y", -0.3 * k)], "leg_br": [("y", -0.3 * k)], "shin_bl": [("y", 0.3 * k)], "shin_br": [("y", 0.3 * k)], "r_spine": [("y", -0.2 * k)]}
        # The beast rears; the lance comes level.
        pose.update({kk: v for kk, v in couch(k).items() if kk != "r_spine"})
        pose["root"] = [("y", -0.25 * k)]
        return pose

    def attack(t):
        k = blow(t)
        return {"_root": (0.25 * k, 0, 0.04 * k), "back": [("y", -0.08 * k)], "neck": [("y", 0.3 * k)], "leg_fl": [("y", -0.85 * k)], "leg_fr": [("y", -0.7 * k)], "shin_fl": [("y", 0.4 * k)], "shin_fr": [("y", 0.6 * k)], "leg_bl": [("y", 0.7 * k)], "leg_br": [("y", 0.85 * k)], **couch(1.0)}

    quad_clips(arm, gait=0.9, lunge=0.25, windup=windup, attack=attack, g=g, extra=ride)
    return arm


def humanoid_bones(H=2.0, wide=1.0):
    """A standing figure: pelvis, chest, head, two arms of two bones, two legs of two."""
    sw, hw = 0.25 * wide, 0.11 * wide
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, H * 0.48), (0, 0, H * 0.58), "root", 0.15, 0.15),
        ("chest", (0, 0, H * 0.58), (0, 0, H * 0.76), "pelvis", 0.16, 0.19),
        ("head", (0.02, 0, H * 0.79), (0.03, 0, H * 0.92), "chest", 0.11, 0.1),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"arm_{side}", (0, y * sw, H * 0.75), (0.02, y * (sw + 0.04), H * 0.58), "chest", 0.07, 0.06),
            (f"fore_{side}", (0.02, y * (sw + 0.04), H * 0.58), (0.1, y * (sw + 0.05), H * 0.45), f"arm_{side}", 0.055, 0.05),
            (f"leg_{side}", (0, y * hw, H * 0.48), (0.02, y * hw, H * 0.26), "pelvis", 0.09, 0.07),
            (f"shin_{side}", (0.02, y * hw, H * 0.26), (0, y * hw, H * 0.04), f"leg_{side}", 0.065, 0.055),
        ]
    return bones


def commander_foot():
    """The Knight Commander on foot (the second phase): unhorsed, longsword drawn, shield up."""
    kit = knight_kit()
    mail = painted("mail", rough=0.6, metal=0.5)
    H = 2.0
    bones = humanoid_bones(H)
    arm = lib.armature("commander_foot", bones)
    body = lib.blob_body("commander_foot_body", bones, mail, bumps=0.0, keep=0.5)
    lib.paint(body, hide(0x3a3c44, 0x2a2c32, mottle=0.15, freq=8))
    lib.bind(body, arm)
    steel = stone(ARMOUR, 0xc8ccd6, var=0.06)
    piece(chisel(0.3, 0.01), kit["steel"], arm, "chest", loc=(0.03, 0, 1.36), scale=(0.15, 0.21, 0.19), name="cuirass", colour=steel, smooth=False)
    piece(chisel(0.2, 0.0), kit["gold"], arm, "chest", loc=(0.18, 0, 1.38), scale=(0.015, 0.05, 0.13), name="sigil", smooth=False)
    piece(chisel(0.2, 0.0), kit["gold"], arm, "chest", loc=(0.18, 0, 1.42), scale=(0.015, 0.12, 0.02), name="sigil_bar", smooth=False)
    piece(tube([(0, 0, 0), (0, 0, 0.1)], [0.19, 0.17], 10), kit["steel"], arm, "pelvis", loc=(0, 0, 1.06), name="fauld", colour=steel, smooth=False)
    piece(tube([(0, 0, 0), (0, 0, 0.06)], [0.2, 0.2], 10), kit["gold"], arm, "pelvis", loc=(0, 0, 1.12), name="belt", smooth=False)
    # Tabard front and back, and a cape from the shoulders.
    piece(chisel(0.2, 0.01), kit["cloth"], arm, "pelvis", loc=(0.16, 0, 0.82), rot=(0, -0.08, 0), scale=(0.02, 0.13, 0.26), name="tabard", colour=hide(CLOTH, 0x4a1a16, mottle=0.08), smooth=False)
    piece(chisel(0.2, 0.02), kit["cloth"], arm, "chest", loc=(-0.2, 0, 1.0), rot=(0, 0.12, 0), scale=(0.03, 0.26, 0.5), name="cape", colour=hide(CLOTH, 0x3a1210, mottle=0.1), smooth=False)
    helm(kit, arm, "head", (0.03, 0, 1.7), 0.13)
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(sphere(0.13, 10), kit["steel"], arm, f"arm_{sd}", loc=(0, side * 0.26, 1.5), scale=(1.1, 1, 0.75), name=f"pauldron_{sd}", colour=steel)
        piece(tube([(0, 0, 0), (0.08, side * 0.01, -0.24)], [0.068, 0.062], 8), kit["steel"], arm, f"fore_{sd}", loc=(0.03, side * 0.29, 1.15), name=f"vambrace_{sd}", colour=steel, smooth=False)
        piece(chisel(0.3, 0.01), kit["steel"], arm, f"fore_{sd}", loc=(0.11, side * 0.3, 0.88), scale=(0.07, 0.055, 0.06), name=f"gauntlet_{sd}", colour=stone(0x5a5e68), smooth=False)
        piece(tube([(0, 0, 0), (0.02, 0, -0.3)], [0.095, 0.08], 8), kit["steel"], arm, f"leg_{sd}", loc=(0.01, side * 0.11, 0.9), name=f"cuisse_{sd}", colour=steel, smooth=False)
        piece(sphere(0.07, 8), kit["gold"], arm, f"shin_{sd}", loc=(0.06, side * 0.11, 0.52), name=f"knee_{sd}")
        piece(tube([(0, 0, 0), (-0.01, 0, -0.36)], [0.075, 0.065], 8), kit["steel"], arm, f"shin_{sd}", loc=(0.02, side * 0.11, 0.48), name=f"greave_{sd}", colour=steel, smooth=False)
        piece(chisel(0.3, 0.01), kit["steel"], arm, f"shin_{sd}", loc=(0.06, side * 0.11, 0.05), scale=(0.13, 0.07, 0.05), name=f"sabaton_{sd}", colour=stone(0x5a5e68), smooth=False)
    # The longsword in the right hand, pointing forward and low at rest.
    hx, hy, hz = 0.12, -0.3, 0.9
    piece(chisel(0.15, 0.0), kit["steel"], arm, "fore_r", loc=(hx + 0.55, hy, hz - 0.03), rot=(0, 0.06, 0), scale=(0.48, 0.012, 0.04), name="blade", colour=grade(0x9aa0aa, 0xeef0f4, (hx, hy, hz), 1.0), smooth=False)
    piece(chisel(0.2, 0.0), kit["gold"], arm, "fore_r", loc=(hx + 0.06, hy, hz), scale=(0.02, 0.13, 0.025), name="guard", smooth=False)
    piece(tube([(0, 0, 0), (-0.14, 0, 0)], [0.025, 0.025], 6), kit["cloth"], arm, "fore_r", loc=(hx + 0.04, hy, hz), name="grip", colour=flat(0x2a1a12))
    piece(sphere(0.035, 8), kit["gold"], arm, "fore_r", loc=(hx - 0.12, hy, hz), name="pommel")
    piece(chisel(0.1, 0.0), kit["glow"], arm, "fore_r", loc=(hx + 0.55, hy, hz - 0.03), rot=(0, 0.06, 0), scale=(0.4, 0.014, 0.006), name="fuller")
    # A kite shield on the left forearm.
    piece(chisel(0.35, 0.0), kit["cloth"], arm, "fore_l", loc=(0.12, 0.42, 0.98), rot=(0, 0, 0.25), scale=(0.035, 0.22, 0.34), name="shield", colour=heraldry(0.25), smooth=False)
    piece(sphere(0.06, 8), kit["gold"], arm, "fore_l", loc=(0.15, 0.47, 1.0), name="boss")

    def walk(t):
        pose = {"_root": (0, 0, 0.03 * math.cos(2 * math.tau * t)), "chest": [("z", -0.1 * s(t))], "pelvis": [("z", 0.08 * s(t))], "arm_l": [("y", -0.3), ("x", -0.15)], "fore_l": [("y", -0.9)]}
        for sd, ph in (("l", 0), ("r", 0.5)):
            th = (t + ph) * math.tau
            pose[f"leg_{sd}"] = [("y", -0.5 * math.sin(th))]
            pose[f"shin_{sd}"] = [("y", 0.9 * max(0, math.cos(th)) ** 2)]
        pose["arm_r"] = [("y", -0.3 * s(t, 1, 0.5) - 0.2)]
        pose["fore_r"] = [("y", -0.6)]
        return pose

    def guard_pose(k):
        return {"arm_l": [("y", -0.3 * k), ("x", -0.15 * k)], "fore_l": [("y", -0.9 * k)], "arm_r": [("y", -0.2 * k)], "fore_r": [("y", -0.6 * k)]}

    def idle(t):
        return {**guard_pose(1), "chest": [("y", 0.03 * s(t))], "head": [("z", 0.1 * s(t, 1, 0.3))], "_root": (0, 0, -0.01 * abs(s(t)))}

    def windup(t):
        # The sword drawn high over the right shoulder, shield forward.
        k = ease(t / 0.6)
        g_ = guard_pose(1)
        return {**g_, "arm_r": [("y", -0.2 - 2.4 * k), ("x", 0.5 * k)], "fore_r": [("y", -0.6 - 0.9 * k)], "chest": [("z", 0.35 * k), ("y", -0.1 * k)], "leg_l": [("y", -0.35 * k)], "shin_l": [("y", 0.4 * k)], "leg_r": [("y", 0.25 * k)], "_root": (0, 0, -0.05 * k)}

    def attack(t):
        # A great diagonal cut, down across the body.
        k = blow(t, rise=0.4)
        up = 1 - ease(t / 0.4)
        return {**guard_pose(1), "arm_r": [("y", -2.6 * up - 0.9 * k), ("x", 0.5 * up - 0.6 * k)], "fore_r": [("y", -1.5 * up - 0.1 * k)], "chest": [("z", 0.35 * up - 0.5 * k), ("y", 0.3 * k)], "leg_l": [("y", -0.6 * k)], "shin_l": [("y", 0.6 * k)], "leg_r": [("y", 0.4 * k)], "_root": (0.15 * k, 0, -0.12 * k)}

    def cast(t):
        # Sword raised to the sky: the rally.
        k = ease(t / 0.3) * (1 - ease((t - 0.8) / 0.2))
        return {**guard_pose(1), "arm_r": [("y", -2.9 * k)], "fore_r": [("y", -0.6 * (1 - k) - 0.2 * k)], "head": [("y", -0.25 * k)], "chest": [("y", -0.1 * k)]}

    def leap(t):
        crouch = ease(t / 0.3) * (1 - ease((t - 0.3) / 0.3))
        air = ease((t - 0.3) / 0.4)
        return {**guard_pose(1), "_root": (0, 0, -0.12 * crouch), "leg_l": [("y", -0.5 * crouch - 0.8 * air)], "shin_l": [("y", 0.9 * crouch + 1.1 * air)], "leg_r": [("y", -0.5 * crouch - 0.2 * air)], "shin_r": [("y", 0.9 * crouch + 0.8 * air)], "arm_r": [("y", -0.2 - 2.4 * air)], "fore_r": [("y", -0.6 - 0.8 * air)]}

    def die(t):
        # The sword drops; to the knees, then face down.
        kneel = ease(t / 0.35)
        fall = ease((t - 0.4) / 0.45)
        return {"root": [("y", 1.45 * fall)], "_root": (0, 0, -0.5 * kneel * (1 - fall) + 0.2 * fall), "leg_l": [("y", -1.2 * kneel)], "leg_r": [("y", -1.2 * kneel)], "shin_l": [("y", 1.9 * kneel)], "shin_r": [("y", 1.9 * kneel)], "chest": [("y", 0.35 * kneel)], "head": [("y", 0.3 * kneel)], "arm_r": [("y", 0.2 * kneel), ("x", 0.5 * fall)], "arm_l": [("x", -0.5 * fall)], "fore_l": [("y", -0.4)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 30, walk)
    lib.clip(arm, "windup", 18, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 24, leap)
    lib.clip(arm, "die", 42, die)
    return arm


# The Redactor -------------------------------------------------------------

INK, INK_HEM, PAPER, BAR = 0x0e0e16, 0x22223e, 0xd8d4c8, 0x08080c


def page_mesh(w, h, t, bars, seed, sheet_hex=PAPER, bar_hex=BAR, bar_h=0.07):
    """
    A struck-out page, to be the mesh of a part: a thin sheet with black bars
    across both faces where lines of text were. Painted as it is made.
    """
    def make():
        rnd = random.Random(seed)
        made = []
        bpy.ops.mesh.primitive_cube_add(size=1)
        sheet = bpy.context.active_object
        sheet.scale = (t, w, h)
        made.append((sheet, sheet_hex))
        for i in range(bars):
            z = h * (0.38 - i * 0.76 / (bars - 1)) if bars > 1 else 0.0
            length = w * rnd.uniform(0.45, 0.85)
            y = rnd.uniform(-(w - length) / 2, (w - length) / 2) * 0.8
            for face in (1, -1):
                bpy.ops.mesh.primitive_cube_add(size=1)
                bar = bpy.context.active_object
                bar.location = (face * t * 0.55, y, z)
                bar.scale = (t * 0.2, length, h * bar_h)
                made.append((bar, bar_hex))
        for obj, colour in made:
            lib.paint(obj, flat(colour))
        lib.select_only(*[o for o, _ in made])
        bpy.context.view_layer.objects.active = sheet
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
        bpy.ops.object.join()
    return make


def redactor():
    """
    The Redactor: a tall robed shape the colour of ink, hovering. Its hood is
    empty but for one burning line where a face was struck out; the front of
    its robe is a page of black bars; it holds a quill as long as a spear; and
    the lines it has struck out circle it as floating slabs (the "orbit"
    node, which the game turns and lets fall).
    """
    ink = painted("ink", rough=0.4)
    paper = painted("paper", rough=0.85)
    nib = material("nib", 0x2a2a34, rough=0.25, metal=0.9)
    glow = material("accent", 0xffffff, emit=0xffffff, strength=5)
    H = 2.8
    sw = 0.3
    bones = [
        ("root", (0, 0, 0), (0, 0, 0.1), None, 0, 0, False),
        ("pelvis", (0, 0, 1.3), (0, 0, 1.62), "root", 0.24, 0.24),
        ("chest", (0, 0, 1.62), (0, 0, 2.2), "pelvis", 0.25, 0.3),
        ("head", (0.04, 0, 2.24), (0.08, 0, 2.56), "chest", 0.17, 0.15),
        ("skirt", (0, 0, 1.3), (0, 0, 0.3), "pelvis", 0, 0, False),
    ]
    for side, y in (("l", 1), ("r", -1)):
        bones += [
            (f"arm_{side}", (0, y * sw, 2.1), (0.02, y * (sw + 0.07), 1.6), "chest", 0.1, 0.08),
            (f"fore_{side}", (0.02, y * (sw + 0.07), 1.6), (0.12, y * (sw + 0.09), 1.16), f"arm_{side}", 0.08, 0.06),
            (f"hand_{side}", (0.12, y * (sw + 0.09), 1.16), (0.18, y * (sw + 0.09), 0.98), f"fore_{side}", 0.045, 0.03, False),
        ]
    arm = lib.armature("redactor", bones)
    # Torso, arms in wide sleeves, and a hood drawn up into a point.
    sleeves = [((0.08, y * (sw + 0.09), 1.3), (0.13, 0.12, 0.2)) for y in (1, -1)]
    body = lib.blob_body("redactor_body", bones, ink, blobs=[((0.0, 0, 2.38), (0.22, 0.21, 0.27)), ((-0.06, 0, 2.62), (0.11, 0.1, 0.14)), ((0, 0, 1.98), (0.3, 0.36, 0.2))] + sleeves, bumps=0.0, keep=0.5)
    lib.paint(body, hide(INK, 0x1a1a2a, mottle=0.12, seed=7))
    lib.bind(body, arm)
    # The robe: a long skirt that flares to a tattered hem, hanging off the hips.
    rings = [1.62 - i * 0.09 for i in range(16)]
    radii = [0.27 + (1.62 - z) * 0.17 + ((1.62 - z) ** 2) * 0.05 for z in rings]
    rnd = random.Random(8)

    def robe_colour(p, n, i):
        a = math.atan2(p.y, p.x)
        row = int((1.62 - p.z) / 0.09 + 0.5)
        if abs(a) < 0.42 and 0.3 < p.z < 1.5:
            # The page down its front: every other row a struck-out line.
            return srgb(BAR) if row % 2 == 0 and random.Random(i).random() < 0.8 else srgb(PAPER)
        return mixc(srgb(INK), srgb(INK_HEM), ramp(1.4, 0.2, p.z))

    tube([(0, 0, z) for z in rings], radii, 22)()
    robe = bpy.context.active_object
    robe.name = "robe"
    robe.data.materials.append(ink)
    lib.paint(robe, robe_colour)
    weigh(robe, arm, lambda p: {"pelvis": ramp(1.0, 1.55, p.z), "skirt": 1 - ramp(1.0, 1.55, p.z)})
    for i in range(14):
        a = i / 14 * math.tau + rnd.uniform(-0.1, 0.1)
        r = radii[-1] * 0.97
        piece(tube([(0, 0, 0), (0, 0, -0.12), (0, 0, -rnd.uniform(0.18, 0.3))], [0.09, 0.07, 0.0], 5), ink, arm, "skirt", loc=(math.cos(a) * r, math.sin(a) * r, rings[-1] + 0.02), name=f"tatter_{i}", colour=flat(INK_HEM))
    # The empty hood: a void, and one burning line across it.
    piece(sphere(0.15, 12), ink, arm, "head", loc=(0.14, 0, 2.36), scale=(0.5, 0.95, 1.1), name="void", colour=flat(0x000000))
    piece(chisel(0.1, 0.0), glow, arm, "head", loc=(0.22, 0, 2.38), scale=(0.01, 0.13, 0.012), name="strike")
    # A mantle of struck-out pages over each shoulder.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        for k in range(3):
            piece(page_mesh(0.32, 0.42, 0.02, 4, seed=k + (side > 0) * 5), paper, arm, f"arm_{sd}", loc=(0.06 - k * 0.12, side * (sw + 0.03 + k * 0.02), 2.08 - k * 0.04), rot=(side * (1.15 - k * 0.1), 0.15 - k * 0.15, 0), name=f"mantle_{sd}{k}")
        # Long fingers of ink.
        for f in range(3):
            base = (0.17, side * (sw + 0.07 + f * 0.03), 1.0)
            piece(tube([(0, 0, 0), (0.06, 0, -0.1), (0.07, 0, -0.2)], [0.022, 0.017, 0.0], 5), ink, arm, f"hand_{sd}", loc=base, name=f"finger_{sd}{f}", colour=grade(INK, 0x5a5a70, base, 0.2))
    # The quill: a shaft and a pale vane above the right hand, a steel nib below it.
    hand = Vector((0.18, -(sw + 0.09), 1.02))
    piece(tube([(0, 0, 0), (-0.12, 0, 0.5), (-0.22, 0, 1.0)], [0.025, 0.02, 0.0], 6), paper, arm, "hand_r", loc=tuple(hand), name="shaft", colour=flat(0xb8b4a8))
    for side in (1, -1):
        piece(sphere(0.5, 10), paper, arm, "hand_r", loc=tuple(hand + Vector((-0.14, side * 0.04, 0.6))), rot=(side * 0.25, -0.22, 0), scale=(0.04, 0.12, 0.38), name=f"vane_{side}", colour=hide(PAPER, 0x9a968c, mottle=0.15, freq=10))
    piece(tube([(0, 0, 0), (0.06, 0, -0.2), (0.12, 0, -0.42)], [0.04, 0.03, 0.0], 6), nib, arm, "hand_r", loc=tuple(hand), name="nib")
    piece(cone(0.016, 0.1, 5), glow, arm, "hand_r", loc=tuple(hand + Vector((0.115, 0, -0.38))), rot=(0, PI - 0.28, 0), name="nib_tip")
    # The orbit: the struck lines it carries, pages and bars of ink, ringed about it.
    orbit = lib.link(bpy.data.objects.new("orbit", None))
    for i in range(9):
        a = i / 9 * math.tau
        r = 0.78
        if i % 3 == 0:
            fn = page_mesh(0.34, 0.46, 0.025, 4, seed=20 + i)
        else:
            # A bar of ink, with one pale line struck through it.
            fn = page_mesh(0.5, 0.11, 0.05, 1, seed=20 + i, sheet_hex=INK, bar_hex=PAPER, bar_h=0.12)
        fn()
        slab = bpy.context.active_object
        slab.name = f"slab_{i}"
        slab.data.materials.append(paper if i % 3 == 0 else ink)
        slab.location = (math.cos(a) * r, math.sin(a) * r, 1.55 + 0.25 * math.sin(i * 1.7))
        slab.rotation_euler = (0.15 * math.sin(i), 0.2 * math.cos(i * 1.3), a)
        slab.parent = orbit

    def hover(t, k=1.0):
        return (0, 0, (0.24 + 0.05 * s(t)) * k)

    def idle(t):
        return {"_root": hover(t), "skirt": [("y", 0.04 * s(t, 1, 0.2)), ("x", 0.03 * s(t, 1, 0.45))], "chest": [("y", 0.03 * s(t))], "head": [("z", 0.12 * s(t, 1, 0.3))], "arm_l": [("x", 0.06 * s(t))], "arm_r": [("x", -0.06 * s(t)), ("y", -0.1)], "fore_r": [("y", -0.3)]}

    def walk(t):
        # It does not walk: it glides, leaning in, the robe trailing.
        return {"_root": hover(t * 2), "pelvis": [("y", 0.12)], "skirt": [("y", 0.3 + 0.05 * s(t, 2))], "chest": [("y", 0.05)], "arm_l": [("y", 0.25 + 0.05 * s(t))], "arm_r": [("y", 0.1)], "fore_r": [("y", -0.3)]}

    def windup(t):
        # The quill raised high and back; the other hand held out flat.
        k = ease(t / 0.6)
        return {"_root": hover(t), "arm_r": [("y", -2.5 * k), ("x", 0.4 * k)], "fore_r": [("y", -0.5 * k)], "arm_l": [("y", -1.3 * k), ("x", 0.3 * k)], "fore_l": [("y", -0.2 * k)], "chest": [("y", -0.15 * k), ("z", 0.25 * k)], "head": [("y", -0.15 * k)], "skirt": [("y", -0.1 * k)]}

    def attack(t):
        # One stroke, down and across: the line through the hunter.
        k = blow(t, rise=0.4)
        up = 1 - ease(t / 0.4)
        return {"_root": (0.1 * k, 0, 0.24), "arm_r": [("y", -2.5 * up - 0.9 * k), ("x", 0.4 * up - 0.7 * k)], "fore_r": [("y", -0.5 * up)], "arm_l": [("y", -0.4)], "chest": [("y", -0.15 * up + 0.35 * k), ("z", 0.25 * up - 0.45 * k)], "skirt": [("y", 0.2 * k)]}

    def cast(t):
        # Both arms raised and spread, writing in the air.
        return {"_root": (0, 0, 0.32 + 0.06 * s(t, 2)), "arm_l": [("x", -1.3), ("y", -0.8 + 0.15 * s(t, 2))], "arm_r": [("x", 1.3), ("y", -0.8 + 0.15 * s(t, 2, 0.5))], "fore_l": [("y", -0.4)], "fore_r": [("y", -0.4)], "head": [("y", -0.3)], "chest": [("y", -0.12)], "skirt": [("x", 0.06 * s(t))]}

    def leap(t):
        k = ease(t / 0.5)
        return {"_root": (0, 0, 0.24 + 0.4 * k), "skirt": [("y", 0.25 * k)], "arm_l": [("x", -0.6 * k)], "arm_r": [("x", 0.6 * k)]}

    def die(t):
        # The hover gives out: it sinks, folds forward and lies spread on the floor.
        k = ease(t / 0.5)
        fall = ease((t - 0.35) / 0.5)
        return {"_root": (0, 0, 0.24 * (1 - k) - 0.5 * k + 0.62 * fall), "root": [("y", 1.4 * fall)], "chest": [("y", 0.45 * k)], "head": [("y", 0.4 * k)], "arm_l": [("x", -0.6 * k)], "arm_r": [("x", 0.6 * k)], "skirt": [("y", -0.5 * k)]}

    lib.clip(arm, "idle", 60, idle)
    lib.clip(arm, "walk", 40, walk)
    lib.clip(arm, "windup", 20, windup)
    lib.clip(arm, "attack", 18, attack)
    lib.clip(arm, "cast", 40, cast)
    lib.clip(arm, "leap", 20, leap)
    lib.clip(arm, "die", 40, die)
    return arm


def built(fn):
    """Every model leaves out texture coordinates: nothing it draws is textured."""
    def run():
        arm = fn()
        lib.drop_uvs()
        return arm
    return run


CREATURES = {name: built(fn) for name, fn in {
    "charger": charger,
    "leaper": leaper,
    "exploder": exploder,
    "egg": egg,
    "totem": totem,
    "queen": queen,
    "warden": warden,
    "colossus": colossus,
    "commander": commander,
    "commander_foot": commander_foot,
    "redactor": redactor,
}.items()}
