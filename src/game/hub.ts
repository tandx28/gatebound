/**
 * The city of Veyra between gates: a walkable dusk plaza in place of the
 * dimmed dungeon room behind the board.
 *
 * This file is the shared contract between the hub's rules (src/game), its
 * art (tools/blender/city.py, src/render/city.ts), the HUD (prompts, minimap)
 * and the sound. Positions are simulation points on the plaza's own plane,
 * `TOWN.w × TOWN.h`, with the same conventions as a gate room: point (x, y)
 * is three.js (x, 0, y). Change a position here and every layer follows.
 */
import type { HubTab } from "./state";

/** The plaza's size: about two screens wide and one and a half deep. */
export const TOWN = { w: 2400, h: 1500 };

/** Where the hunter stands on arrival, and after leaving through a portal. */
export const TOWN_SPAWN = { x: 1200, y: 980 };

/** How close (from a door point) the hunter must be for the E prompt. */
export const TOWN_REACH = 110;

export type BuildingId = "association" | "smithy" | "apothecary" | "shrine" | "echoyard" | "archive" | "lodge" | "trophies" | "merchant";

export interface Building {
  id: BuildingId;
  /** Shown in the E prompt and on the minimap. */
  name: string;
  /** Board tabs it opens; the first is shown first. Empty: it opens its own panel. */
  tabs: HubTab[];
  /** Centre of the building's footprint (a solid rectangle the hunter walks round). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The point in front of the door where the prompt appears. */
  door: { x: number; y: number };
  /** Which way the front faces (radians, simulation angle). */
  facing: number;
}

/** North wall: the Association; west: smithy and apothecary; east: shrine and echo yard; south corners: lodge and trophy hall. */
export const BUILDINGS: Building[] = [
  { id: "association", name: "Hunter Association", tabs: ["gates", "trials", "quests"], x: 1200, y: 190, w: 560, h: 260, door: { x: 1200, y: 360 }, facing: Math.PI / 2 },
  { id: "smithy", name: "Smithy", tabs: ["shop", "gear"], x: 250, y: 480, w: 300, h: 260, door: { x: 440, y: 480 }, facing: 0 },
  { id: "apothecary", name: "Apothecary", tabs: ["supplies"], x: 250, y: 900, w: 280, h: 240, door: { x: 430, y: 900 }, facing: 0 },
  { id: "shrine", name: "Shrine of the Ledger", tabs: ["skills", "hunter"], x: 2150, y: 480, w: 300, h: 260, door: { x: 1960, y: 480 }, facing: Math.PI },
  { id: "echoyard", name: "Echo Yard", tabs: ["echoes"], x: 2150, y: 900, w: 300, h: 260, door: { x: 1960, y: 900 }, facing: Math.PI },
  { id: "archive", name: "Notice Board", tabs: ["story", "bestiary"], x: 820, y: 470, w: 140, h: 40, door: { x: 820, y: 530 }, facing: Math.PI / 2 },
  { id: "lodge", name: "Hunter's Lodge", tabs: [], x: 330, y: 1330, w: 360, h: 220, door: { x: 520, y: 1250 }, facing: -Math.PI / 4 },
  { id: "trophies", name: "Trophy Hall", tabs: [], x: 2070, y: 1330, w: 360, h: 220, door: { x: 1880, y: 1250 }, facing: -3 * Math.PI / 4 },
  { id: "merchant", name: "Wandering Merchant", tabs: [], x: 1580, y: 470, w: 160, h: 120, door: { x: 1580, y: 560 }, facing: Math.PI / 2 },
];

/** The plaza has one portal now: every adventure is chosen on the board it opens. */
export type PortalId = "gate";

export interface Portal {
  id: PortalId;
  name: string;
  x: number;
  y: number;
  /** Radius of the ring the hunter steps into. */
  r: number;
}

/**
 * One tall upright portal in the plaza's centre, its opening facing the
 * spawn point. Walking into it opens the Adventure section, where every kind
 * of gate is picked: rank gates, keys, the sealed gate on Gates; the Daily
 * Rift, the Tower, the Time Trial, Boss Rush, the Margin and the training
 * ground on Trials. `r` is the dais round its foot, the ring stepped into.
 */
export const PORTALS: Portal[] = [{ id: "gate", name: "Gate Portal", x: 1200, y: 700, r: 70 }];

/** Solid round obstacles: the fountain and lantern posts. */
export const TOWN_PROPS: { kind: "fountain" | "lantern" | "stall" | "tree"; x: number; y: number; r: number }[] = [
  { kind: "lantern", x: 700, y: 700, r: 14 },
  { kind: "lantern", x: 1700, y: 700, r: 14 },
  { kind: "lantern", x: 700, y: 1100, r: 14 },
  { kind: "lantern", x: 1700, y: 1100, r: 14 },
  // A small fountain in the north-west corner of the square, where a stall once stood.
  { kind: "fountain", x: 640, y: 300, r: 60 },
  { kind: "stall", x: 1760, y: 300, r: 60 },
  { kind: "tree", x: 1000, y: 380, r: 40 },
  { kind: "tree", x: 1400, y: 380, r: 40 },
];

/** Someone standing or walking in the plaza. Named people talk; townsfolk walk set paths. */
export interface Townsfolk {
  /** "mara", "dov" or "folk". */
  who: string;
  x: number;
  y: number;
  px: number;
  py: number;
  facing: number;
  /** Index into its path, and progress along the current leg. */
  leg: number;
  t: number;
  /** Looks: which of the human figures to draw. */
  look: number;
  /** Which of FOLK_PATHS (town.ts) a townsperson walks; -1 for Mara and Dov, who stand. */
  path: number;
  /** Walking this step, for the view's stride. */
  moving: boolean;
}

/** The plaza's state while the hunter is in it. Null whenever the hunter is anywhere else. */
export interface TownState {
  /** True while the board is open over the plaza (Tab, E at a building, a portal). */
  boardOpen: boolean;
  /** The building or portal in reach, for the E prompt. */
  near: BuildingId | PortalId | null;
  people: Townsfolk[];
  /** Seconds since arrival: drives lanterns lighting, fountain and the like in the view. */
  age: number;
  /** Mara or Dov, when one of them is nearer than any door: E talks to them. Never set together with `near`. */
  talk: "mara" | "dov" | null;
  /** The building whose board is open (E at its door), for the board to show its tabs first; null when opened by Tab or a portal. */
  at: BuildingId | null;
  /** Where a click sent the hunter walking; null when walking by keys. */
  target: { x: number; y: number } | null;
  /** What to open on arriving at `target`: the building or portal clicked. */
  goal: BuildingId | PortalId | null;
  /** The portal ring the hunter is standing in, so stepping in opens it once, not every step. */
  inPortal: PortalId | null;
  /** How many lines Mara and Dov have said this visit, so E brings the next one. */
  talks: { mara: number; dov: number };
}
