"""
The Mirror Choir (weekly rush): a tall singer in a bell of pale robes that
floats above the floor, a porcelain mask with an open, softly lit mouth, a
collar of thin silver pipes like an organ's, and long sleeves. It moves in
the "song" style (duelkit.py). The copies are this same model; what gives
the real one away is drawn by the game (its shadow), not baked in here.
"""
import math

import duelkit as k
from duelkit import piece, stone, hide, flat, sphere, tube, chisel

ROBE, ROBE_HEM, SILVER, MASK = 0xe0e2ec, 0x8a90a8, 0xc8ccd8, 0xf4f0ea


def choir():
    H = 2.0
    arm = k.figure("choir", H, 0xb8bccc, 0xdcdeea, slim=0.8)
    cloth = k.painted("cloth", rough=0.85)
    metal = k.painted("steel", rough=0.3, metal=0.8)
    voice = k.accent(0xa8c8ff, 4)
    # The robe: a long bell from the chest to the floor, hiding the legs.
    k.coat(arm, cloth, hide(ROBE, ROBE_HEM, mottle=0.06, freq=4), H, flare=0.42, length=0.62, top=0.7, name="robe")
    piece(tube([(0, 0, 0), (0, 0, 0.3)], [0.15, 0.17], 12), cloth, arm, "chest", loc=(0, 0, 1.2), name="bodice", colour=hide(ROBE, ROBE_HEM, mottle=0.05), smooth=False)
    # Sleeves: wide at the wrist.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(tube([(0, 0, 0), (0.06, side * 0.02, -0.3)], [0.06, 0.11], 8), cloth, arm, f"fore_{sd}", loc=(0.03, side * 0.28, 1.13), name=f"sleeve_{sd}", colour=hide(ROBE, ROBE_HEM, mottle=0.05), smooth=False)
        piece(sphere(0.04, 8), cloth, arm, f"fore_{sd}", loc=(0.1, side * 0.3, 0.86), name=f"hand_{sd}", colour=flat(0xd8d4dc))
    # A collar of silver pipes, tallest at the back.
    for i in range(9):
        a = (i / 8 - 0.5) * math.pi * 1.4 + math.pi
        h = 0.1 + 0.08 * math.cos(a - math.pi) ** 2
        piece(tube([(0, 0, 0), (0, 0, h)], [0.018, 0.014], 6), metal, arm, "chest", loc=(math.cos(a) * 0.15, math.sin(a) * 0.15, 1.5), name=f"pipe_{i}", colour=stone(SILVER, var=0.05), smooth=False)
    # The mask: smooth porcelain, the mouth open and lit.
    piece(sphere(0.11, 12), cloth, arm, "head", loc=(0.02, 0, 1.73), scale=(0.95, 0.9, 1.15), name="mask", colour=flat(MASK))
    piece(sphere(0.025, 8), voice, arm, "head", loc=(0.12, 0, 1.68), scale=(0.5, 1.2, 1.5), name="mouth")
    for side in (1, -1):
        piece(chisel(0.1, 0.0), voice, arm, "head", loc=(0.115, side * 0.04, 1.76), scale=(0.005, 0.022, 0.006), name=f"eye_{'l' if side > 0 else 'r'}")
    # A hood drawn back behind the mask.
    piece(tube([(0, 0, -0.06), (-0.04, 0, 0.1), (-0.1, 0, 0.16)], [0.13, 0.12, 0.02], 10), cloth, arm, "head", loc=(-0.05, 0, 1.72), name="hood", colour=hide(ROBE_HEM, 0x5a6078, mottle=0.08), smooth=False)
    k.clips(arm, "song", hover=0.1)
    return arm


BUILDERS = {"choir": choir}
