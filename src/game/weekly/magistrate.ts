import { clamp } from "../../engine/vec";
import { MULTI, ROOM, WEEKLY_BOSSES } from "../config";
import { floatText, hurtPlayer, sfx, type Enemy, type Projectile, type World } from "../state";
import { approach, bar, bolt, MIN_WARN, newStage, pickMove, ring, zone, type Threat } from "./kit";

/**
 * The Clockwork Magistrate rules the floor as a grid, the docket: seven
 * columns by five rows, drawn faintly on the floor while it stands. Its
 * sentences fall on whole rows, columns and cells, always lit first:
 *
 * - Sweeping sentence: rows (or columns) strike one after another from the
 *   far wall toward the hunter; step into a struck row behind the wave.
 * - Verdict: the hunter's own row and column, then again where they went.
 * - Checkerboard (from the second stage): half the cells, then the other half.
 * - Stay of execution (from the second stage): bolts fly, stop dead in the
 *   air with their new aim drawn, then resume toward where the hunter stood.
 * - Gavel: close in, a slam round itself (and a ring after, later on).
 * - The pendulum (last stage): a great weight swinging across the room from
 *   above the top wall, its path drawn on the floor, resting between swings.
 *   The grid's warnings also run shorter.
 *
 * Its own memory is kept beside the enemy, never saved.
 */

const C = WEEKLY_BOSSES.magistrate;

export type MagMove = "sweep" | "cross" | "checker" | "stay" | "gavel";

const MOVES: MagMove[][] = [
  ["sweep", "cross"],
  ["sweep", "cross", "checker", "stay"],
  ["sweep", "cross", "checker", "stay"],
];

/** Moves that fill the room: with other masters up they wait their turn. */
const BIG: MagMove[] = ["sweep", "checker"];

export interface Pendulum {
  phase: "warn" | "swing" | "rest";
  /** Seconds left in this phase. */
  t: number;
  /** Seconds of swinging so far: the weight's angle follows it. */
  clock: number;
}

interface Mag {
  /** Things it has set to happen a little later: a second verdict, bolts stopping. */
  later: { t: number; act: () => void }[];
  /** Bolts stopped in the air, waiting to resume. */
  held: Projectile[];
  pendulum: Pendulum | null;
  /** The move it made last (the view and the tests read it). */
  move: MagMove | null;
}

const memory = new WeakMap<Enemy, Mag>();

function mind(e: Enemy): Mag {
  let m = memory.get(e);
  if (!m) {
    m = { later: [], held: [], pendulum: null, move: null };
    memory.set(e, m);
  }
  return m;
}

/** The docket's cell size. */
export const CELL = { w: ROOM.w / C.cols, h: ROOM.h / C.rows };

/** Which column and row a point is in. */
export function cellOf(x: number, y: number): { c: number; r: number } {
  return { c: clamp(Math.floor(x / CELL.w), 0, C.cols - 1), r: clamp(Math.floor(y / CELL.h), 0, C.rows - 1) };
}

/** Where the pendulum's weight is after `clock` seconds of swinging. */
export function bobAt(clock: number): { x: number; y: number; angle: number } {
  const P = C.pendulum;
  const angle = P.arc * Math.sin((clock / P.period) * Math.PI * 2 + Math.PI / 2);
  return { x: ROOM.w / 2 + Math.sin(angle) * P.length, y: P.pivotY + Math.cos(angle) * P.length, angle };
}

/** What the view needs: the pendulum, and the bolts it holds. */
export function magistrateView(e: Enemy): { pendulum: Pendulum | null; held: readonly Projectile[]; move: MagMove | null } {
  const m = mind(e);
  return { pendulum: m.pendulum, held: m.held, move: m.move };
}

/** Its warnings, shortened in the last stage. */
function warn(e: Enemy, t: number): number {
  return Math.max(MIN_WARN, e.stage >= 2 ? t * C.hurry : t);
}

