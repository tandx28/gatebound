import { clamp } from "../../engine/vec";
import { ROOM, WEEKLY_BOSSES } from "../config";
import { floatText, sfx, type Enemy, type World } from "../state";
import { approach, bolt, newStage, pickMove, ring, zone } from "./kit";
import { clearMine, face, lane, pool, pullToward, reachOut, takeTurn } from "./shape";

/**
 * The Tidewarden, keeper of a drowned gate. A heavy figure with a trident
 * and a shell shield who fights by moving the water:
 *
 * - Trident: two quick thrusts, then a held third that reaches farther and
 *   lands late, to catch a hunter who rolls on the first two's rhythm.
 * - Tide wall (its signature): columns of water cross the room one after
 *   another, every column broken by the same gap. Stand in the gap, or dash
 *   through the front into water that has already fallen. From stage 2 a
 *   second wave comes back the other way with its gap elsewhere.
 * - Undertow: two rings of slow bolts.
 * - Breaker charge: it runs a lane drawn on the floor; from stage 2 a ring
 *   breaks where it stops.
 * - Whirlpool (from stage 2): drags the hunter toward a point while bubbles
 *   burst round it; at the end the heart of it drains. Walk out against it.
 * - Flood (last stage): the top or the bottom half of the room floods, and
 *   stays shallow and slowing; the next flood takes the other half.
 *
 * Its move in progress is kept in `e.extraCd` (a TIDE code; the weekly
 * masters have no use for the generic boss extras), the time spent in it in
 * `e.ay`, the whirlpool's heart in (tx, ty), and the last half flooded in `e.sx`.
 */

const T = WEEKLY_BOSSES.tidewarden;

/** The moves, as codes kept in e.extraCd while one is under way (0 between moves). */
export const TIDE = { none: 0, thrust: 1, wave: 2, volley: 3, charge: 4, whirl: 5, flood: 6 } as const;
export type TideMove = Exclude<keyof typeof TIDE, "none">;
type Move = TideMove;

const MOVES: Move[][] = [
  ["thrust", "wave", "volley", "charge"],
  ["thrust", "wave", "volley", "charge", "whirl"],
  ["thrust", "wave", "charge", "whirl", "flood", "volley"],
];

/** Moves that fill the floor: with other masters up, they wait their turn. */
const BIG: Move[] = ["wave", "whirl", "flood"];

const LINES: [string, string] = ["The water rises round its feet.", "The gate's whole sea answers it."];

/** How long each move lasts, by stage, once begun. */
function lengthOf(move: Move, stage: number): number {
  const waveTime = T.wave.warn + (Math.ceil(ROOM.w / T.wave.width) - 1) * T.wave.step;
  switch (move) {
    case "thrust":
      return T.thrust.gap + T.thrust.warn2 + T.thrust.holdWarn + 0.35;
    case "wave":
      return stage >= 1 ? waveTime * 2 + T.wave.second : waveTime;
    case "volley":
      return T.volley.gap + 0.5;
    case "charge":
      return T.charge.windup + T.charge.run + T.charge.recover;
    case "whirl":
      return T.whirl.time + T.whirl.recover;
    case "flood":
      return T.flood.warn + 0.6;
  }
}

/** A column-by-column wall of water across the room along `axis`, starting from the low or the high side, broken at `gapAt`. */
function tideWall(w: World, e: Enemy, axis: "x" | "y", fromLow: boolean, gapAt: number, warn: number): void {
  const span = axis === "x" ? ROOM.w : ROOM.h;
  const across = axis === "x" ? ROOM.h : ROOM.w;
  const cols = Math.ceil(span / T.wave.width);
  const g0 = gapAt - T.wave.gap / 2;
  const g1 = gapAt + T.wave.gap / 2;
  for (let i = 0; i < cols; i++) {
    const c = (i + 0.5) * T.wave.width;
    const at = fromLow ? c : span - c;
    const t = warn + i * T.wave.step;
    for (const [a, b] of [[0, g0], [g1, across]]) {
      if (b - a < 10) continue;
      const mid = (a + b) / 2;
      if (axis === "x") lane(w, e, at, mid, Math.PI / 2, b - a, T.wave.width, t, e.dmg * T.wave.dmg, "water");
      else lane(w, e, mid, at, 0, b - a, T.wave.width, t, e.dmg * T.wave.dmg, "water");
    }
  }
}

/** Where a wave's gap goes: within reach of the hunter, kept off the walls. */
function gapNear(w: World, axis: "x" | "y", avoid?: number): number {
  const p = w.player;
  const across = axis === "x" ? ROOM.h : ROOM.w;
  const mine = axis === "x" ? p.y : p.x;
  const lo = T.wave.gap;
  const hi = across - T.wave.gap;
  for (let tries = 0; tries < 12; tries++) {
    const g = clamp(mine + (w.rng() * 2 - 1) * T.wave.near, lo, hi);
    if (avoid === undefined || Math.abs(g - avoid) >= T.wave.apart) return g;
  }
  // No spot near the hunter far enough from the first gap: the far side of it.
  return avoid !== undefined && avoid < across / 2 ? hi : lo;
}

