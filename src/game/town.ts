import type { Controls } from "../engine/input";
import { itemPrice } from "./economy";
import { PLAYER, RANK_IDS, RIFT, TOWNLIFE } from "./config";
import { riftUnlocked } from "./rift";
import { seenScenes, startCutscene } from "./cutscenes";
import { BUILDINGS, PORTALS, TOWN, TOWN_PROPS, TOWN_REACH, TOWN_SPAWN, type Building, type BuildingId, type Portal, type PortalId, type Townsfolk } from "./hub";
import { itemDef } from "./items";
import { owns, rushOpen, towerOpen } from "./profile";
import { MAIN } from "./quests";
import { syncBounties } from "./bounties";
import { isTownTab } from "./loop";
import { sfx, visibleTabs, type HubTab, type Profile, type World } from "./state";
import { CHAPTERS, TOWN_TALK } from "./story";

/**
 * The rules of the plaza between gates: walking it, what is in reach, what
 * E and the portals open, the townsfolk, the first-visit scene and the
 * badges over buildings with something new. The layout is in hub.ts; the
 * world's step calls in here only while the mode is "select" and a town is up.
 */

type Rect = { x: number; y: number; w: number; h: number };

/**
 * The board page each building opens: its section, at the page the building
 * stands for (the smithy the Market's shop, the shrine the Hunter's skills,
 * the notice board the Journal's bounties, and so on).
 */
export const BUILDING_TAB: Record<BuildingId, HubTab> = {
  association: "gates",
  smithy: "shop",
  apothecary: "supplies",
  shrine: "skills",
  echoyard: "echoes",
  archive: "bounties",
  lodge: "lodge",
  trophies: "trophies",
  merchant: "merchant",
};

/** What a closed door says, for a building whose page this hunter cannot use yet. */
const LOCKED_DOOR: Partial<Record<BuildingId, string>> = {
  echoyard: "The yard keeps the bound dead. It opens to hunters who walk the Caller's path.",
};

/** What each portal opens, whether it is open to this hunter, and what it says when it is not. */
export const PORTAL_RULES: Record<PortalId, { tab: HubTab; open: (w: World) => boolean; locked: string }> = {
  gate: { tab: "gates", open: () => true, locked: "" },
  // The Daily Rift: its row on the Trials tab says what today's holds (rift.ts).
  rift: { tab: "trials", open: (w) => riftUnlocked(w.profile), locked: `The rift stirs for hunters who have cleared ${RIFT.unlock} gates.` },
  tower: { tab: "trials", open: (w) => towerOpen(w.profile), locked: "The tower lets in Rank C hunters and above." },
  trials: { tab: "trials", open: (w) => towerOpen(w.profile) || rushOpen(w.profile) || w.profile.marginFound, locked: "The trials open to Rank C hunters." },
};

/** Where Mara and Dov stand: beside the Association's door and the smithy's. */
export const TALKERS: { who: "mara" | "dov"; x: number; y: number; facing: number }[] = [
  { who: "mara", x: 1300, y: 400, facing: Math.PI / 2 },
  { who: "dov", x: 470, y: 570, facing: Math.PI / 4 },
];

/**
 * Loops the townsfolk walk, in town coordinates. Each runs in the open,
 * clear of buildings, props and portal rings (a test checks), so the folk
 * need no steering of their own.
 */
export const FOLK_PATHS: [number, number][][] = [
  // Round the gate portal.
  [[900, 610], [1500, 610], [1610, 860], [1200, 1020], [790, 860]],
  // The west lane, by the smithy and the apothecary.
  [[620, 600], [620, 1180]],
  // The east lane, by the shrine and the echo yard.
  [[1780, 600], [1780, 1180]],
  // Along the north side, under the notice board and the merchant.
  [[560, 570], [1840, 570]],
  // Along the south edge, between the lodge and the trophy hall.
  [[640, 1430], [1760, 1430]],
  // A slow square in front of the spawn point.
  [[1000, 850], [1400, 850], [1400, 1040], [1000, 1040]],
];

