# An Unreal version, with the same mechanics

Status: **the groundwork is done and tested; the Unreal project itself is not
started.** It needs Unreal Engine installed, which needs an Epic Games account
and about 50 GB, so it is the owner's step (below).

## The one rule: one simulation, two ways of drawing it

The game's rules live in `src/game`: a pure simulation with no rendering, no
DOM, no clock of its own and seeded randomness. The web version draws it with
three.js. The Unreal version must not re-write those rules in C++ or
Blueprints: two copies of the rules drift apart with every change, and "the
same mechanics" stops being true within a week.

Instead, Unreal runs **the same simulation code**, through a JavaScript plugin,
and only draws what it is told:

```
            src/game  (the rules, TypeScript)
                │
         src/game/bridge.ts   createSession(seed, save) → frame(input, dt, day) → Snapshot
           ┌────┴─────────────────────────┐
   web: src/main.ts + three.js     Unreal: Puerts plugin loads dist-sim/sim.mjs,
   (unchanged)                     C++/Blueprint actors draw each Snapshot
```

Every change to the rules lands in both versions at once, because there is only
one copy of them. The balance bot and the tests keep guarding both.

## What exists now

- **`src/game/bridge.ts`**: the whole game behind plain data. An engine sends
  one `BridgeInput` a frame (movement, aim, pointer, keys pressed and held) and
  gets back a `Snapshot`: the player, every enemy and echo with a stable id,
  shots, warning zones, effects, pillars, traps, notices, floating text,
  sounds to play, camera shake, the current cutscene, the plaza between gates
  (`town`: who walks it, what is in reach, badges), and the board's and
  pause menu's buttons laid out on the 1280 × 720 board. It runs the same fixed
  120 Hz steps as the web version.
- **`npm run build:sim`**: builds `dist-sim/sim.mjs` (ES module) and
  `dist-sim/sim.cjs`, about 300 KB, with no three.js and no DOM, then runs it
  in plain Node as a check (`tools/sim-smoke.mjs`). GitHub Actions runs this on
  every push, so the bundle never silently starts needing a browser.
- **`src/game/bridge.test.ts`**: the same seed and inputs always give the same
  game; snapshots survive JSON; short frames add up to whole steps; a click on
  a button acts as on the web; saves move between versions; junk input is
  ignored.
- **Shared saves**: `session.save()` is the same JSON the web version keeps,
  and `createSession(seed, saveText)` reads either version's save.
- **Shared models**: every Blender model is a `.glb` in `public/models/gen/`
  (creatures with their clips: idle, walk, windup, attack, cast, leap, die;
  and `props.glb` with every pillar shape). Unreal imports glTF directly
  (Interchange), so both versions use the same art.

## Steps to start the Unreal project (the owner's, or with the owner's go-ahead)

1. Install **Unreal Engine 5** from the Epic Games Launcher (needs an Epic
   account; about 50 GB). On a Mac, also Xcode, for C++ projects.
2. Create a C++ project in `unreal/` (Third Person or Blank template).
3. Add **Puerts** (https://github.com/Tencent/puerts, MIT licence), the
   JavaScript/TypeScript plugin for Unreal, to `unreal/Plugins/`.
4. Copy `dist-sim/sim.mjs` into the project's script folder on each build
   (a small script will do it; `npm run build:sim` first).
5. Import `public/models/gen/*.glb` and `public/models/*.glb` (KayKit, CC0).

Then the work, in order:

| Piece | What it does | Size |
| --- | --- | --- |
| Game mode | Holds one `Session`; ticks `frame()` every frame with the input; keeps the save in a SaveGame slot as the same JSON | small |
| Input | Enhanced Input actions mapped to the web key codes (`KeyQ`, `Space`, `Mouse0`...), the cursor traced onto the floor for `aim` | small |
| Actors | One actor per snapshot id: player, enemy kinds (the same models and clip names), echoes, shots; spawned and removed as ids appear and go | medium |
| Room | Floor, walls and doors from the gate and room in the snapshot; pillars from `props.glb` by style | medium |
| Effects | Each `fx` kind, zone and blast drawn with Niagara; screen shake | large |
| Board and HUD | UMG widgets that draw `snapshot.buttons` and the bars; clicks sent back as pointer + `Mouse0` | medium |
| Sound and music | The web version synthesises its sound; Unreal needs either the same synthesis or recorded versions of each sound id | medium |
| Cutscenes | Drawn from `snapshot.cutscene` (scene id and beat); the scripts are in `src/game/cutscenes.ts` | medium |

What stays out of the Unreal project, always: damage, health, timing,
AI, loot, levels, quests, the secret. Those are the simulation's, and only
the simulation's.

## Coordinates

The simulation is a flat 1400 × 900 floor; point `(x, y)` is three.js
`(x, 0, y)`, so in Unreal (Z up, centimetres) a sensible mapping is
`(x, y) → (x, y, 0)` in Unreal units, facing angle `a` → yaw `a` in radians.
Heights in the web version's figures are about 46 units for a person.
