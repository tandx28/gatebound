"""
Vesk, the Ashen Duelist (weekly rush): a lean swordsman in a long ash-grey
coat with a high collar, a half-cape on one shoulder and a long single-edged
blade whose edge smoulders. Embers glow in cracks along his sword arm. He
moves in the "blade" style (duelkit.py): the held cut is drawn far back and
held, the attack a long flat cut.
"""
import duelkit as k
from duelkit import piece, stone, hide, flat, sphere, tube, chisel

COAT, COAT_HEM, SKIN, STEEL, EMBER = 0x6a645e, 0x34302c, 0x8a7a6c, 0xb4b8c0, 0xff7a30


def ashduelist():
    H = 2.0
    arm = k.figure("ashduelist", H, 0x3e3834, 0x6a625c, slim=0.85)
    cloth = k.painted("cloth", rough=0.9)
    metal = k.painted("steel", rough=0.35, metal=0.7)
    ember = k.accent(EMBER, 5)
    # The coat's tails: split behind, open in front, so the legs show as he moves.
    for side in (1, -1):
        piece(chisel(0.25, 0.02), cloth, arm, "pelvis", loc=(-0.08, side * 0.07, 0.78), rot=(side * 0.12, 0.16, 0), scale=(0.03, 0.09, 0.3), name=f"tail_{'l' if side > 0 else 'r'}", colour=hide(COAT, COAT_HEM, mottle=0.12, freq=5), smooth=False)
    # The coat's body and its high collar.
    piece(tube([(0, 0, 0), (0, 0, 0.36)], [0.17, 0.19], 10), cloth, arm, "chest", loc=(0, 0, 1.12), name="jacket", colour=hide(COAT, COAT_HEM, mottle=0.1, freq=6), smooth=False)
    piece(tube([(0, 0, 0), (-0.02, 0, 0.12)], [0.12, 0.15], 10), cloth, arm, "chest", loc=(-0.01, 0, 1.5), name="collar", colour=flat(COAT_HEM), smooth=False)
    # A half-cape over the left shoulder, hanging down the back.
    piece(chisel(0.2, 0.02), cloth, arm, "chest", loc=(-0.12, 0.1, 1.2), rot=(0.15, 0.18, 0), scale=(0.03, 0.16, 0.36), name="cape", colour=hide(0x3a2420, 0x1a100e, mottle=0.1), smooth=False)
    # A narrow face under a swept hood of ash-grey hair.
    piece(sphere(0.115, 10), cloth, arm, "head", loc=(0.0, 0, 1.73), scale=(1.05, 0.95, 1.0), name="hair", colour=hide(0x6a6460, 0x3a3634, mottle=0.2, freq=12))
    piece(sphere(0.06, 8), metal, arm, "head", loc=(0.09, 0, 1.69), scale=(0.6, 1.3, 0.7), name="mask", colour=stone(0x2a2624, var=0.05))
    piece(chisel(0.1, 0.0), ember, arm, "head", loc=(0.13, 0, 1.71), scale=(0.008, 0.06, 0.008), name="eyes")
    # Embers in the cracks of his sword arm.
    for i, z in enumerate((1.22, 1.08, 0.96)):
        piece(chisel(0.1, 0.0, seed=i), ember, arm, "fore_r" if z < 1.15 else "arm_r", loc=(0.05, -0.3, z), rot=(0.4 * i, 0, 0.3), scale=(0.01, 0.03, 0.006), name=f"crack_{i}")
    # Gauntlets and boots.
    for side in (1, -1):
        sd = "l" if side > 0 else "r"
        piece(chisel(0.3, 0.01), metal, arm, f"fore_{sd}", loc=(0.11, side * 0.3, 0.88), scale=(0.06, 0.05, 0.05), name=f"glove_{sd}", colour=stone(0x3a3634, var=0.05), smooth=False)
        piece(tube([(0, 0, 0), (0, 0, -0.34)], [0.07, 0.065], 8), cloth, arm, f"shin_{sd}", loc=(0.02, side * 0.1, 0.44), name=f"boot_{sd}", colour=flat(0x1e1a18), smooth=False)
    k.sword(arm, -1, metal, ember, H, length=0.78, width=0.03, curve=0.08, colour=STEEL, edge=0xe8d8c8)
    k.clips(arm, "blade")
    return arm


BUILDERS = {"ashduelist": ashduelist}