/** The moments of each move: `crossed(t)` is true on the step `t` seconds into the move passes. */
function act(w: World, e: Enemy, move: Move, crossed: (t: number) => boolean, dx: number, dy: number, dist: number, dt: number): void {
  const p = w.player;
  const stage = e.stage;
  const aim = () => Math.atan2(p.y - e.y, p.x - e.x);
  if (move === "thrust") {
    const th = T.thrust;
    if (e.ay < th.gap + th.warn2 + th.holdWarn) face(e, dx, dy, dist);
    if (crossed(0)) {
      reachOut(w, e, aim(), th.len, th.width, th.warn, e.dmg * th.dmg, "water");
      e.state = "windup";
    }
    if (crossed(th.gap)) {
      reachOut(w, e, aim(), th.len, th.width, th.warn2, e.dmg * th.dmg, "water");
      sfx(w, "swing");
    }
    if (crossed(th.gap + th.warn2)) {
      // The held thrust: drawn back, reaching farther, landing late.
      const a = aim();
      reachOut(w, e, a, th.holdLen, th.holdWidth, th.holdWarn, e.dmg * th.holdDmg, "water");
      if (stage >= 2) {
        const tip = e.radius * 0.6 + th.holdLen;
        ring(w, e.x + Math.cos(a) * tip, e.y + Math.sin(a) * tip, e.dmg * th.ringDmg, 300, 520, 30, th.holdWarn);
      }
      sfx(w, "swing");
    }
    if (crossed(th.gap + th.warn2 + th.holdWarn)) {
      e.state = "attack";
      sfx(w, "blast");
    }
  } else if (move === "wave") {
    if (crossed(0)) {
      e.state = "chant";
      // Mostly across the long way; from stage 2 sometimes down the short way.
      const axis: "x" | "y" = stage >= 1 && w.rng() < 0.35 ? "y" : "x";
      // The wave comes from the Tidewarden's side of the room.
      const low = axis === "x" ? e.x < ROOM.w / 2 : e.y < ROOM.h / 2;
      const gap = gapNear(w, axis);
      // Kept for the return wave: its axis, the side it came from and its gap.
      e.tx = axis === "x" ? 0 : 1;
      e.sy = low ? 1 : 0;
      e.ty = gap;
      tideWall(w, e, axis, low, gap, T.wave.warn);
      floatText(w, e.x, e.y - 50, "TIDE WALL", "#6fd0ff", true);
      sfx(w, "alarm");
    }
    const waveTime = T.wave.warn + (Math.ceil(ROOM.w / T.wave.width) - 1) * T.wave.step;
    if (stage >= 1 && crossed(waveTime + T.wave.second)) {
      const back: "x" | "y" = e.tx === 0 ? "x" : "y";
      tideWall(w, e, back, e.sy !== 1, gapNear(w, back, e.ty), T.wave.warn);
      sfx(w, "alarm");
    }
  } else if (move === "volley") {
    const v = T.volley;
    const n = v.n + v.perStage * stage;
    if (crossed(0)) {
      e.state = "chant";
      e.tx = w.rng() * Math.PI * 2;
      for (let i = 0; i < n; i++) bolt(w, e.x, e.y, e.tx + (i / n) * Math.PI * 2, v.speed, e.dmg * v.dmg, { look: "ice" });
      w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 50, t: 0.8, total: 0.8, color: "#6fd0ff" });
      sfx(w, "frost");
    }
    if (crossed(v.gap)) {
      for (let i = 0; i < n; i++) bolt(w, e.x, e.y, e.tx + ((i + 0.5) / n) * Math.PI * 2, v.speed, e.dmg * v.dmg, { look: "ice" });
      w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 50, t: 0.8, total: 0.8, color: "#6fd0ff" });
    }
  } else if (move === "charge") {
    const c = T.charge;
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "windup";
      // The lane runs from it through the hunter, stopping short of the wall.
      const a = e.facing;
      let len = c.len;
      const room = Math.min(
        Math.cos(a) > 0 ? (ROOM.w - 40 - e.x) / Math.cos(a) : Math.cos(a) < 0 ? (40 - e.x) / Math.cos(a) : Infinity,
        Math.sin(a) > 0 ? (ROOM.h - 40 - e.y) / Math.sin(a) : Math.sin(a) < 0 ? (40 - e.y) / Math.sin(a) : Infinity,
      );
      len = Math.max(160, Math.min(len, room));
      e.tx = e.x + Math.cos(a) * len;
      e.ty = e.y + Math.sin(a) * len;
      e.sx = e.x;
      e.sy = e.y;
      // It lands as the Tidewarden is halfway down the lane.
      reachOut(w, e, a, len, c.width, c.windup + c.run * 0.5, e.dmg * c.dmg, "water");
    }
    if (crossed(c.windup)) {
      e.state = "charge";
      sfx(w, "dash");
    }
    if (e.state === "charge") {
      const k = Math.min(1, (e.ay - c.windup) / c.run);
      e.x = e.sx + (e.tx - e.sx) * k;
      e.y = e.sy + (e.ty - e.sy) * k;
    }
    if (crossed(c.windup + c.run)) {
      e.state = "recover";
      if (stage >= 1) ring(w, e.x, e.y, e.dmg * c.ringDmg, 320, 560, e.radius + 10, 0.6);
      w.shake = Math.max(w.shake, 6);
    }
  } else if (move === "whirl") {
    const h = T.whirl;
    if (crossed(0)) {
      e.state = "chant";
      e.tx = clamp(p.x, 140, ROOM.w - 140);
      e.ty = clamp(p.y, 140, ROOM.h - 140);
      zone(w, e, e.tx, e.ty, h.core, h.time, e.dmg * h.coreDmg);
      const n = h.bubbles + 2 * (stage - 1);
      for (let i = 0; i < n; i++) {
        const a = w.rng() * Math.PI * 2;
        const r = h.core + 40 + w.rng() * (h.radius - h.core - 60);
        zone(w, e, e.tx + Math.cos(a) * r, e.ty + Math.sin(a) * r, h.bubbleR, h.bubbleFirst + i * h.bubbleGap, e.dmg * h.bubbleDmg);
      }
      floatText(w, e.tx, e.ty - 40, "WHIRLPOOL", "#6fd0ff", true);
      sfx(w, "summon");
    }
    if (e.ay < h.time) pullToward(w, e.tx, e.ty, h.radius, h.pull, dt);
    if (crossed(h.time)) e.state = "recover";
  } else if (move === "flood") {
    const f = T.flood;
    if (crossed(0)) {
      e.state = "chant";
      // The first flood takes the hunter's half; each after it the other half.
      const top = e.sx === 0 ? p.y < ROOM.h / 2 : e.sx < 0;
      e.sx = top ? 1 : -1;
      const bands = Math.ceil(f.depth / f.band);
      for (let i = 0; i < bands; i++) {
        const y = (i + 0.5) * f.band;
        lane(w, e, ROOM.w / 2, top ? y : ROOM.h - y, 0, ROOM.w, f.band, f.warn, e.dmg * f.dmg, "water");
      }
      floatText(w, e.x, e.y - 50, "FLOOD", "#6fd0ff", true);
      sfx(w, "alarm");
    }
    if (crossed(f.warn)) {
      // The flooded half stays shallow: it slows whoever wades it.
      const top = e.sx > 0;
      for (let x = f.poolR * 0.8; x < ROOM.w; x += f.poolR * 1.6) {
        for (let y = f.poolR * 0.7; y < f.depth; y += f.poolR * 1.4) pool(w, x, top ? y : ROOM.h - y, f.poolR, f.shallows, "slow", "shallows");
      }
      w.shake = Math.max(w.shake, 8);
      sfx(w, "blast");
    }
  }
}

