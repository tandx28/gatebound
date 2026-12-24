"""
The Eclipse Twins (weekly rush): Lumen, the bright twin, in pale gilt mail
with a halo ring behind her head and a short blade in each hand ("twin"
style); Umbra, the dark twin, hooded in violet-black with a dark orb in one
hand and a crescent blade in the other ("song" style for her casting).
Each is its own model; they share a build so they read as sisters.
"""
import math

import duelkit as k
from duelkit import piece, stone, hide, flat, sphere, tube, chisel


def lumen():
    H = 2.0
    arm = k.figure("lumen", H, 0xd8c8a0, 0xf0e4c8, slim=0.85)
    mail = k.painted("mail", rough=0.4, metal=0.6)
    cloth = k.painted("cloth", rough=0.85)
    light = k.accent(0xfff0b0, 4)
    gilt = stone(0xd8c080, 0xfff0c8, var=0.06)
    k.coat(arm, cloth, hide(0xf0e8d8, 0xc8b890, mottle=0.06), H, flare=0.24, length=0.17)
    piece(chisel(0.3, 0.01), mail, arm, "chest", loc=(0.03, 0, 1.36), scale=(0.14, 0.19, 0.18), name="cuirass", colour=gilt, smooth=False)
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(sphere(0.11, 10), mail, arm, f"arm_{sd}", loc=(0, side * 0.24, 1.5), scale=(1.1, 1, 0.7), name=f"pauldron_{sd}", colour=gilt)
        piece(tube([(0, 0, 0), (0, 0, -0.34)], [0.07, 0.06], 8), mail, arm, f"shin_{sd}", loc=(0.02, side * 0.1, 0.46), name=f"greave_{sd}", colour=gilt, smooth=False)
        k.sword(arm, side, mail, light, H, length=0.46, width=0.03, curve=0.02, colour=0xe8e0c8, edge=0xffffff, name="blade")
    piece(sphere(0.11, 10), cloth, arm, "head", loc=(0.0, 0, 1.74), scale=(1.0, 0.95, 1.05), name="hair", colour=hide(0xf8e8b0, 0xd8c070, mottle=0.15, freq=10))
    piece(sphere(0.055, 8), mail, arm, "head", loc=(0.085, 0, 1.7), scale=(0.6, 1.2, 0.8), name="face", colour=flat(0xf0e0c8))
    # The halo: a thin lit ring standing behind her head.
    halo = []
    for i in range(12):
        a = i / 12 * math.tau
        halo.append(piece(chisel(0.1, 0.0, seed=i), light, arm, "head", loc=(-0.12, math.cos(a) * 0.17, 1.8 + math.sin(a) * 0.17), rot=(a, 0, 0), scale=(0.008, 0.045, 0.01), name=f"halo_{i}"))
    k.clips(arm, "twin")
    return arm


def umbra():
    H = 2.0
    arm = k.figure("umbra", H, 0x1a1626, 0x2e2840, slim=0.85)
    cloth = k.painted("cloth", rough=0.9)
    metal = k.painted("steel", rough=0.35, metal=0.6)
    dark = k.accent(0xb080ff, 4)
    k.coat(arm, cloth, hide(0x3a3050, 0x1a1428, mottle=0.12), H, flare=0.34, length=0.44)
    piece(tube([(0, 0, 0), (0, 0, 0.36)], [0.16, 0.18], 10), cloth, arm, "chest", loc=(0, 0, 1.12), name="bodice", colour=hide(0x2a2238, 0x14101e, mottle=0.1), smooth=False)
    # The hood, deep, with two violet points for eyes inside it.
    piece(tube([(0, 0, -0.1), (0, 0, 0.08), (-0.03, 0, 0.2)], [0.14, 0.15, 0.02], 10), cloth, arm, "head", loc=(-0.01, 0, 1.72), name="hood", colour=hide(0x2a2238, 0x0c0a14, mottle=0.1), smooth=False)
    for side in (1, -1):
        piece(sphere(0.012, 6), dark, arm, "head", loc=(0.11, side * 0.035, 1.72), name=f"eye_{'l' if side > 0 else 'r'}")
    # A dark orb above the left hand, a crescent blade in the right.
    piece(sphere(0.08, 12), dark, arm, "fore_l", loc=(0.16, 0.32, 0.97), name="orb")
    # Three thin dark bands cage the orb without hiding it.
    for i in range(3):
        piece(chisel(0.1, 0.0, seed=i), metal, arm, "fore_l", loc=(0.16, 0.32, 0.97), rot=(0, 0, i * math.pi / 3), scale=(0.1, 0.006, 0.012), name=f"cage_{i}", colour=stone(0x18141f, var=0.05), smooth=False)
    k.sword(arm, -1, metal, dark, H, length=0.5, width=0.035, curve=0.16, colour=0x3a3448, edge=0xb8a0e8, name="crescent")
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(tube([(0, 0, 0), (0, 0, -0.34)], [0.065, 0.06], 8), cloth, arm, f"shin_{sd}", loc=(0.02, side * 0.1, 0.44), name=f"boot_{sd}", colour=flat(0x14101c), smooth=False)
    k.clips(arm, "twin")
    return arm


BUILDERS = {"lumen": lumen, "umbra": umbra}
