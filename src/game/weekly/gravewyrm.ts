import { clamp, norm } from "../../engine/vec";
import { KINDS, ROOM, WEEKLY_BOSSES } from "../config";
import { burst, floatText, sfx, type Enemy, type World } from "../state";
import { approach, newStage, pickMove, ring, zone } from "./kit";
import { clearMine, face, lane, reachOut, statusZone, takeTurn } from "./shape";

/**
 * The Gravewyrm: a great burrowing worm that lives under the floor of an
 * old ossuary gate and treats the floor as its own.
 *
 * - Burrow (its signature): it dives, and a tremor follows the hunter under
 *   the floor. When it stops, the ground over it is warned, then it bursts
 *   out, and lies open for a moment. Keep moving, then step off the warning.
 *   From stage 2 a ring breaks from the hole; in the last stage a second
 *   tremor hunts too and bursts first.
 * - Bite: a lunge down a lane drawn on the floor.
 * - Tail sweep: blasts along an arc in front of it, one after another.
 * - Venom: globs land round the hunter and leave poison pools.
 * - Collapse (from stage 2): the floor is cut into tiles that fall in a
 *   pattern, a checkerboard in two waves or rings from the wyrm outward.
 *
 * Its move in progress is kept in `e.extraCd` (a WYRM code), the time spent
 * in it in `e.ay`. While burrowed it cannot be struck (`e.inv`) and its
 * body is shrunk to nothing so nothing bumps into it; the second tremor
 * stands at (sx, sy) while `e.ax` is 1.
 */

const G = WEEKLY_BOSSES.gravewyrm;

/** The moves, as codes kept in e.extraCd while one is under way (0 between moves). */
export const WYRM = { none: 0, burrow: 1, bite: 2, sweep: 3, spit: 4, collapse: 5 } as const;
export type WyrmMove = Exclude<keyof typeof WYRM, "none">;
type Move = WyrmMove;

const MOVES: Move[][] = [
  ["bite", "sweep", "spit", "burrow"],
  ["bite", "sweep", "spit", "burrow", "collapse"],
  ["burrow", "bite", "collapse", "sweep", "spit"],
];

/** Moves that fill the floor: with other masters up, they wait their turn. */
const BIG: Move[] = ["burrow", "collapse"];

const LINES: [string, string] = ["The floor shudders. It knows every stone of it.", "It is nearly spent, and the ground is giving way."];

/** Seconds from the start of a burrow until the wyrm bursts out. */
const BURST = G.burrow.dig + G.burrow.chase + G.burrow.warn;

function lengthOf(move: Move, stage: number): number {
  switch (move) {
    case "burrow":
      return BURST + G.burrow.rise;
    case "bite":
      return G.bite.windup + G.bite.run + G.bite.recover;
    case "sweep":
      return G.sweep.warn + G.sweep.step * G.sweep.n + 0.4;
    case "spit":
      return G.spit.warn + G.spit.gap * (G.spit.n + G.spit.perStage * stage) + 0.2;
    case "collapse":
      return G.collapse.warn + G.collapse.next * 2 + 0.3;
  }
}

/** Under the floor: out of reach, and taking up no room. */
function dive(e: Enemy): void {
  e.state = "vanish";
  e.inv = G.burrow.chase + G.burrow.warn + 0.2;
  e.radius = 1;
}

/** Back above the floor. */
function surface(e: Enemy): void {
  e.inv = 0;
  e.radius = KINDS.gravewyrm.radius;
  e.ax = 0;
}

/** Move a point toward the hunter at `speed`. */
function creep(w: World, x: number, y: number, speed: number, dt: number): { x: number; y: number } {
  const p = w.player;
  const d = Math.hypot(p.x - x, p.y - y);
  if (d < 4) return { x, y };
  const k = norm(p.x - x, p.y - y);
  const step = Math.min(d, speed * dt);
  return { x: clamp(x + k.x * step, 40, ROOM.w - 40), y: clamp(y + k.y * step, 40, ROOM.h - 40) };
}

/**
 * The floor falls tile by tile: a checkerboard in two waves, or rings outward
 * from the wyrm. The plan is drawn once (kept in tx, ty, sx, sy); each wave's
 * tiles are marked only when the one before lands, so the safe squares read.
 */
