import { norm } from "../../engine/vec";
import { WEEKLY_BOSSES } from "../config";
import { STAGES } from "../bosses";
import { circlesOverlap } from "../combat";
import { burst, floatText, hurtPlayer, sfx, type Enemy, type World } from "../state";
import { inside, onStage, swingCone, windCone, windLunge } from "./duel";
import { approach, bolt, newStage, pickMove, ring, volley, zone } from "./kit";

/**
 * The Eclipse Twins: Lumen, bright and close, and Umbra, dark and far. One
 * master in two bodies.
 *
 * - They share a stage, worked out from both their health together, so they
 *   turn together and each throws the hunter clear, harmlessly.
 * - Lumen: Sunstep (a line drawn, then a dash along it), Radiant Arc (a wide
 *   cone) and Light Marks (spots of light round the hunter that her sister
 *   breaks a beat later).
 * - Umbra: Night Bolts (a warned fan), Shade Step (she vanishes, her landing
 *   marked; from the second stage a ring of bolts as she lands) and the
 *   Umbral Ring.
 * - Eclipse Swap: both glow, a beam joins them, they trade places, and Lumen
 *   dashes from where her sister stood.
 * - Cover: when one falls low her sister swaps her out of reach, once a stage.
 * - A twin left alone is enraged for the rest of the fight: her last stage at
 *   once, quicker, and her sister's move added to her own (Lumen breaks her
 *   own marks; Umbra steps twice).
 *
 * Spare fields (besides those duel.ts names): `sy` is the stage a cover was
 * last spent in (plus one), or 100 once a twin is left alone; `cd2` the wait
 * before another swap; `sx` is 1 while a lone twin's second dash or step is
 * under way.
 */

const T = WEEKLY_BOSSES.twins;

type LumenMove = "dash" | "arc" | "marks" | "swap";
type UmbraMove = "bolts" | "blink" | "ring" | "swap";

const LUMEN_MOVES: LumenMove[][] = [
  ["dash", "arc", "marks"],
  ["dash", "arc", "marks", "swap"],
  ["dash", "arc", "marks", "swap"],
];
const UMBRA_MOVES: UmbraMove[][] = [
  ["bolts", "blink", "ring"],
  ["bolts", "blink", "ring", "swap"],
  ["bolts", "blink", "ring", "swap"],
];
const BIG = ["marks", "blink", "ring", "swap"];

/** The other twin, if she still stands. */
export function sisterOf(w: World, e: Enemy): Enemy | null {
  const kind = e.kind === "lumen" ? "umbra" : "lumen";
  return w.enemies.find((o) => o.kind === kind && o.hp > 0) ?? null;
}

/** Whether a twin fights alone now: her sister fell. */
function alone(e: Enemy): boolean {
  return e.sy >= 100;
}

/** The twins' shared stage: from both their health together, or her last stage once alone. */
export function twinStage(w: World, e: Enemy): number {
  const s = sisterOf(w, e);
  if (!s) return 2;
  const share = (e.hp + s.hp) / (e.maxHp + s.maxHp);
  const stage = share <= STAGES[1] ? 2 : share <= STAGES[0] ? 1 : 0;
  return w.profile.nightmare ? Math.max(1, stage) : stage;
}

const others = (w: World, e: Enemy) => w.enemies.some((o) => o !== e && o.boss && o.hp > 0 && o.kind !== "lumen" && o.kind !== "umbra");

/** Rest between moves: shorter once alone, longer while other masters share the floor. */
const rest = (w: World, e: Enemy, base: number[]) => base[e.stage] * (alone(e) ? T.enraged : 1) * (others(w, e) ? T.crowd : 1);

/** Both twins begin the swap together; it resolves when the wind-up ends. */
function startSwap(w: World, a: Enemy, b: Enemy): void {
  for (const e of [a, b]) {
    e.state = "swapwind";
    e.t = T.swap.wind;
    e.cd2 = T.swap.cd;
    e.ay = 0;
  }
  w.fx.push({ kind: "beam", x: a.x, y: a.y, angle: Math.atan2(b.y - a.y, b.x - a.x), radius: Math.hypot(b.x - a.x, b.y - a.y), t: T.swap.wind, total: T.swap.wind, color: "#c8b0ff" });
  sfx(w, "blink");
}

