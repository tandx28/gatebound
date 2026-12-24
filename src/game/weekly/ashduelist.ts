import { norm } from "../../engine/vec";
import { WEEKLY_BOSSES } from "../config";
import { circlesOverlap } from "../combat";
import { burst, floatText, hurtPlayer, sfx, type Enemy, type World } from "../state";
import { inside, swingCone, windCone, windLunge } from "./duel";
import { approach, bar, newStage, pickMove, zone } from "./kit";

/**
 * Vesk, the Ashen Duelist: a swordsman who wins by timing, not reach.
 *
 * - Held Cut: the sword drawn back and held for a different time on every
 *   swing. The cone on the floor fills until the moment it falls, so the
 *   hunter who reads the fill dodges and the one who dodges on the shoulder
 *   is cut.
 * - Ember Flurry: three to five quick cuts, each its own cone, stepping in.
 * - Backstep and lunge: a hop away, the line drawn across the floor, then he
 *   crosses the room along it.
 * - Ash Guard: a glint and a still stance. Strike him in it and he turns the
 *   blow and ripostes (a short, warned cone); leave him be and he lowers his
 *   guard, open.
 * - Rising Ember (from the second stage): a leap onto a marked spot.
 * - In his last stage every cut leaves a line of ash that bursts a beat later.
 *
 * Spare fields (besides those duel.ts names): `sx` says what a cone wind-up
 * turns into (CUT, FLURRY or RIPOSTE), `tx` the flurry's cuts still to come,
 * `cd2` the wait before another guard; in a leap `ax`, `ay` is where he left
 * from and (`tx`, `ty`) where he lands.
 */

const V = WEEKLY_BOSSES.ashduelist;
const CUT = 1;
const FLURRY = 2;
const RIPOSTE = 3;

type Move = "cut" | "flurry" | "lunge" | "guard" | "leap";

/** The moves open in each stage. */
const MOVES: Move[][] = [
  ["cut", "flurry", "lunge", "guard"],
  ["cut", "flurry", "lunge", "guard", "leap"],
  ["cut", "flurry", "lunge", "guard", "leap"],
];

/** Moves that make the room dangerous for long: with other masters up they take turns. */
const BIG: Move[] = ["flurry", "lunge", "leap"];

const others = (w: World, e: Enemy) => w.enemies.some((o) => o !== e && o.boss && o.hp > 0);

function begin(w: World, e: Enemy, move: Move, dist: number): void {
  const p = w.player;
  const aim = Math.atan2(p.y - e.y, p.x - e.x);
  if (move === "cut") {
    // How long he holds it is the whole trick: never the same twice running.
    windCone(e, aim, V.cut.half, V.cut.reach, V.cut.min + w.rng() * (V.cut.max - V.cut.min));
    e.sx = CUT;
    sfx(w, "swing");
  } else if (move === "flurry") {
    e.tx = V.flurry.hits[e.stage] - 1;
    windCone(e, aim, V.flurry.half, V.flurry.reach, V.flurry.wind);
    e.sx = FLURRY;
  } else if (move === "lunge") {
    // The hop back first: harmless, and it says what is coming.
    const away = norm(e.x - p.x, e.y - p.y);
    e.kx = (away.x || 1) * (V.lunge.back / V.lunge.hop) * 0.9;
    e.ky = away.y * (V.lunge.back / V.lunge.hop) * 0.9;
    e.state = "hop";
    e.t = V.lunge.hop;
  } else if (move === "guard") {
    e.state = "guard";
    e.t = V.guard.time;
    e.cd2 = V.guard.cd;
    w.fx.push({ kind: "star", x: e.x, y: e.y, radius: 26, t: 0.4, total: 0.4, color: "#ffe0b0" });
    floatText(w, e.x, e.y - 34, "GUARD", "#ffd8a0");
    sfx(w, "chime");
  } else {
    // Rising Ember: up, and down where the hunter is now. The spot is marked for the whole flight.
    const at = inside(p.x, p.y, 70);
    e.ax = e.x;
    e.ay = e.y;
    e.tx = at.x;
    e.ty = at.y;
    e.state = "leap";
    e.t = V.leap.air;
    e.extraCd = 0;
    zone(w, e, at.x, at.y, V.leap.radius, V.leap.air, e.dmg * V.leap.mult);
    sfx(w, "dash");
  }
  if (BIG.includes(move) && others(w, e)) w.bossLull = V.lull;
  void dist;
}

/** A line of ash along a cut, bursting a beat later (last stage only). */
function ashLine(w: World, e: Enemy, angle: number): void {
  if (e.stage < 2) return;
  const mid = V.ash.len / 2;
  bar(w, e.x + Math.cos(angle) * mid, e.y + Math.sin(angle) * mid, angle, V.ash.len, V.ash.width, V.ash.warn, e.dmg * V.ash.mult);
}