/** One step of the Tidewarden. */
export function stepTidewarden(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  if (newStage(w, e, LINES)) {
    // A new stage wipes what it had warned of: the push is harmless, and so is the floor behind it.
    clearMine(w, e);
    e.extraCd = TIDE.none;
    e.phase = e.stage;
    return;
  }
  const code = e.extraCd;
  if (code !== TIDE.none) {
    const move = (Object.keys(TIDE) as (keyof typeof TIDE)[]).find((k) => TIDE[k] === code) as Move;
    const before = e.ay;
    e.ay += dt;
    const crossed = (t: number) => before < t && e.ay >= t;
    act(w, e, move, crossed, dx, dy, dist, dt);
    e.t -= dt;
    if (e.t <= 0) {
      e.extraCd = TIDE.none;
      e.state = "idle";
      e.cd = T.every[e.stage];
    }
    return;
  }
  if (e.state === "recover") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    return;
  }
  face(e, dx, dy, dist);
  approach(e, dx, dy, dist, dist > T.near ? 1 : 0, dt);
  if (e.cd > 0) return;
  const options = MOVES[e.stage].filter((m) => {
    if (BIG.includes(m) && w.bossLull > 0) return false;
    if (m === "thrust") return dist < T.thrustFrom;
    if (m === "charge") return dist > T.chargeFrom;
    return true;
  });
  if (options.length === 0) {
    e.cd = 0.4;
    return;
  }
  beginTide(w, e, pickMove(w, e, options));
}

/** Start a move (exported for the tests). */
export function beginTide(w: World, e: Enemy, move: Move): void {
  e.extraCd = TIDE[move];
  e.ay = -1e-6;
  e.t = lengthOf(move, e.stage);
  if (BIG.includes(move)) takeTurn(w, e);
}
