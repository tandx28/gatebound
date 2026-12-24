import { clamp } from "../../engine/vec";
import { MULTI, ROOM, WEEKLY_BOSSES } from "../config";
import { spawnEnemy } from "../enemies";
import { burst, floatText, sfx, type Enemy, type Projectile, type World } from "../state";
import { approach, bolt, newStage, pickMove, ring, zone } from "./kit";

/**
 * The Bell Hierophant: everything it does falls on a beat. It keeps a
 * measure of four, shown on the floor round it as four lamps (the first, the
 * downbeat, larger), and every pattern begins on a downbeat:
 *
 * - Toll: one ring (or two, on beats one and three) that reaches far: dash
 *   through it, or stand beyond its reach.
 * - Triple time: three quick, short rings on consecutive beats; back off.
 * - Procession: chimes land in a line toward the hunter, half a beat apart.
 * - Hymn: a fan of notes hangs for two beats, then flies.
 * - Chorus (from the second stage): a toll on the downbeat, then a
 *   procession on the third beat, aimed where the ring has driven the hunter.
 * - Censer: close in, it swings a circle round itself, landing two beats later.
 * - Peal: it raises bell posts that ring on the third beat of every measure
 *   until the hunter breaks them. A broken post costs it its next measure.
 * - Great bell (last stage): dropped on the hunter after a whole measure's
 *   warning; a ring follows, and the tempo quickens.
 *
 * Its own memory (the beat, the pattern in hand) is kept beside the enemy,
 * never saved: a boss fight is never resumed mid-way.
 */

const C = WEEKLY_BOSSES.hierophant;

export type HieroPattern = "rest" | "toll1" | "toll2" | "toll3" | "procession" | "hymn" | "censer" | "peal" | "great" | "chorus";

/** The patterns open in each stage (the censer is chosen instead when the hunter is close). */
const MOVES: HieroPattern[][] = [
  ["toll1", "toll2", "procession", "hymn", "peal"],
  ["toll2", "toll3", "procession", "hymn", "peal", "chorus"],
  ["toll3", "toll2", "procession", "hymn", "peal", "great", "chorus"],
];

/** The moves another master must not be stacked on: they wait while `w.bossLull` runs. */
const BIG: HieroPattern[] = ["peal", "great"];

/** How many beats each pattern lasts (a whole number of measures). */
const LENGTH: Record<HieroPattern, number> = { rest: 4, toll1: 4, toll2: 4, toll3: 4, procession: 4, hymn: 4, censer: 4, peal: 4, great: 8, chorus: 4 };

interface Hiero {
  /** Seconds into the current beat. */
  clock: number;
  /** Beats counted since it took the field; a downbeat is a multiple of the measure. */
  beat: number;
  /** Seconds per beat now. */
  len: number;
  pattern: HieroPattern;
  /** Beats of the pattern already played. */
  at: number;
  /** Bell posts standing at the last step, to notice one broken. */
  bells: number;
  /** Measures it still reels for after a post is broken. */
  discord: number;
  /** The great bell on its way down: where, and seconds left of its warning. */
  drop: { x: number; y: number; t: number; total: number } | null;
  /** Notes of the hymn still hanging, so the view can draw where each will fly. */
  notes: Projectile[];
}

const memory = new WeakMap<Enemy, Hiero>();

function mind(e: Enemy): Hiero {
  let m = memory.get(e);
  if (!m) {
    m = { clock: 0, beat: 0, len: C.beat[0], pattern: "rest", at: 0, bells: 0, discord: 0, drop: null, notes: [] };
    memory.set(e, m);
  }
  return m;
}

/** What the view needs to keep the count: the beat in the measure, how far through it, and the great bell falling. */
export function hierophantBeat(e: Enemy): { beat: number; k: number; len: number; drop: Hiero["drop"]; pattern: HieroPattern; discord: number; notes: readonly Projectile[] } {
  const m = mind(e);
  return { beat: m.beat % C.measure, k: clamp(m.clock / m.len, 0, 1), len: m.len, drop: m.drop, pattern: m.pattern, discord: m.discord, notes: m.notes };
}

/** The bell posts standing in the room. */
function bellsOf(w: World): Enemy[] {
  return w.enemies.filter((o) => o.kind === "bell" && o.hp > 0).concat(w.spawnQueue.filter((o) => o.kind === "bell"));
}

/** Several masters up: its big moves take turns with theirs. */
function crowded(w: World): boolean {
  return w.enemies.filter((o) => o.boss && o.hp > 0).length > 1;
}

