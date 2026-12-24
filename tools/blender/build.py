"""
Build the game's Blender models into public/models/gen/.

    npm run models                      # everything
    npm run models -- charger leaper    # only these

Run by Blender in the background (see package.json); never needs the
Blender window. Each model is rebuilt from scratch from its definition.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import lib  # noqa: E402
from city import build_city  # noqa: E402
from creatures import CREATURES  # noqa: E402
from props import build_props  # noqa: E402
from weapons import build_weapons  # noqa: E402

# The weekly rush's masters: one script each, boss_<kind>.py, exporting BUILDERS
# (model name -> function), so each can be built and changed on its own.
BOSSES = {}
for _f in sorted(os.listdir(HERE)):
    if _f.startswith("boss_") and _f.endswith(".py"):
        BOSSES.update(__import__(_f[:-3]).BUILDERS)

OUT = os.path.normpath(os.path.join(HERE, "..", "..", "public", "models", "gen"))


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    builders = {**CREATURES, **BOSSES, "props": build_props, "weapons": build_weapons, "city": build_city}
    # Models with no skeleton that carry extras for the game (weapons.glb).
    static = {"weapons"}
    # Models stored as 16-bit positions and 8-bit normals (lib.quantize), and the
    # materials of parts the game scales itself, which stay as they are.
    quantized = {"weapons": ("orb",)}
    wanted = args or list(builders)
    os.makedirs(OUT, exist_ok=True)
    for name in wanted:
        if name not in builders:
            raise SystemExit(f"no model called {name}")
        lib.reset()
        builders[name]()
        path = os.path.join(OUT, f"{name}.glb")
        (lib.export_static if name in static else lib.export)(path)
        if name in quantized:
            lib.quantize(path, quantized[name])
        print(f"BUILT {name} -> {path} ({os.path.getsize(path) // 1024} KB)")


main()