/** Whether a sister can be swapped now: never in the middle of a warned blow, a lunge or a blink. */
function free(o: Enemy): boolean {
  return o.state === "idle" || o.state === "stalk" || o.state === "recover" || o.state === "boltwind" || o.state === "cast";
}

/** The swap itself: they trade places in a flash, and Lumen lunges from her new spot. */
function finishSwap(w: World, e: Enemy, s: Enemy): void {
  const ex = e.x;
  const ey = e.y;
  e.x = s.x;
  e.y = s.y;
  s.x = ex;
  s.y = ey;
  for (const t of [e, s]) {
    w.fx.push({ kind: "ring", x: t.x, y: t.y, radius: 70, t: 0.35, total: 0.35, color: t.kind === "lumen" ? "#fff0b0" : "#b080ff" });
    burst(w, t.x, t.y, t.kind === "lumen" ? "#fff0b0" : "#b080ff", 12, 260);
    t.state = "recover";
    t.t = 0.35;
  }
  const lumen = e.kind === "lumen" ? e : s;
  const p = w.player;
  windLunge(lumen, Math.atan2(p.y - lumen.y, p.x - lumen.x), T.lumen.dash.len, T.lumen.dash.wind);
}

/** Being left alone: a notice, a harmless push, and her last stage for good. */
function enrage(w: World, e: Enemy): void {
  e.sy = 100;
  e.stage = 2;
  const p = w.player;
  const k = norm(p.x - e.x, p.y - e.y);
  p.kx = (k.x || 1) * 900;
  p.ky = k.y * 900;
  e.state = "recover";
  e.t = 1.4;
  e.cd = Math.max(e.cd, 1.6);
  e.ay = 0;
  w.notices.push({ title: e.kind === "lumen" ? "LUMEN, ALONE" : "UMBRA, ALONE", body: e.kind === "lumen" ? "\"Then I will be light enough for two.\"" : "\"Then the dark will keep her place.\"", life: 3 });
  w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 160, t: 0.6, total: 0.6, color: e.kind === "lumen" ? "#fff0b0" : "#b080ff" });
  burst(w, e.x, e.y, "#ff3355", 24, 320);
  sfx(w, "phase");
}

/** Light marks round the hunter; whoever breaks them, they burst after their warning. */
function lightMarks(w: World, e: Enemy): void {
  const p = w.player;
  const n = T.lumen.marks.count[e.stage];
  const owner = sisterOf(w, e) ?? e;
  // One mark always on the hunter; the rest where they might step.
  for (let i = 0; i < n; i++) {
    const a = w.rng() * Math.PI * 2;
    const r = i === 0 ? 0 : T.lumen.marks.spread * (0.45 + 0.55 * w.rng());
    const at = inside(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 60);
    zone(w, owner, at.x, at.y, T.lumen.marks.radius, T.lumen.marks.warn + i * 0.08, e.dmg * T.lumen.marks.mult);
    w.fx.push({ kind: "sigil", x: at.x, y: at.y, radius: T.lumen.marks.radius * 0.8, t: T.lumen.marks.warn, total: T.lumen.marks.warn, color: "#fff0b0" });
  }
  floatText(w, e.x, e.y - 34, "LIGHT MARKS", "#fff0b0");
  sfx(w, "chime");
}