const rowBar = (w: World, r: number, t: number, dmg: number) => bar(w, ROOM.w / 2, (r + 0.5) * CELL.h, 0, ROOM.w, CELL.h * 0.9, t, dmg);
const colBar = (w: World, c: number, t: number, dmg: number) => bar(w, (c + 0.5) * CELL.w, ROOM.h / 2, Math.PI / 2, ROOM.h, CELL.w * 0.9, t, dmg);

/** Carry out a move; returns how long it keeps the floor busy, in seconds. */
function perform(w: World, e: Enemy, m: Mag, move: MagMove): number {
  const p = w.player;
  const here = cellOf(p.x, p.y);
  if (move === "sweep") {
    // From the wall farther from the hunter, toward them.
    const byRows = w.rng() < 0.55;
    const n = byRows ? C.rows : C.cols;
    const mine = byRows ? here.r : here.c;
    const fromLow = mine >= n / 2;
    const gap = warn(e, C.sweep.gap);
    // Each band is lit only as its turn nears, so the floor shows the wave coming, not one red sheet.
    for (let i = 0; i < n; i++) {
      const k = fromLow ? i : n - 1 - i;
      const lay = () => (byRows ? rowBar(w, k, warn(e, C.sweep.warn), e.dmg * C.sweep.dmg) : colBar(w, k, warn(e, C.sweep.warn), e.dmg * C.sweep.dmg));
      if (i === 0) lay();
      else m.later.push({ t: i * gap, act: lay });
    }
    floatText(w, e.x, e.y - 50, "SENTENCE", "#ffc040", true);
    sfx(w, "phase");
    return warn(e, C.sweep.warn) + n * gap;
  }
  if (move === "cross") {
    const strike = () => {
      const at = cellOf(w.player.x, w.player.y);
      const t = warn(e, C.cross.warn);
      rowBar(w, at.r, t, e.dmg * C.cross.dmg);
      colBar(w, at.c, t, e.dmg * C.cross.dmg);
      sfx(w, "tick");
    };
    strike();
    m.later.push({ t: C.cross.again, act: strike });
    floatText(w, e.x, e.y - 50, "VERDICT", "#ffc040", true);
    return C.cross.again + warn(e, C.cross.warn);
  }
  if (move === "checker") {
    const parity = w.rng() < 0.5 ? 0 : 1;
    const t1 = warn(e, C.checker.warn);
    const t2 = t1 + warn(e, C.checker.gap);
    // Half the cells, and the other half lit only as the first half lands: one colour of the board at a time.
    const wave = (odd: number, t: number) => {
      for (let c = 0; c < C.cols; c++) {
        for (let r = 0; r < C.rows; r++) if ((c + r) % 2 === odd) bar(w, (c + 0.5) * CELL.w, (r + 0.5) * CELL.h, 0, CELL.w * 0.9, CELL.h * 0.9, t, e.dmg * C.checker.dmg);
      }
    };
    wave(parity, t1);
    m.later.push({ t: t1, act: () => wave(1 - parity, t2 - t1) });
    floatText(w, e.x, e.y - 50, "DOCKET", "#ffc040", true);
    sfx(w, "phase");
    return t2;
  }
  if (move === "stay") {
    const S = C.stay;
    const toward = Math.atan2(p.y - e.y, p.x - e.x);
    const shots: Projectile[] = [];
    const before = w.projectiles.length;
    for (let i = 0; i < S.count; i++) {
      const a = toward + (i / (S.count - 1) - 0.5) * S.spread;
      bolt(w, e.x + Math.cos(a) * (e.radius + 12), e.y + Math.sin(a) * (e.radius + 12), a, S.speed, e.dmg * S.dmg, { look: "bolt", wait: 0.6, life: 6 });
    }
    shots.push(...w.projectiles.slice(before));
    // They stop dead in the air, then resume toward where the hunter stood when they stopped.
    m.later.push({
      t: 0.6 + S.fly,
      act: () => {
        const q = w.player;
        for (const s of shots) {
          if (s.life <= 0) continue;
          const a = Math.atan2(q.y - s.y, q.x - s.x);
          s.vx = Math.cos(a) * S.resume;
          s.vy = Math.sin(a) * S.resume;
          s.wait = S.hold;
          m.held.push(s);
        }
        floatText(w, e.x, e.y - 50, "STAY", "#ffc040", true);
        sfx(w, "chime");
      },
    });
    e.state = "cast";
    e.t = 0.6;
    return 0.6 + S.fly + S.hold;
  }
  // The gavel, close in.
  const G = C.gavel;
  const t = warn(e, G.warn);
  zone(w, e, e.x, e.y, G.radius, t, e.dmg * G.dmg);
  if (e.stage >= 1) ring(w, e.x, e.y, e.dmg * G.dmg * 0.6, 330, 520, G.radius, t + G.ring);
  e.state = "windup";
  e.t = t;
  sfx(w, "tick");
  return t;
}

