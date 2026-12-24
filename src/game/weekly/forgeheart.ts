import { WEEKLY_BOSSES } from "../config";
import { floatText, sfx, type Enemy, type World } from "../state";
import { approach, newStage, pickMove, ring, zone } from "./kit";
import { clearMine, face, pool, pullToward, reachOut, takeTurn } from "./shape";

/**
 * Forgeheart, the Ember Colossus: a walking furnace, slow as a siege, that
 * breaks the floor and sets it burning.
 *
 * - Fault slam (its signature): both fists come down, and cracks run out
 *   from it in lines, erupting blast after blast away from it. From stage 2
 *   some of the blasts leave molten ground behind.
 * - Ember stomp: rings break from its feet, one after another: dash through.
 * - Backhand: a heavy blow in front of it.
 * - Furnace breath (from stage 2): it draws breath, pulling the hunter in,
 *   then breathes fire in a cone fixed where it faced as it began. Step out
 *   of the cone sideways while the pull drags you in.
 * - Open core (last stage): its chest opens and meteors fall round the
 *   hunter; for as long as it is open it takes far more damage, a reward
 *   for staying close and striking.
 *
 * Its move in progress is kept in `e.extraCd` (a FORGE code), the time spent
 * in it in `e.ay`, the angle a slam or a breath was aimed at in `e.tx`, and
 * the time before its core may open again in `e.cd2`.
 */

const F = WEEKLY_BOSSES.forgeheart;

/** The moves, as codes kept in e.extraCd while one is under way (0 between moves). */
export const FORGE = { none: 0, slam: 1, stomp: 2, swing: 3, inhale: 4, core: 5 } as const;
export type ForgeMove = Exclude<keyof typeof FORGE, "none">;
type Move = ForgeMove;

const MOVES: Move[][] = [
  ["slam", "stomp", "swing"],
  ["slam", "stomp", "swing", "inhale"],
  ["slam", "inhale", "core", "stomp", "swing"],
];

/** Moves that fill the floor: with other masters up, they wait their turn. */
const BIG: Move[] = ["inhale", "core"];

const LINES: [string, string] = ["The furnace in its chest roars higher.", "Its heart cracks open, white-hot."];

function lengthOf(move: Move, stage: number): number {
  const s = F.slam;
  switch (move) {
    case "slam":
      return s.windup + s.first + s.step * (s.n - 1) + s.recover;
    case "stomp":
      return F.stomp.windup + F.stomp.gap * F.stomp.rings[stage] + F.stomp.recover;
    case "swing":
      return F.swing.windup + F.swing.recover;
    case "inhale":
      return F.inhale.time + F.inhale.recover;
    case "core":
      return F.core.time + F.core.warn;
  }
}

/** Where blast `j` of crack line `i` lands, for a slam aimed at `aim`. */
function crackAt(e: Enemy, aim: number, i: number, j: number): { x: number; y: number } {
  const s = F.slam;
  const lines = s.lines[e.stage];
  const a = aim + (i - (lines - 1) / 2) * s.spread;
  const r = e.radius + 40 + j * s.gap;
  return { x: e.x + Math.cos(a) * r, y: e.y + Math.sin(a) * r };
}