/** How many looks the view has for townsfolk. */
export const FOLK_LOOKS = 4;

/** Every solid rectangle in the plaza: the buildings' footprints. */
export function townRects(): Rect[] {
  return BUILDINGS.map((b) => ({ x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h }));
}

/** Every solid circle in the plaza: props, and Mara and Dov, who stand their ground. */
export function townCircles(): { x: number; y: number; r: number }[] {
  return [...TOWN_PROPS.map((p) => ({ x: p.x, y: p.y, r: p.r })), ...TALKERS.map((t) => ({ x: t.x, y: t.y, r: TOWNLIFE.personRadius }))];
}

/** How many townsfolk walk the plaza: more as the hunter climbs the ranks. */
export function folkCount(pr: Profile): number {
  return Math.min(TOWNLIFE.folkMax, TOWNLIFE.folk + TOWNLIFE.folkPerRank * Math.max(0, RANK_IDS.indexOf(pr.hunterRank)));
}

function makeFolk(i: number): Townsfolk {
  const path = i % FOLK_PATHS.length;
  const pts = FOLK_PATHS[path];
  // Spread out: the second walker on a loop starts half way round it.
  const leg = Math.floor(i / FOLK_PATHS.length) * Math.ceil(pts.length / 2) % pts.length;
  const f: Townsfolk = { who: "folk", x: 0, y: 0, px: 0, py: 0, facing: 0, leg, t: (i * 0.37) % 1, look: i % FOLK_LOOKS, path, moving: true };
  placeFolk(f);
  f.px = f.x;
  f.py = f.y;
  return f;
}

function placeFolk(f: Townsfolk): void {
  const pts = FOLK_PATHS[f.path];
  const [ax, ay] = pts[f.leg];
  const [bx, by] = pts[(f.leg + 1) % pts.length];
  f.x = ax + (bx - ax) * f.t;
  f.y = ay + (by - ay) * f.t;
  f.facing = Math.atan2(by - ay, bx - ax);
}

/**
 * Arrive in the plaza. `at` is where the hunter stands; by default the
 * spawn point. The board starts closed unless story is waiting to be told
 * on it.
 */
export function enterTown(w: World, at: { x: number; y: number } = TOWN_SPAWN): void {
  const people: Townsfolk[] = TALKERS.map((t, i) => ({ who: t.who, x: t.x, y: t.y, px: t.x, py: t.y, facing: t.facing, leg: 0, t: 0, look: i, path: -1, moving: false }));
  for (let i = 0; i < folkCount(w.profile); i++) people.push(makeFolk(i));
  w.town = {
    boardOpen: w.dialogue !== null || w.pendingDialogue.length > 0,
    near: null,
    people,
    age: 0,
    talk: null,
    at: null,
    target: null,
    goal: null,
    inPortal: null,
    talks: { mara: 0, dov: 0 },
  };
  const p = w.player;
  p.x = p.px = at.x;
  p.y = p.py = at.y;
  // Facing the plaza's middle, away from the Association.
  p.facing = p.bodyFacing = Math.PI / 2;
  p.moving = false;
  findNear(w);
}

/** Where the hunter steps out after a gate: just below the gate portal's ring. */
export function besidePortal(): { x: number; y: number } {
  const g = PORTALS[0];
  return { x: g.x, y: g.y + g.r + TOWNLIFE.beside };
}

/** Open the board over the plaza on a tab (or the first visible one). */
export function openBoard(w: World, tab: HubTab, at: BuildingId | null = null): void {
  const t = w.town;
  if (!t) return;
  t.boardOpen = true;
  t.at = at;
  t.target = null;
  t.goal = null;
  w.tab = visibleTabs(w).includes(tab) ? tab : "gates";
  w.hoverItem = null;
  w.heatOpen = false;
  sfx(w, "click");
}

export function closeBoard(w: World): void {
  const t = w.town;
  if (!t) return;
  t.boardOpen = false;
  t.at = null;
  // Nothing drawn for the board alone outlives it: the item card, the preview, the heat picker.
  w.hoverItem = null;
  w.heatOpen = false;
  w.releaseAsk = -1;
}