function choose(w: World, e: Enemy, m: Hiero, dist: number): HieroPattern {
  if (e.state === "recover" || m.discord > 0) {
    m.discord = Math.max(0, m.discord - 1);
    return "rest";
  }
  if (m.pattern !== "rest" && w.rng() < C.rest[e.stage]) return "rest";
  if (dist < C.censer.reach && w.rng() < 0.6) return "censer";
  const options = MOVES[e.stage].filter((p) => (p !== "peal" || bellsOf(w).length < C.bells.max) && (w.bossLull <= 0 || !BIG.includes(p)));
  return options.length > 0 ? pickMove(w, e, options) : "rest";
}

/** Places for new bell posts: inside the room, clear of the hunter, the master and each other. */
function bellSpots(w: World, e: Enemy, n: number): { x: number; y: number }[] {
  const p = w.player;
  const taken = bellsOf(w).map((b) => ({ x: b.x, y: b.y }));
  const out: { x: number; y: number }[] = [];
  for (let tries = 0; out.length < n && tries < 120; tries++) {
    // Kept off the room's edges, where the near wall or the corner panels could hide a post.
    const x = 330 + w.rng() * (ROOM.w - 660);
    const y = 290 + w.rng() * (ROOM.h - 520);
    if (Math.hypot(x - p.x, y - p.y) < C.bells.from) continue;
    if (Math.hypot(x - e.x, y - e.y) < e.radius + 120) continue;
    if ([...taken, ...out].some((o) => Math.hypot(o.x - x, o.y - y) < 200)) continue;
    out.push({ x, y });
  }
  return out;
}

/** Chimes landing in a line toward the hunter, half a beat apart, the first a beat from now. */
function procession(w: World, e: Enemy, toward: number, len: number): void {
  for (let i = 0; i < C.procession.count; i++) {
    const r = e.radius + 60 + i * C.procession.gap;
    zone(w, e, e.x + Math.cos(toward) * r, e.y + Math.sin(toward) * r, C.procession.radius, len * (1 + i * 0.5), e.dmg * C.procession.dmg);
  }
  e.state = "cast";
  e.t = len;
  sfx(w, "chime");
}

/** Play one beat of the pattern in hand. */
function play(w: World, e: Enemy, m: Hiero, at: number): void {
  const p = w.player;
  const len = m.len;
  const toward = Math.atan2(p.y - e.y, p.x - e.x);
  const toll = (big: boolean) => {
    const t = big ? C.toll : C.triple;
    ring(w, e.x, e.y, e.dmg * t.dmg, t.speed, t.maxR, e.radius + 12, len);
    e.state = "cast";
    e.t = len * 0.8;
    sfx(w, big ? "chime" : "shot");
  };
  switch (m.pattern) {
    case "toll1":
      if (at === 0) toll(true);
      break;
    case "toll2":
      if (at === 0 || at === 2) toll(true);
      break;
    case "toll3":
      if (at <= 2) toll(false);
      break;
    case "procession":
      if (at === 0) procession(w, e, toward, len);
      break;
    case "chorus":
      if (at === 0) toll(true);
      else if (at === 2) procession(w, e, toward, len);
      break;
    case "hymn":
      if (at === 0 || (at === 2 && e.stage >= 1)) {
        const n = C.hymn.count;
        const turn = at === 2 ? C.hymn.spread / n / 2 : 0;
        const before = w.projectiles.length;
        for (let i = 0; i < n; i++) {
          const a = toward + turn + (i / (n - 1) - 0.5) * C.hymn.spread;
          // Hung a little way out from it, spread along the fan, so each note's line reads.
          bolt(w, e.x + Math.cos(a) * (e.radius + 46), e.y + Math.sin(a) * (e.radius + 46), a, C.hymn.speed, e.dmg * C.hymn.dmg, { look: "orb", wait: len * 2 });
        }
        m.notes.push(...w.projectiles.slice(before));
        e.state = "cast";
        e.t = len;
        sfx(w, "shot");
      }
      break;
    case "censer":
      if (at === 0) {
        zone(w, e, e.x, e.y, C.censer.radius, len * 2, e.dmg * C.censer.dmg);
        // From the second stage the swing sends a ring on after it.
        if (e.stage >= 1) ring(w, e.x, e.y, e.dmg * C.triple.dmg, C.triple.speed, C.triple.maxR, C.censer.radius, len * 2);
        e.state = "windup";
        e.t = len * 2;
        sfx(w, "swing");
      }
      break;
    case "peal":
      if (at === 0) {
        const n = Math.min(C.bells.count[e.stage], C.bells.max - bellsOf(w).length);
        for (const at of bellSpots(w, e, n)) {
          const b = spawnEnemy(w, "bell", at.x, at.y);
          b.t = len;
          b.tx = at.x;
          b.ty = at.y;
          w.spawnQueue.push(b);
          burst(w, at.x, at.y, "#ffd060", 12, 160);
        }
        e.state = "cast";
        e.t = len * 1.5;
        floatText(w, e.x, e.y - 50, "PEAL", "#ffd060", true);
        sfx(w, "phase");
        if (crowded(w)) w.bossLull = MULTI.lull;
      }
      break;
    case "great":
      if (at === 0) {
        // Kept off the walls, so the whole circle is on the floor in view; a hunter at the wall is still under it.
        const x = clamp(p.x, C.great.radius * 0.7, ROOM.w - C.great.radius * 0.7);
        const y = clamp(p.y, C.great.radius * 0.7, ROOM.h - C.great.radius * 0.7);
        const t = len * C.measure;
        m.drop = { x, y, t, total: t };
        zone(w, e, x, y, C.great.radius, t, e.dmg * C.great.dmg);
        e.state = "cast";
        e.t = len * 2;
        floatText(w, e.x, e.y - 50, "GREAT BELL", "#ffd060", true);
        sfx(w, "alarm");
      } else if (at === C.measure && m.drop) {
        // It lands on the downbeat; the ring it sends out waits one beat more.
        ring(w, m.drop.x, m.drop.y, e.dmg * C.great.ring, C.toll.speed, C.toll.maxR, C.great.radius * 0.6, len);
        w.shake = Math.max(w.shake, 12);
        m.drop = null;
        m.len = Math.max(C.fastest, m.len - C.quicken);
        if (crowded(w)) w.bossLull = MULTI.lull;
      }
      break;
    case "rest":
      break;
  }
}

