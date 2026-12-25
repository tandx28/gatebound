# Untitled Levelling Game

[![Play in your browser](https://img.shields.io/badge/play-in%20your%20browser-5ee6ff?style=flat-square)](https://tandexun.dev/gatebound/)
[![Test and deploy](https://github.com/tandx28/gatebound/actions/workflows/deploy.yml/badge.svg)](https://github.com/tandx28/gatebound/actions/workflows/deploy.yml)
[![MIT licence](https://img.shields.io/badge/licence-MIT-ffd84a?style=flat-square)](LICENSE)

**A free, open-source 3D action RPG that runs in your browser.** You are the
lowest-ranked hunter in the city of Veyra. A gate goes wrong, you should have
died, and you wake with your name entered in the Ledger: a system only you can
see, which rewards progress and punishes failure.

### ▶ [Play it now](https://tandexun.dev/gatebound/) — no download, no account

Desktop browser with keyboard and mouse, or a game controller (Xbox or PlayStation layout). Progress saves in your browser.

![The hunter facing the Brood Queen and a stone warden among broken columns](docs/hero.jpg)

## Why play it

- **Hard but fair.** Three hits kill a fresh hunter, and every attack is
  telegraphed on the floor before it lands.
- **Level from nothing.** Ranks E to S, levels to 60, gear in six rarities with
  random perks, nine mythics earned only by deeds, each with its own ultimate.
- **Raise an army.** Bind the enemies you kill, bosses included, as echoes
  that fight beside you.
- **Four classes, twenty skills, five weapon types**, each with its own look and
  effects.
- **Endless after the story:** New Game+, Nightmare, the Tower, a Time Trial,
  a Boss Rush, a Weekly Rush of ten masters met nowhere else (a new order
  every Monday), and a secret boss for those who read the margins.
- **Everything is made in code:** the levels, the music, the sound, most of
  the art. The whole game is about 6 MB.

## Everything in it

- Real-time combat in 3D: five weapon types, two weapon slots, a dash with
  invulnerability, twenty skills in a loadout of up to seven. Heavy blows stagger.
- Gates of rank E to S, each a generated set of rooms ending in a boss with
  phases. Rooms have pillars to fight around and traps in the floor that
  hurt whoever stands on them. Hard from the first room: three hits kill a
  fresh hunter. A new game's first gate explains itself, one tip a room.
- Sealed gates, lit red: no way out, a boss already awake with guards, and a
  prize. One stands on the board each day, and one gate in six is sealed.
- Five stats, levels to 60, equipment in six rarities with random perks,
  eight mythics earned only by deeds, titles, potions and a flask.
- A daily quest, and a penalty zone if you miss it.
- Prices in town follow the hunter: gear, supplies, the flask and the Blank
  Page cost the same share of a gate at Rank S as at Rank E, and rise again in
  New Game+. A legendary is about an hour of play at its rank. The first stock
  reset each day is free; more cost gold. The wandering merchant's cosmetics
  take about a week of bounties in Ledger Marks. The measured income behind
  this is in docs/ECONOMY.md.
- Heat: ten modifiers to switch on before a gate (the HEAT button under Adventure > Gates; harder
  enemies, no potions, darkness, a dash that costs health...), each paying
  more experience and gold. The highest heat cleared per rank is recorded.
- The Daily Rift (Adventure > Trials; walk into the portal in town): the same gate for
  every hunter on a given day, with two of the day's heat modifiers, timed,
  and a first-clear bonus in gold and Ledger Marks.
- In about one gate in three, something else is in a room: a Ledger Thief
  running for a door with stolen loot, a cursed altar offering a pact, a
  sealed vault to hold, a rival hunter's duel, a floor that falls in
  warned lines, a peddler's cart, or a chest that may be a mimic.
- Elites with one or two affixes (shielded, vampiric, splitting, hasting,
  frostbound, thorned, shifting, caller), shown by a coloured ring and name.
- Emergency quests, a hidden trial, key dungeons, gate breaks.
- The Rite of Echoes: after it, the enemies you kill, bosses included, can
  be bound to fight beside you, ordered to hunt, guard or hold, sent away
  and called back.
- Four classes, chosen under Hunter > Class & Titles once the rite is done, each with its
  own power on H: Echo Caller (the army), Vanguard (Bulwark), Ranger (Arrow
  Storm) and Arcanist (Overflow, from New Game+ 1).
- Twenty skills on four pages of Hunter > Skills: blade, guard, arcane, echo,
  each with its own effect (a falling star, rock spikes, chain lightning...).
- Five weapon types: dagger, sword, spear, bow (hold to draw; a full draw
  looses a piercing charged shot) and staff (bolts that burst, shaped by the
  staff's element: fireball, ice shard, lightning, plain light).
- Every named weapon has its own model and its own glow (steady, pulsing,
  flickering, runes that light in turn, or a ripple); mythics have parts that
  circle on their own. The smithy and the equipment page show the weapon
  under the cursor, turning, beside its name.
- Equipment (Hunter > Equipment) is a paper doll: main hand, off hand, body
  and charm. Pick a slot to see only the bag items that fit it, each compared
  with what the slot holds, and equip or sell them there. The bag in the
  smithy can be filtered by kind and rarity and sorted.
- Crit chance stops at 60%; anything past that becomes extra crit damage.
- Every mythic has an ultimate on Y that recharges over 90 s, faster with kills.
  Wearing more than one mythic, choose which ultimate Y uses on the equipment page.
  Point at a mythic in the smithy or on the equipment page to read what its ultimate does;
  SEE ULTIMATE plays it as a short scene staged for that ultimate, with the
  damage numbers on the foes, a running count, and a closing card of what it did
  (foes and a boss strike an Untouchable hunter for 0; Breakwater is used at full
  and at low health; Favour Called starts hurt). Space, Enter or a click returns
  to the board; nothing is won or lost, the cooldown and flask are kept.
- The Training Ground (Adventure > Trials): a still dummy, a walking dummy and
  a striking dummy whose warned blows teach dodging. A meter shows damage a second,
  total, hits, crits and the biggest hit. T leaves, K resets the meter and every
  cooldown, L changes the dummies' rank; Esc's menu does both too. Short ultimate
  cooldown, potions put back, no death, nothing earned.
- Rooms vary: drums, broken columns, obelisks and statues; piers, chained and
  broken piers, pedestals; stalagmites, crystal spires and stacked boulders;
  low walls and groves of slender pillars; cracks, rugs, grave slabs, grates,
  pools and candles on the floor. Walls are laid in courses of stone (rough
  rock in caverns), doorways stand under arches, edge stones run along the
  walls, and each kind of room has its own things against the walls:
  sarcophagi and bones, spear racks and crates, crystals, braziers, hooded
  statues, banners.
- Legendary and mythic gear wears an aura by its perks.
- A Bestiary (Journal > Bestiary): kills per enemy kind, lore at 10 kills, and +10/20/30%
  damage against that kind at 50, 150 and 500 (bosses need a tenth).
- Special gates (sealed, gate break, emergency, hidden door, the trials) open
  with a short scene the first time, then a title card.
- A secret, for those who finish the story: five struck lines, a riddle, and
  something waiting in the margin.
- A story in six chapters with in-engine cutscenes and two endings. Hold Esc
  for two seconds to skip a scene; replay any of them from Journal > Story.
- Bosses pass through stages as they weaken, gaining new attacks: quakes,
  rings of bolts, crossing lines of blasts, falling fire, called guards.
- After the story: New Game+ (three cycles, everything kept, stronger
  gates, one more skill slot and a title each cycle), then Nightmare. Adventure > Trials holds the Tower (an endless climb), the Time Trial (the tower
  against a clock), the Boss Rush (every master at Rank S, timed) and the
  Weekly Rush: ten masters of its own (a tidal warden, a duellist who holds
  his swing, twins who cover each other, a choir of mirrors, a bell-ringer
  on a beat, a clockwork judge of rows and columns, a storm that leads you,
  a burrowing wyrm, a walking furnace and a mother of thorns), dealt into
  seven rounds by the week, five alone, then a pair, then three.
- Every key can be moved (System, or the pause menu: Controls).
- Generated music: each gate writes its own pieces for each kind of room
  (crypt, cavern, shrine, hall, armoury, throne, entrance), with their own
  mode, tempo, lead instrument and groove, moving through themes, builds and
  breakdowns room by room, settling into a calm bed once a room is clear;
  boss songs climb and quicken with each phase. Each room theme has a quiet
  bed of its own (dripping water, far chains, wind, a low hum), and enemies
  die and growl in their own family's voice; a plucked town
  theme (one of three a day) over a bed of crowd, fountain, birds and the
  smith's hammer; synthesised, layered sound effects through a compressed,
  limited mix.
- Progress saves in the browser. Saving inside a gate resumes at the room.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Mouse | Aim |
| Click | Attack |
| Space | Dash |
| Q E R, right click | Skills |
| 1 2 3 | Extra skill slots, opened by New Game+ 1, 2 and 3 |
| F | Potion |
| V B Z | Mana draught, belt item, next belt item |
| X | Swap weapon |
| T | Return Stone: leave the gate |
| G | Bind a remnant (after the rite) |
| H | Class power: send echoes away or call them back (Echo Caller), Bulwark, Arrow Storm, Overflow |
| Y | Mythic ultimate |
| J | Army orders: hunt, guard, hold |
| C | Status and stat points |
| Esc | Pause, save, settings |

Between gates, in the city square:

| Key | Action |
| --- | --- |
| W A S D, click | Walk (a click on a building walks there and opens it) |
| E | Enter the building in front of you, or talk to Mara or Dov |
| Tab | Open or close the gate board |
| Q / E, Z / X | On the board: change section, change page |
| R | Back into the last kind of gate you entered |
| Esc | Close the board (walking away from a building closes it too); with it closed, pause |

With a game controller (standard mapping; PlayStation pads show their own
shapes). The prompts on screen switch to the pad's buttons when it is used
and back to the keys when the keyboard or mouse is; System > Change keys
shows this layout.

| Button | In a gate |
| --- | --- |
| Left stick | Move |
| Right stick | Aim (left idle: the nearest foe ahead) |
| RT / R2 | Attack |
| A / Cross | Dash |
| X, Y, B, LT | Skills 1 to 4 (Y also uses an encounter) |
| RB + X, Y, B | Skills 5 to 7 |
| LB / L1 | Potion |
| RB / R1 | Class power |
| RB + A, RB + d-pad up | Army orders, Return Stone |
| D-pad up, down, left, right | Mana draught, belt item, next belt item, swap weapon |
| L3, R3 | Bind a remnant, mythic ultimate |
| View, Menu | Status, pause |

In menus the d-pad or left stick moves a frame between buttons, A presses,
B backs out, LB/RB change section and LT/RT page; in a cutscene A moves on and holding B skips.
In the plaza A talks or enters, X dashes, Y opens status, View opens the
board and RB goes back into the last gate.

## Run it locally

Needs Node 20.19 or later (or Node 22.12+).

```bash
npm install
npm run dev
```

Other commands:

```bash
npm test          # unit tests
npm run build     # static build in dist/
npm run balance   # bot-played difficulty report
```

## How it is built

TypeScript, Vite and Three.js. The game itself is a pure simulation on a flat
plane (`src/game`), stepped at a fixed 120 Hz and covered by more than 670
unit tests; it knows nothing about rendering or audio. The 3D view
(`src/render/scene3d.ts`), the 2D overlay (`src/render/hud.ts`) and the audio
(`src/audio`) only read its state. Difficulty is tuned against a scripted
player (`src/game/balance`) that plays every rank. Every push to `main` is
tested and deployed by GitHub Actions. [CLAUDE.md](CLAUDE.md) is the full map
of the code and its rules.

## Models made in Blender

The creatures that are not people or skeletons (the charger, leaper,
exploder, egg, totem, Brood Queen, warden and colossus), the Knight Commander
(mounted, and on foot once unhorsed), the secret boss, every pillar shape,
all 33 named weapons, the rooms' walls, doorways and props, the city of
Veyra's buildings, houses, walls and its gate portal, and the site's
pictures are built in Blender **by script**, in
`tools/blender/`: no hand-made files, so anyone can rebuild or change them.

```bash
npm run models            # rebuild every model into public/models/gen/
npm run models -- queen   # just one
npm run models -- weapons # the weapons, all in weapons.glb
npm run art               # the social card and the README picture
```

Needs Blender 5 at `/Applications/Blender.app` (macOS; change the path in
`package.json` elsewhere).

## An Unreal version

Planned, with exactly the same mechanics: Unreal would run this repository's
simulation itself rather than a copy of it. The groundwork (a plain-data
bridge, a standalone simulation build that runs without a browser, shared
saves and shared models) is done; see [docs/UNREAL.md](docs/UNREAL.md).

## Contributing

Bug reports, ideas and pull requests are welcome; see
[CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? See
[SECURITY.md](SECURITY.md).

## Licence

The code is under the [MIT licence](LICENSE). The character models are CC0
(see Credits).

## Credits

Made by [Tan De Xun](https://tandexun.dev). Character models: KayKit
Character Packs (Adventurers, Skeletons) by Kay Lousberg, CC0. See
`public/models/LICENSE.txt`.