function stepLumen(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  const p = w.player;
  const L = T.lumen;
  switch (e.state) {
    case "windup":
      if (e.t > e.extraCd * 0.6) {
        e.facing = Math.atan2(dy, dx);
        e.dirX = Math.cos(e.facing);
        e.dirY = Math.sin(e.facing);
      }
      e.t -= dt;
      if (e.t > 0) return;
      swingCone(w, e, e.dmg * L.arc.mult);
      sfx(w, "cleave");
      e.state = "recover";
      e.t = 0.5;
      e.cd = rest(w, e, L.rest);
      return;
    case "dwind":
      if (e.t > e.extraCd * 0.5) {
        e.facing = Math.atan2(dy, dx);
        e.dirX = Math.cos(e.facing);
        e.dirY = Math.sin(e.facing);
      }
      e.t -= dt;
      if (e.t <= 0) {
        e.state = "lunge";
        e.t = L.dash.len / L.dash.speed;
        e.hasHit = false;
        sfx(w, "dash");
      }
      return;
    case "lunge":
      e.x += e.dirX * L.dash.speed * dt;
      e.y += e.dirY * L.dash.speed * dt;
      if (!e.hasHit && circlesOverlap(e, { x: p.x, y: p.y, radius: p.radius + 4 }) && hurtPlayer(w, Math.round(e.dmg * L.dash.mult))) e.hasHit = true;
      e.t -= dt;
      if (e.t > 0) return;
      e.ay = 0;
      // Alone, she dashes twice running.
      if (alone(e) && e.sx !== 1 && w.rng() < 0.5) {
        e.sx = 1;
        windLunge(e, Math.atan2(p.y - e.y, p.x - e.x), L.dash.len, L.dash.wind);
        return;
      }
      e.sx = 0;
      e.state = "recover";
      e.t = 0.5;
      e.cd = rest(w, e, L.rest);
      return;
    case "cast":
      e.t -= dt;
      if (e.t <= 0) {
        e.state = "recover";
        e.t = 0.4;
        e.cd = rest(w, e, L.rest);
      }
      return;
    default: {
      approach(e, dx, dy, dist, dist > L.range ? 1 : 0, dt);
      e.facing = Math.atan2(dy, dx);
      if (e.cd > 0) return;
      const s = sisterOf(w, e);
      const lull = w.bossLull > 0 && others(w, e);
      let options = LUMEN_MOVES[e.stage].filter((m) => (m !== "swap" || (s && e.cd2 <= 0 && free(s))) && !(lull && BIG.includes(m)));
      if (dist > L.arc.reach + 60) options = options.filter((m) => m !== "arc");
      if (options.length === 0) return;
      const move = pickMove(w, e, options);
      if (move === "dash") windLunge(e, Math.atan2(dy, dx), L.dash.len, L.dash.wind);
      else if (move === "arc") windCone(e, Math.atan2(dy, dx), L.arc.half, L.arc.reach, L.arc.wind);
      else if (move === "marks") {
        lightMarks(w, e);
        e.state = "cast";
        e.t = 0.7;
      } else if (s) startSwap(w, e, s);
      if (BIG.includes(move) && others(w, e)) w.bossLull = T.lull;
    }
  }
}

function stepUmbra(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  const p = w.player;
  const U = T.umbra;
  switch (e.state) {
    case "boltwind":
      e.t -= dt;
      if (e.t > 0) return;
      {
        const n = U.bolts.n[e.stage];
        const base = Math.atan2(dy, dx);
        for (let i = 0; i < n; i++) bolt(w, e.x, e.y, base + (i - (n - 1) / 2) * U.bolts.spread, U.bolts.speed, e.dmg * U.bolts.mult, { look: "orb", home: alone(e) ? 0.6 : 0 });
        sfx(w, "shot");
      }
      e.state = "recover";
      e.t = 0.35;
      e.cd = rest(w, e, U.rest);
      return;
    case "vanish":
      // Gone, and untouchable: only the mark where she will land is there.
      e.t -= dt;
      if (e.t > 0) return;
      e.x = e.tx;
      e.y = e.ty;
      e.extraCd = 0;
      burst(w, e.x, e.y, "#b080ff", 16, 260);
      sfx(w, "blink");
      if (e.stage >= 1) volley(w, e, U.blink.ring, U.blink.speed, e.dmg * U.blink.mult, w.rng() * Math.PI, "orb");
      // Alone, she steps a second time before resting.
      if (alone(e) && e.sx !== 1) {
        e.sx = 1;
        blink(w, e);
        return;
      }
      e.sx = 0;
      e.state = "recover";
      e.t = 0.5;
      e.cd = rest(w, e, U.rest);
      return;
    case "ringwind":
      e.t -= dt;
      if (e.t > 0) return;
      ring(w, e.x, e.y, e.dmg * U.ring.mult, U.ring.speed, U.ring.maxR, e.radius + 10, 0.45);
      sfx(w, "quake");
      e.state = "recover";
      e.t = 0.5;
      e.cd = rest(w, e, U.rest);
      return;
    default: {
      // Keep her distance: back off when the hunter comes close, close in when far.
      const pace = dist < U.range - 80 ? -0.9 : dist > U.range + 120 ? 0.8 : 0;
      approach(e, dx, dy, dist, pace, dt);
      if (pace === 0) approach(e, -dy, dx, dist, 0.3, dt);
      // Backing off never takes her under the HUD at the room's edges.
      const at = onStage(e.x, e.y);
      e.x = at.x;
      e.y = at.y;
      e.facing = Math.atan2(dy, dx);
      if (e.cd > 0) return;
      const s = sisterOf(w, e);
      const lull = w.bossLull > 0 && others(w, e);
      const options = UMBRA_MOVES[e.stage].filter((m) => (m !== "swap" || (s && e.cd2 <= 0 && free(s))) && !(lull && BIG.includes(m)));
      if (options.length === 0) return;
      const move = pickMove(w, e, options);
      if (move === "bolts") {
        e.state = "boltwind";
        e.t = 0.5;
        w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 26, t: 0.5, total: 0.5, color: "#b080ff" });
      } else if (move === "blink") blink(w, e);
      else if (move === "ring") {
        e.state = "ringwind";
        e.t = 0.55;
        w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 60, t: 0.55, total: 0.55, color: "#b080ff" });
      } else if (s) startSwap(w, e, s);
      if (BIG.includes(move) && others(w, e)) w.bossLull = T.lull;
      void p;
    }
  }
}