function planCollapse(w: World, e: Enemy): void {
  const c = G.collapse;
  e.tx = e.stage >= 2 && w.rng() < 0.5 ? 1 : 0;
  e.ty = w.rng() < 0.5 ? 0 : 1;
  e.sx = Math.floor(e.x / (ROOM.w / c.cols));
  e.sy = Math.floor(e.y / (ROOM.h / c.rows));
  floatText(w, e.x, e.y - 50, "COLLAPSE", "#d0b090", true);
  sfx(w, "alarm");
}

/** Which wave a tile falls in: 0, 1 or 2. */
function waveOf(e: Enemy, i: number, j: number): number {
  if (e.tx === 1) return Math.min(2, Math.floor(Math.max(Math.abs(i - e.sx), Math.abs(j - e.sy)) / 1.5));
  return (i + j + e.ty) % 2;
}

/** Mark the tiles of one wave, landing after `warn`. */
function collapseWave(w: World, e: Enemy, wave: number, warn: number): void {
  const c = G.collapse;
  const tw = ROOM.w / c.cols;
  const th = ROOM.h / c.rows;
  for (let i = 0; i < c.cols; i++) {
    for (let j = 0; j < c.rows; j++) {
      if (waveOf(e, i, j) === wave) lane(w, e, (i + 0.5) * tw, (j + 0.5) * th, 0, tw - 6, th - 6, warn, e.dmg * c.dmg, "stone");
    }
  }
}

function act(w: World, e: Enemy, move: Move, crossed: (t: number) => boolean, dx: number, dy: number, dist: number, dt: number): void {
  const p = w.player;
  const stage = e.stage;
  if (move === "burrow") {
    const b = G.burrow;
    if (crossed(0)) {
      e.state = "windup";
      burst(w, e.x, e.y, "#8a7458", 16, 220);
      sfx(w, "quake");
    }
    if (crossed(b.dig)) {
      dive(e);
      floatText(w, e.x, e.y - 40, "IT BURROWS", "#d0b090", true);
      if (stage >= 2) {
        // The second tremor sets off from the far side of the hunter.
        e.ax = 1;
        const k = norm(p.x - e.x, p.y - e.y);
        e.sx = clamp(p.x + (k.x || 1) * b.decoyFrom, 60, ROOM.w - 60);
        e.sy = clamp(p.y + k.y * b.decoyFrom, 60, ROOM.h - 60);
      }
    }
    const chasing = e.ay > b.dig && e.ay < b.dig + b.chase;
    if (chasing) {
      const at = creep(w, e.x, e.y, b.speed, dt);
      e.x = at.x;
      e.y = at.y;
    }
    // The second tremor stops half a second sooner and bursts first.
    const decoyStop = b.dig + b.chase - 0.5;
    if (e.ax === 1 && e.ay > b.dig && e.ay < decoyStop) {
      const at = creep(w, e.sx, e.sy, b.speed * 0.95, dt);
      e.sx = at.x;
      e.sy = at.y;
    }
    if (e.ax === 1 && crossed(decoyStop)) zone(w, e, e.sx, e.sy, b.radius, b.warn, e.dmg * b.dmg);
    if (e.ax === 1 && crossed(decoyStop + b.warn)) {
      e.ax = 0;
      if (stage >= 1) ring(w, e.sx, e.sy, e.dmg * b.ringDmg, 300, 460, 40, 0.6);
      w.fx.push({ kind: "crest", x: e.sx - 60, y: e.sy, x2: e.sx + 60, y2: e.sy, radius: 50, t: 0.5, total: 0.5, color: "#8a7458" });
    }
    if (crossed(b.dig + b.chase)) {
      zone(w, e, e.x, e.y, b.radius, b.warn, e.dmg * b.dmg);
      sfx(w, "stone");
    }
    if (crossed(BURST)) {
      surface(e);
      e.state = "attack";
      if (stage >= 1) ring(w, e.x, e.y, e.dmg * b.ringDmg, 300, 520, e.radius + 10, 0.6);
      w.fx.push({ kind: "crest", x: e.x - 70, y: e.y, x2: e.x + 70, y2: e.y, radius: 60, t: 0.5, total: 0.5, color: "#8a7458" });
      burst(w, e.x, e.y, "#8a7458", 24, 320);
      w.shake = Math.max(w.shake, 10);
      sfx(w, "blast");
    }
    if (crossed(BURST + 0.3)) e.state = "recover";
  } else if (move === "bite") {
    const c = G.bite;
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "windup";
      e.sx = e.x;
      e.sy = e.y;
      e.tx = e.x + Math.cos(e.facing) * c.len * 0.8;
      e.ty = e.y + Math.sin(e.facing) * c.len * 0.8;
      reachOut(w, e, e.facing, c.len, c.width, c.windup + c.run * 0.5, e.dmg * c.dmg, "stone");
    }
    if (crossed(c.windup)) {
      e.state = "lunge";
      sfx(w, "swing");
    }
    if (e.state === "lunge") {
      const k = Math.min(1, (e.ay - c.windup) / c.run);
      e.x = e.sx + (e.tx - e.sx) * k;
      e.y = e.sy + (e.ty - e.sy) * k;
    }
    if (crossed(c.windup + c.run)) e.state = "recover";
  } else if (move === "sweep") {
    const s = G.sweep;
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "windup";
      // It sweeps from one side to the other: the side it starts on is the dice's.
      const dir = w.rng() < 0.5 ? 1 : -1;
      for (let i = 0; i < s.n; i++) {
        const a = e.facing + dir * (-s.arc / 2 + (i / (s.n - 1)) * s.arc);
        zone(w, e, e.x + Math.cos(a) * s.reach, e.y + Math.sin(a) * s.reach, s.r, s.warn + i * s.step, e.dmg * s.dmg);
      }
    }
    if (crossed(s.warn)) {
      e.state = "sweep";
      sfx(w, "whirl");
    }
  } else if (move === "spit") {
    const s = G.spit;
    const n = s.n + s.perStage * stage;
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "spit";
      for (let i = 0; i < n; i++) {
        // The first glob at the hunter, the rest where they may step.
        const a = w.rng() * Math.PI * 2;
        const r = i === 0 ? 0 : s.spread * (0.45 + 0.55 * w.rng());
        statusZone(w, e, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, s.r, s.warn + i * s.gap, e.dmg * s.dmg, "poison", s.pool);
      }
      sfx(w, "shot");
    }
  } else if (move === "collapse") {
    const c = G.collapse;
    if (crossed(0)) {
      e.state = "chant";
      planCollapse(w, e);
      collapseWave(w, e, 0, c.warn);
    }
    for (let k = 0; k < 3; k++) {
      if (!crossed(c.warn + k * c.next)) continue;
      w.shake = Math.max(w.shake, 7);
      sfx(w, "quake");
      if (k < 2) collapseWave(w, e, k + 1, c.next);
    }
  }
}