function act(w: World, e: Enemy, move: Move, crossed: (t: number) => boolean, dx: number, dy: number, dist: number, dt: number): void {
  const p = w.player;
  const stage = e.stage;
  if (move === "slam") {
    const s = F.slam;
    const lines = s.lines[stage];
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "windup";
      e.tx = e.facing;
      zone(w, e, e.x, e.y, s.r, s.windup, e.dmg * s.dmg);
    }
    if (crossed(s.windup)) {
      e.state = "attack";
      for (let i = 0; i < lines; i++) {
        for (let j = 0; j < s.n; j++) {
          const at = crackAt(e, e.tx, i, j);
          zone(w, e, at.x, at.y, s.blastR, s.first + j * s.step, e.dmg * s.crackDmg);
        }
      }
      w.shake = Math.max(w.shake, 9);
      sfx(w, "quake");
    }
    for (let j = 0; j < s.n; j++) {
      if (!crossed(s.windup + s.first + j * s.step)) continue;
      for (let i = 0; i < lines; i++) {
        const at = crackAt(e, e.tx, i, j);
        w.fx.push({ kind: "flare", x: at.x, y: at.y, radius: s.blastR, t: 0.5, total: 0.5, color: "#ff7a2a" });
        // From stage 2 the cracks leave molten ground here and there.
        if (stage >= 1 && j % s.poolEvery === s.poolEvery - 1) pool(w, at.x, at.y, s.blastR + 6, s.pool, "burn");
      }
    }
  } else if (move === "stomp") {
    const st = F.stomp;
    const n = st.rings[stage];
    if (crossed(0)) {
      e.state = "windup";
      for (let i = 0; i < n; i++) ring(w, e.x, e.y, e.dmg * st.dmg, 300, 640, e.radius + 10, st.windup + i * st.gap);
    }
    if (crossed(st.windup)) {
      e.state = "attack";
      w.shake = Math.max(w.shake, 6);
      sfx(w, "quake");
    }
  } else if (move === "swing") {
    const sw = F.swing;
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "windup";
      zone(w, e, e.x + Math.cos(e.facing) * sw.ahead, e.y + Math.sin(e.facing) * sw.ahead, sw.r, sw.windup, e.dmg * sw.dmg);
    }
    if (crossed(sw.windup)) {
      e.state = "attack";
      sfx(w, "swing");
    }
  } else if (move === "inhale") {
    const h = F.inhale;
    if (crossed(0)) {
      face(e, dx, dy, dist);
      e.state = "chant";
      e.tx = e.facing;
      for (let i = 0; i < h.bands; i++) reachOut(w, e, e.tx + (i - (h.bands - 1) / 2) * h.spread, h.len, h.width, h.time, e.dmg * h.dmg, "ember");
      floatText(w, e.x, e.y - 60, "FURNACE BREATH", "#ff9a4a", true);
      sfx(w, "summon");
    }
    if (e.ay < h.time) pullToward(w, e.x, e.y, h.radius, h.pull, dt);
    if (crossed(h.time)) {
      e.state = "attack";
      w.shake = Math.max(w.shake, 8);
      sfx(w, "meteor");
    }
  } else if (move === "core") {
    const c = F.core;
    if (crossed(0)) {
      e.state = "chant";
      e.cd2 = c.again;
      // Open: every blow lands as hard as on a marked foe.
      e.markT = c.time + c.warn;
      floatText(w, e.x, e.y - 60, "CORE OPEN", "#ffd84a", true);
      sfx(w, "alarm");
    }
    for (let t = 0; t < c.time; t += c.every) {
      if (!crossed(t)) continue;
      // Every third meteor is aimed at the hunter; the rest fall round them.
      const aimed = Math.round(t / c.every) % 3 === 0;
      const a = w.rng() * Math.PI * 2;
      const r = aimed ? 0 : c.around * (0.3 + 0.7 * w.rng());
      zone(w, e, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, c.r, c.warn, e.dmg * c.dmg);
    }
  }
}

/** One step of Forgeheart. */
export function stepForgeheart(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  if (newStage(w, e, LINES)) {
    clearMine(w, e);
    e.extraCd = FORGE.none;
    e.phase = e.stage;
    return;
  }
  const code = e.extraCd;
  if (code !== FORGE.none) {
    const move = (Object.keys(FORGE) as (keyof typeof FORGE)[]).find((k) => FORGE[k] === code) as Move;
    const before = e.ay;
    e.ay += dt;
    const crossed = (t: number) => before < t && e.ay >= t;
    act(w, e, move, crossed, dx, dy, dist, dt);
    e.t -= dt;
    if (e.t <= 0) {
      e.extraCd = FORGE.none;
      e.state = "idle";
      e.cd = F.every[e.stage];
    }
    return;
  }
  if (e.state === "recover") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    return;
  }
  face(e, dx, dy, dist);
  approach(e, dx, dy, dist, dist > F.near ? 1 : 0, dt);
  if (e.cd > 0) return;
  const options = MOVES[e.stage].filter((m) => {
    if (BIG.includes(m) && w.bossLull > 0) return false;
    if (m === "swing") return dist < F.swingFrom;
    if (m === "core") return e.cd2 <= 0;
    return true;
  });
  if (options.length === 0) {
    e.cd = 0.4;
    return;
  }
  beginForge(w, e, pickMove(w, e, options));
}

/** Start a move (exported for the tests). */
export function beginForge(w: World, e: Enemy, move: Move): void {
  e.extraCd = FORGE[move];
  e.ay = -1e-6;
  e.t = lengthOf(move, e.stage);
  if (BIG.includes(move)) takeTurn(w, e);
}