/** One beat: bell posts ring on the third, and a pattern that has run its length gives way on the downbeat. */
function onBeat(w: World, e: Enemy, m: Hiero, dist: number): void {
  const inBar = m.beat % C.measure;
  if (inBar === 2) {
    for (const b of w.enemies) {
      if (b.kind !== "bell" || b.hp <= 0 || b.state === "recover") continue;
      ring(w, b.x, b.y, e.dmg * C.bells.dmg, C.bells.speed, C.bells.maxR, b.radius + 8, m.len);
      b.state = "cast";
      b.t = m.len * 0.9;
    }
  }
  if (inBar === 0 && m.at >= LENGTH[m.pattern]) {
    m.pattern = choose(w, e, m, dist);
    m.at = 0;
  }
  if (m.at < LENGTH[m.pattern]) {
    play(w, e, m, m.at);
    m.at += 1;
  }
}

export function stepHierophant(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  const m = mind(e);
  if (newStage(w, e, ["The measure quickens.", "It rings for the last time, and loudest."])) {
    m.len = C.beat[e.stage];
    m.drop = null;
    w.zones = w.zones.filter((z) => z.owner !== e);
    m.pattern = "rest";
    m.at = LENGTH.rest;
  }
  e.facing = Math.atan2(dy, dx);
  m.notes = m.notes.filter((s) => s.life > 0 && (s.wait ?? 0) > 0);
  if (m.drop) m.drop.t = Math.max(0, m.drop.t - dt);

  // A broken bell post throws its count: it loses its next measure.
  const bells = bellsOf(w).length;
  if (bells < m.bells) {
    m.discord = C.discord;
    floatText(w, e.x, e.y - 50, "DISCORD", "#ffd060", true);
  }
  m.bells = bells;

  if (e.state !== "idle") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
  }
  // It drifts while it rings, and walks to its distance while it rests.
  if (e.state === "idle" || e.state === "cast") {
    if (m.pattern === "rest") {
      const pace = dist > C.keep + 60 ? 1 : dist < C.keep - 60 ? -0.6 : 0;
      approach(e, dx, dy, dist, pace, dt);
    } else if (e.state === "idle" && dist > C.keep) approach(e, dx, dy, dist, 0.35, dt);
  }

  // The beat keeps time whatever it is doing.
  m.clock += dt;
  while (m.clock >= m.len) {
    m.clock -= m.len;
    onBeat(w, e, m, dist);
    m.beat += 1;
  }
}

/** A bell post: it stands where it was raised, rings when its master counts three, and sways after. */
export function stepBell(_w: World, e: Enemy, dt: number): void {
  e.kx = 0;
  e.ky = 0;
  if (e.tx || e.ty) {
    e.x = e.tx;
    e.y = e.ty;
  }
  if (e.state !== "idle") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
  }
}

/** Bell posts outlive nothing: with no Hierophant standing, they fall silent and break. */
export function stepHierophantHazards(w: World): void {
  if (!w.enemies.some((o) => o.kind === "bell" && o.hp > 0)) return;
  if (w.enemies.some((o) => o.kind === "hierophant" && o.hp > 0)) return;
  for (const b of w.enemies) {
    if (b.kind !== "bell" || b.hp <= 0) continue;
    b.hp = 0;
    burst(w, b.x, b.y, "#ffd060", 10, 180);
  }
}