/** One step of the Gravewyrm. */
export function stepGravewyrm(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  if (newStage(w, e, LINES)) {
    clearMine(w, e);
    surface(e);
    e.extraCd = WYRM.none;
    e.phase = e.stage;
    return;
  }
  const code = e.extraCd;
  if (code !== WYRM.none) {
    const move = (Object.keys(WYRM) as (keyof typeof WYRM)[]).find((k) => WYRM[k] === code) as Move;
    const before = e.ay;
    e.ay += dt;
    const crossed = (t: number) => before < t && e.ay >= t;
    act(w, e, move, crossed, dx, dy, dist, dt);
    e.t -= dt;
    if (e.t <= 0) {
      surface(e);
      e.extraCd = WYRM.none;
      e.state = "idle";
      e.cd = G.every[e.stage];
    }
    return;
  }
  if (e.state === "recover") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    return;
  }
  face(e, dx, dy, dist);
  approach(e, dx, dy, dist, dist > G.near ? 1 : 0, dt);
  if (e.cd > 0) return;
  const options = MOVES[e.stage].filter((m) => {
    if (BIG.includes(m) && w.bossLull > 0) return false;
    if (m === "bite") return dist < G.biteFrom;
    if (m === "sweep") return dist < G.sweepFrom;
    return true;
  });
  if (options.length === 0) {
    e.cd = 0.4;
    return;
  }
  beginWyrm(w, e, pickMove(w, e, options));
}

/** Start a move (exported for the tests). */
export function beginWyrm(w: World, e: Enemy, move: Move): void {
  e.extraCd = WYRM[move];
  e.ay = -1e-6;
  e.t = lengthOf(move, e.stage);
  if (BIG.includes(move)) takeTurn(w, e);
}