/**
 * Where the open board belongs in the plaza, and how far the hunter may walk
 * from there before it closes: the door it was opened at, or the portal ring
 * the hunter stands in. Null for a board opened with Tab out in the open.
 */
export function boardAnchor(w: World): { x: number; y: number; reach: number } | null {
  const t = w.town;
  if (!t || !t.boardOpen) return null;
  const b = t.at ? BUILDINGS.find((x) => x.id === t.at) : undefined;
  if (b) return { x: b.door.x, y: b.door.y, reach: TOWN_REACH + TOWNLIFE.leave };
  const pt = t.inPortal ? PORTALS.find((x) => x.id === t.inPortal) : undefined;
  if (pt) return { x: pt.x, y: pt.y, reach: pt.r + TOWN_REACH / 2 + TOWNLIFE.leave };
  return null;
}

/** E at a building's door: its board, at its own page. A building opened while another's board is up takes its place. */
export function openBuilding(w: World, id: BuildingId): void {
  const b = BUILDINGS.find((x) => x.id === id);
  if (!b) return;
  // A building whose page this hunter cannot use yet (the Echo Yard before the Caller's rite)
  // says so at the door, rather than opening some other page.
  if (!visibleTabs(w).includes(BUILDING_TAB[id])) {
    w.notices.push({ title: b.name.toUpperCase(), body: LOCKED_DOOR[id] ?? "Closed to you for now.", life: 3 });
    sfx(w, "deny");
    return;
  }
  openBoard(w, BUILDING_TAB[id], id);
  if (isTownTab(w.tab)) syncBounties(w);
}

/** Step into (or press E at) a portal: its tab if it is open to this hunter, a notice if not. */
export function enterPortal(w: World, id: PortalId): void {
  const rule = PORTAL_RULES[id];
  const portal = PORTALS.find((x) => x.id === id);
  if (!portal) return;
  if (!rule.open(w)) {
    w.notices.push({ title: portal.name.toUpperCase(), body: rule.locked, life: 3 });
    sfx(w, "deny");
    return;
  }
  openBoard(w, rule.tab);
  sfx(w, "portal");
}

/**
 * Walk to a point in the plaza by itself (a click on the ground or on a
 * building). A building's footprint or a portal's ring sends the hunter to
 * its door, and it opens on arrival. Any movement key takes over again.
 */