/** Vesk's step: stage, then whatever he is in the middle of. */
export function stepAshDuelist(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  // Fallen this step: taken off the floor at its end.
  if (e.hp <= 0) return;
  const p = w.player;
  if (newStage(w, e, ["\"You read the blade. Now read the man.\"", "\"Ash remembers every cut.\""])) {
    e.ay = 0;
    return;
  }
  switch (e.state) {
    case "windup": {
      // He follows the hunter for the first part of a wind-up only; then the cone is set.
      const follow = e.sx === CUT ? V.cut.aim : 0.4;
      if (e.t > e.extraCd * (1 - follow)) {
        e.facing = Math.atan2(dy, dx);
        e.dirX = Math.cos(e.facing);
        e.dirY = Math.sin(e.facing);
      }
      e.t -= dt;
      if (e.t > 0) return;
      const angle = e.facing;
      const kind = e.sx;
      const mult = kind === CUT ? V.cut.mult : kind === RIPOSTE ? V.guard.mult : V.flurry.mult;
      swingCone(w, e, e.dmg * mult);
      ashLine(w, e, angle);
      sfx(w, kind === FLURRY ? "swing" : "cleave");
      if (kind === FLURRY && e.tx > 0) {
        // The next cut of the flurry: a step in, and a new cone.
        e.tx -= 1;
        const step = Math.min(V.flurry.step, Math.max(0, dist - e.radius - p.radius));
        e.x += Math.cos(angle) * step;
        e.y += Math.sin(angle) * step;
        windCone(e, Math.atan2(p.y - e.y, p.x - e.x), V.flurry.half, V.flurry.reach, V.flurry.wind);
        return;
      }
      e.state = "recover";
      e.t = kind === RIPOSTE ? 0.4 : 0.55;
      e.cd = V.rest[e.stage] * (others(w, e) ? V.crowd : 1);
      return;
    }
    case "hop":
      e.t -= dt;
      if (e.t <= 0) windLunge(e, Math.atan2(p.y - e.y, p.x - e.x), V.lunge.len, V.lunge.wind);
      return;
    case "dwind":
      // The line follows the hunter for its first half, then holds still.
      if (e.t > e.extraCd * 0.5) {
        e.facing = Math.atan2(dy, dx);
        e.dirX = Math.cos(e.facing);
        e.dirY = Math.sin(e.facing);
      }
      e.t -= dt;
      if (e.t <= 0) {
        e.state = "lunge";
        e.t = V.lunge.len / V.lunge.speed;
        e.hasHit = false;
        sfx(w, "dash");
      }
      return;
    case "lunge":
      e.x += e.dirX * V.lunge.speed * dt;
      e.y += e.dirY * V.lunge.speed * dt;
      if (!e.hasHit && circlesOverlap(e, { x: p.x, y: p.y, radius: p.radius + 4 }) && hurtPlayer(w, Math.round(e.dmg * V.lunge.mult))) e.hasHit = true;
      e.t -= dt;
      if (e.t > 0) return;
      e.ay = 0;
      // From the second stage a lunge runs straight into a held cut.
      if (e.stage >= 1 && w.rng() < 0.5) {
        windCone(e, Math.atan2(p.y - e.y, p.x - e.x), V.cut.half, V.cut.reach, V.cut.min + w.rng() * 0.4);
        e.sx = CUT;
        return;
      }
      e.state = "recover";
      e.t = 0.6;
      e.cd = V.rest[e.stage] * (others(w, e) ? V.crowd : 1);
      return;
    case "guard":
      e.facing = Math.atan2(dy, dx);
      e.t -= dt;
      if (e.t <= 0) {
        // Nobody took the bait: the guard drops, and he is open.
        e.state = "recover";
        e.t = V.guard.open;
        e.cd = V.rest[e.stage] * (others(w, e) ? V.crowd : 1);
      }
      return;
    case "leap": {
      e.t -= dt;
      const k = Math.max(0, Math.min(1, 1 - e.t / V.leap.air));
      e.x = e.ax + (e.tx - e.ax) * k;
      e.y = e.ay + (e.ty - e.ay) * k;
      if (e.t > 0) return;
      e.x = e.tx;
      e.y = e.ty;
      e.ax = 0;
      e.ay = 0;
      w.shake = Math.max(w.shake, 8);
      burst(w, e.x, e.y, "#ff8a3c", 18, 300);
      // Landing in his last stage, he cuts a cross of ash through the spot.
      if (e.stage >= 2) for (const a of [0, Math.PI / 2]) bar(w, e.x, e.y, a + w.rng() * 0.6, V.ash.len * 1.6, V.ash.width, V.ash.warn, e.dmg * V.ash.mult);
      e.state = "recover";
      e.t = 0.7;
      e.cd = V.rest[e.stage] * (others(w, e) ? V.crowd : 1);
      return;
    }
    case "recover":
      e.t -= dt;
      if (e.t <= 0) e.state = "stalk";
      return;
    default: {
      e.facing = Math.atan2(dy, dx);
      // Close in, then circle at a duellist's distance.
      if (dist > V.range) approach(e, dx, dy, dist, 1, dt);
      else approach(e, -dy, dx, dist, 0.45, dt);
      e.facing = Math.atan2(dy, dx);
      if (e.cd > 0) return;
      const lull = w.bossLull > 0 && others(w, e);
      let options = MOVES[e.stage].filter((m) => (m !== "guard" || e.cd2 <= 0) && !(lull && BIG.includes(m)));
      // Far away, he crosses the distance rather than swinging at air.
      if (dist > V.range + 160) options = options.filter((m) => m === "lunge" || m === "leap" || (lull && m === "guard"));
      else if (dist > V.cut.reach + 40) options = options.filter((m) => m !== "cut" && m !== "flurry");
      if (options.length === 0) return;
      begin(w, e, pickMove(w, e, options), dist);
    }
  }
}

/**
 * A blow landing on Vesk. In his guard he turns it and answers with a
 * riposte, warned like every other cut; returns true when the blow was turned.
 */
export function guardAshDuelist(w: World, e: Enemy): boolean {
  if (e.state !== "guard") return false;
  const p = w.player;
  floatText(w, e.x, e.y - 30, "COUNTER", "#ffd84a", true);
  sfx(w, "block");
  burst(w, e.x, e.y, "#ffd8a0", 10, 220);
  w.hitstop = Math.max(w.hitstop, 0.05);
  windCone(e, Math.atan2(p.y - e.y, p.x - e.x), V.guard.half, V.guard.reach, V.guard.wind);
  e.sx = RIPOSTE;
  return true;
}