/** Shade Step: vanish, and land at a marked spot to the hunter's side. */
function blink(w: World, e: Enemy): void {
  const p = w.player;
  const a = w.rng() * Math.PI * 2;
  const at = onStage(p.x + Math.cos(a) * T.umbra.range * 0.8, p.y + Math.sin(a) * T.umbra.range * 0.8);
  e.tx = at.x;
  e.ty = at.y;
  e.state = "vanish";
  e.inv = T.umbra.blink.wait;
  e.t = T.umbra.blink.wait;
  e.extraCd = T.umbra.blink.wait;
  burst(w, e.x, e.y, "#b080ff", 10, 200);
  sfx(w, "blink");
}

/** One step of either twin: the shared stage, the cover, the swap, then her own moves. */
export function stepTwins(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  // Fallen this step: she is taken off the floor at the step's end and does nothing more.
  if (e.hp <= 0) return;
  const s = sisterOf(w, e);
  // Her sister fell: enraged for good.
  if (!s && !alone(e) && e.state !== "vanish") return enrage(w, e);
  // A stage waits while she is vanished; she turns when she lands.
  if (!alone(e) && e.state !== "vanish" && newStage(w, e, ["\"Sister, now.\"", "\"Together, then. All of it.\""], twinStage(w, e))) {
    // One notice for the pair: Lumen speaks for both (her sister may turn a step later).
    if (e.kind === "umbra" && s && s.stage >= e.stage) w.notices.pop();
    e.ay = 0;
    return;
  }
  if (e.state === "recover") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    return;
  }
  if (e.state === "swapwind") {
    e.t -= dt;
    if (e.t > 0) return;
    if (s && s.state === "swapwind") finishSwap(w, e, s);
    else {
      e.state = "recover";
      e.t = 0.3;
    }
    return;
  }
  // Cover: the healthier sister swaps the hurt one out of reach, once a stage.
  if (s && e.cd2 <= 0 && e.sy !== e.stage + 1 && s.hp / s.maxHp < T.cover.below && e.hp / e.maxHp > s.hp / s.maxHp && Math.hypot(w.player.x - s.x, w.player.y - s.y) < 260) {
    if (free(e) && free(s)) {
      e.sy = e.stage + 1;
      s.inv = Math.max(s.inv, T.cover.inv);
      floatText(w, s.x, s.y - 34, "COVERED", e.kind === "lumen" ? "#fff0b0" : "#c8b0ff");
      startSwap(w, e, s);
      return;
    }
  }
  if (e.kind === "lumen") stepLumen(w, e, dt, dx, dy, dist);
  else stepUmbra(w, e, dt, dx, dy, dist);
}