export function walkTo(w: World, x: number, y: number): void {
  const t = w.town;
  if (!t || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const pad = TOWN_REACH / 2;
  const b = BUILDINGS.find((b) => Math.abs(x - b.x) <= b.w / 2 + pad && Math.abs(y - b.y) <= b.h / 2 + pad);
  const portal = PORTALS.find((pt) => Math.hypot(x - pt.x, y - pt.y) <= pt.r);
  if (b) {
    t.target = { ...b.door };
    t.goal = b.id;
  } else if (portal) {
    t.target = { x: portal.x, y: portal.y };
    t.goal = portal.id;
  } else {
    t.target = { x: clamp(x, TOWNLIFE.edge, TOWN.w - TOWNLIFE.edge), y: clamp(y, TOWNLIFE.edge, TOWN.h - TOWNLIFE.edge) };
    t.goal = null;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Push a circle out of the plaza's solids and keep it on the plaza. */
export function collideTown(c: { x: number; y: number }, r: number): void {
  for (const rect of townRects()) {
    const nx = clamp(c.x, rect.x, rect.x + rect.w);
    const ny = clamp(c.y, rect.y, rect.y + rect.h);
    const dx = c.x - nx;
    const dy = c.y - ny;
    const d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (d > 0) {
      c.x = nx + (dx / d) * r;
      c.y = ny + (dy / d) * r;
      continue;
    }
    // The centre is inside: out by the nearest side.
    const sides = [c.x - rect.x, rect.x + rect.w - c.x, c.y - rect.y, rect.y + rect.h - c.y];
    const i = sides.indexOf(Math.min(...sides));
    if (i === 0) c.x = rect.x - r;
    else if (i === 1) c.x = rect.x + rect.w + r;
    else if (i === 2) c.y = rect.y - r;
    else c.y = rect.y + rect.h + r;
  }
  for (const o of townCircles()) {
    const dx = c.x - o.x;
    const dy = c.y - o.y;
    const d = Math.hypot(dx, dy);
    const min = o.r + r;
    if (d >= min) continue;
    const ux = d > 0 ? dx / d : 0;
    const uy = d > 0 ? dy / d : 1;
    c.x = o.x + ux * min;
    c.y = o.y + uy * min;
  }
  c.x = clamp(c.x, TOWNLIFE.edge, TOWN.w - TOWNLIFE.edge);
  c.y = clamp(c.y, TOWNLIFE.edge, TOWN.h - TOWNLIFE.edge);
}

/** Work out what is in reach: the nearest door, portal or person within reach. */
export function findNear(w: World): void {
  const t = w.town;
  if (!t) return;
  const p = w.player;
  let best = Infinity;
  t.near = null;
  t.talk = null;
  const consider = (d: number, reach: number, set: () => void) => {
    if (d <= reach && d < best) {
      best = d;
      set();
    }
  };
  for (const b of BUILDINGS) consider(Math.hypot(p.x - b.door.x, p.y - b.door.y), TOWN_REACH, () => ((t.near = b.id), (t.talk = null)));
  for (const pt of PORTALS) consider(Math.hypot(p.x - pt.x, p.y - pt.y), pt.r + TOWN_REACH / 2, () => ((t.near = pt.id), (t.talk = null)));
  for (const who of TALKERS) consider(Math.hypot(p.x - who.x, p.y - who.y), TOWNLIFE.talkReach, () => ((t.near = null), (t.talk = who.who)));
}

/** Which story chapter the hunter is in, 0 to 5; 6 once the story is told. */
export function chapterOf(pr: Profile): number {
  const q = MAIN[pr.quests.main];
  if (!q) return CHAPTERS.length;
  return Math.max(0, CHAPTERS.findIndex((c) => c.quests.includes(q.id)));
}

/** E at Mara or Dov: their next line for this chapter. */
export function talkTo(w: World, who: "mara" | "dov"): void {
  const t = w.town;
  if (!t) return;
  const talk = TOWN_TALK[who];
  // In New Game+ the story starts again but the hunter does not: Mara and Dov
  // talk to the veteran (their last lines), never "your card says Rank E".
  const chapter = w.profile.cycle > 0 ? talk.lines.length - 1 : chapterOf(w.profile);
  const lines = talk.lines[Math.min(chapter, talk.lines.length - 1)];
  const text = lines[t.talks[who] % lines.length];
  t.talks[who] += 1;
  t.target = null;
  w.dialogue = { lines: [{ speaker: talk.speaker, text }], i: 0 };
  sfx(w, "talk");
}

/** The townsfolk walk on and Mara and Dov watch the hunter; runs whether or not the board is open. */
export function stepTownLife(w: World, dt: number): void {
  const t = w.town;
  if (!t) return;
  t.age += dt;
  const p = w.player;
  for (const f of t.people) {
    f.px = f.x;
    f.py = f.y;
    if (f.path < 0) {
      // Mara and Dov stand; they turn to the hunter when near.
      const home = TALKERS.find((x) => x.who === f.who);
      const close = Math.hypot(p.x - f.x, p.y - f.y) < TOWNLIFE.faceReach;
      f.facing = close ? Math.atan2(p.y - f.y, p.x - f.x) : (home?.facing ?? f.facing);
      continue;
    }
    const pts = FOLK_PATHS[f.path];
    const [ax, ay] = pts[f.leg];
    const [bx, by] = pts[(f.leg + 1) % pts.length];
    const len = Math.max(1, Math.hypot(bx - ax, by - ay));
    f.t += (TOWNLIFE.folkSpeed * dt) / len;
    if (f.t >= 1) {
      f.t -= 1;
      f.leg = (f.leg + 1) % pts.length;
    }
    placeFolk(f);
    f.moving = true;
  }
}

/** Walk the hunter: keys first, else toward a clicked point. Dash as in a gate. */
function moveHunter(w: World, input: Controls, dt: number): void {
  const t = w.town!;
  const p = w.player;
  p.dashCd = Math.max(0, p.dashCd - dt);
  p.dashT = Math.max(0, p.dashT - dt);
  const axis = input.axis();
  let mx = axis.x;
  let my = axis.y;
  if (mx !== 0 || my !== 0) t.target = null;
  else if (t.target) {
    const dx = t.target.x - p.x;
    const dy = t.target.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d <= TOWNLIFE.arrive) {
      arrive(w);
    } else {
      mx = dx / d;
      my = dy / d;
    }
  }
  const len = Math.hypot(mx, my);
  if (len > 0) {
    mx /= len;
    my /= len;
  }
  p.moving = len > 0;
  if (p.moving) p.facing = p.bodyFacing = Math.atan2(my, mx);
  if (input.consume("Space", "ShiftLeft", "ShiftRight") && p.dashCd <= 0) {
    const dir = p.moving ? { x: mx, y: my } : { x: Math.cos(p.facing), y: Math.sin(p.facing) };
    p.dashX = dir.x;
    p.dashY = dir.y;
    p.dashT = PLAYER.dashTime;
    p.dashCd = PLAYER.dashCooldown;
    sfx(w, "dash");
  }
  const before = { x: p.x, y: p.y };
  if (p.dashT > 0) {
    p.x += p.dashX * PLAYER.dashSpeed * dt;
    p.y += p.dashY * PLAYER.dashSpeed * dt;
  } else if (p.moving) {
    // The hunter's own pace, as in a gate: Agility shows here too.
    p.x += mx * p.d.moveSpeed * dt;
    p.y += my * p.d.moveSpeed * dt;
  }
  collideTown(p, p.radius);
  // Walking by itself into something solid: give up rather than push for ever.
  if (t.target && p.moving && p.dashT <= 0 && Math.hypot(p.x - before.x, p.y - before.y) < p.d.moveSpeed * dt * 0.2) t.target = null;
}

/** An auto-walk reached its point: open what was clicked. */
function arrive(w: World): void {
  const t = w.town!;
  const goal = t.goal;
  t.target = null;
  t.goal = null;
  if (!goal) return;
  if (BUILDINGS.some((b) => b.id === goal)) openBuilding(w, goal as BuildingId);
  else enterPortal(w, goal as PortalId);
}

/** Stepping into a portal's ring opens it, once per step in. */
function checkPortals(w: World): void {
  const t = w.town!;
  const p = w.player;
  const inside: Portal | undefined = PORTALS.find((pt) => Math.hypot(p.x - pt.x, p.y - pt.y) < pt.r);
  const id = inside?.id ?? null;
  if (id && id !== t.inPortal) {
    t.inPortal = id;
    t.target = null;
    t.goal = null;
    enterPortal(w, id);
    return;
  }
  t.inPortal = id;
}

/** True when the plaza's first-visit scene should play now. */
export function townIntroDue(w: World): boolean {
  const pr = w.profile;
  return w.specialScenes && pr.introSeen && !pr.tips && !pr.scenesSeen.includes("town_intro") && !w.dialogue && !w.cutscene && w.pendingDialogue.length === 0;
}

/** Play the plaza's first-visit scene; the hunter is left where it ends. */
export function playTownIntro(w: World): void {
  closeBoard(w);
  if (!startCutscene(w, "town_intro")) return;
  w.profile.scenesSeen.push("town_intro");
  w.dirty = true;
  w.player.x = w.player.px = 1170;
  w.player.y = w.player.py = 540;
  w.player.facing = w.player.bodyFacing = Math.PI / 2;
}

/**
 * The hunter's input in town. Returns what the world should do: an action
 * id for the board to carry out (R re-entering the last gate), "done" when
 * this step is used up, or null to let the board take the input.
 */
export function stepTown(w: World, input: Controls, dt: number, clicked: boolean): string | "done" | null {
  const t = w.town;
  if (!t) return null;
  if (townIntroDue(w)) {
    playTownIntro(w);
    return "done";
  }
  if (t.boardOpen) {
    // Esc puts away the heat picker first, if it is open over the cards.
    if (w.heatOpen && input.consume("Escape")) {
      w.heatOpen = false;
      sfx(w, "click");
      return "done";
    }
    // Over the plaza, Esc and Tab put the board away; the pause menu waits behind.
    if (input.consume("Escape", "Tab")) {
      closeBoard(w);
      sfx(w, "click");
      return "done";
    }
    // Walking away from the door (or portal) the board was opened at puts it away too.
    const anchor = boardAnchor(w);
    const axis = input.axis();
    if (anchor && !w.dialogue && w.menu === "none" && (axis.x !== 0 || axis.y !== 0)) {
      moveHunter(w, input, dt);
      findNear(w);
      checkPortals(w);
      if (Math.hypot(w.player.x - anchor.x, w.player.y - anchor.y) > anchor.reach) {
        closeBoard(w);
        return "done";
      }
      // Walked into another building's reach: E there opens it in place of this one.
    }
    return null;
  }
  if (input.consume("Tab")) {
    openBoard(w, w.tab);
    return "done";
  }
  if (input.consume("Escape")) {
    w.menu = "pause";
    sfx(w, "click");
    return "done";
  }
  if (input.consume("KeyR")) {
    if (w.profile.lastGate) return w.profile.lastGate;
    openBoard(w, "gates");
    return "done";
  }
  if (clicked) walkTo(w, input.aimX, input.aimY);
  moveHunter(w, input, dt);
  findNear(w);
  checkPortals(w);
  if (t.boardOpen) return "done";
  if (input.consume("KeyE")) {
    if (t.talk) talkTo(w, t.talk);
    else if (t.near && BUILDINGS.some((b) => b.id === t.near)) openBuilding(w, t.near as BuildingId);
    else if (t.near) enterPortal(w, t.near as PortalId);
  }
  // Nothing else in town listens: skills, potions and the rest wait for a gate.
  return "done";
}

/** Gate actions R may repeat: every gate the board offers except one-off ones (the rite, the sealed gate). */
export function repeatable(action: string): boolean {
  const [kind, arg] = action.split(":");
  if (kind !== "gate" || !arg) return false;
  return (RANK_IDS as string[]).includes(arg) || ["key", "tower", "clock", "rush", "margin", "rift"].includes(arg);
}

/** A gate was entered from the board: remember it for R. */
export function rememberGate(w: World, action: string): void {
  if (!repeatable(action) || w.profile.lastGate === action) return;
  w.profile.lastGate = action;
  w.dirty = true;
}

/** The Story tab is on screen: every scene reached so far has been seen there. */
export function markStoryRead(w: World): void {
  const n = seenScenes(w.profile).length;
  if (w.profile.storyRead === n) return;
  w.profile.storyRead = n;
  w.dirty = true;
}

/** Buildings with something new, and how each knows. One glowing badge each. */
const BADGES: [BuildingId, (w: World) => boolean][] = [
  ["shrine", (w) => w.player.prog.points > 0],
  ["association", (w) => w.profile.bounties.some((b) => b.have >= b.goal && !b.claimed)],
  [
    "smithy",
    (w) =>
      w.profile.shop.stock.some((id) => {
        const def = itemDef(id);
        return def !== undefined && !owns(w.profile, def.id) && w.profile.gold >= itemPrice(w, id);
      }),
  ],
  ["archive", (w) => seenScenes(w.profile).length > w.profile.storyRead],
];

/** Buildings to draw a badge over. */
export function townBadges(w: World): BuildingId[] {
  return BADGES.filter(([, test]) => test(w)).map(([id]) => id);
}

/** A building by id, for the view and the HUD. */
export function building(id: BuildingId): Building | undefined {
  return BUILDINGS.find((b) => b.id === id);
}