/** The pendulum: warned, then swinging for a while, then resting, for as long as its master stands. */
function stepPendulum(w: World, e: Enemy, m: Mag, dt: number): void {
  const P = C.pendulum;
  const pend = m.pendulum;
  if (!pend) return;
  pend.t -= dt;
  if (pend.phase === "swing") {
    pend.clock += dt;
    const bob = bobAt(pend.clock);
    const p = w.player;
    if (Math.hypot(p.x - bob.x, p.y - bob.y) < P.bob + p.radius) hurtPlayer(w, e.dmg * P.dmg);
  }
  if (pend.t > 0) return;
  if (pend.phase === "warn") {
    pend.phase = "swing";
    // Whole periods, so it comes to rest at the top of a swing, where it started.
    pend.t = P.period * Math.max(1, Math.round(P.swing / P.period));
    sfx(w, "alarm");
  } else if (pend.phase === "swing") {
    // It rests at the top of its swing, harmless, until it is warned again.
    pend.phase = "rest";
    pend.t = P.rest;
  } else {
    pend.phase = "warn";
    pend.t = P.warn;
    pend.clock = 0;
  }
}

export function stepMagistrate(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  const m = mind(e);
  if (newStage(w, e, ["The court is in session.", "It winds itself tighter than it should."])) {
    w.zones = w.zones.filter((z) => z.owner !== e);
    m.later = [];
    if (e.stage >= 2 && !m.pendulum) m.pendulum = { phase: "warn", t: C.pendulum.warn + 1.4, clock: 0 };
  }
  e.facing = Math.atan2(dy, dx);
  stepPendulum(w, e, m, dt);
  for (const l of m.later) {
    l.t -= dt;
    if (l.t <= 0) l.act();
  }
  m.later = m.later.filter((l) => l.t > 0);
  m.held = m.held.filter((s) => s.life > 0 && (s.wait ?? 0) > 0);

  if (e.state !== "idle") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    if (e.state === "recover" || e.state === "windup") return;
  }
  const pace = dist > 300 ? 1 : dist < 180 ? -0.5 : 0;
  approach(e, dx, dy, dist, pace, dt);

  if (e.cd > 0) return;
  let move: MagMove;
  if (dist < C.gavel.reach && w.rng() < 0.6) move = "gavel";
  else {
    const options = MOVES[e.stage].filter((mv) => w.bossLull <= 0 || !BIG.includes(mv));
    move = pickMove(w, e, options);
  }
  m.move = move;
  const busy = perform(w, e, m, move);
  e.cd = busy * 0.6 + C.every[e.stage];
  if (BIG.includes(move) && w.enemies.filter((o) => o.boss && o.hp > 0).length > 1) w.bossLull = Math.max(MULTI.lull, busy);
}

/** The pendulum's weight as the bot sees it: keep clear of where it is and where it is about to be. */
export function magistrateThreats(w: World, out: Threat[]): void {
  for (const e of w.enemies) {
    if (e.kind !== "magistrate" || e.hp <= 0) continue;
    const pend = memory.get(e)?.pendulum;
    if (!pend || pend.phase !== "swing") continue;
    for (const ahead of [0, 0.25, 0.5]) {
      const b = bobAt(pend.clock + ahead);
      out.push({ x: b.x, y: b.y, r: C.pendulum.bob + 30 });
    }
  }
}
