import { clamp } from "../../engine/vec";
import { MULTI, ROOM, STEP, WEEKLY_BOSSES } from "../config";
import { burst, floatText, hurtPlayer, sfx, type Enemy, type Projectile, type World } from "../state";
import { approach, bar, bolt, newStage, pickMove, ring, zone, type Threat } from "./kit";

/**
 * The Storm Herald calls lightning where the hunter is going, not where they
 * are. Every strike is warned on the floor first:
 *
 * - Forecast: strikes one after another where the hunter will be in a moment.
 *   Change direction, or stop.
 * - Lightning rods: it plants rods, and arcs jump between them every few
 *   seconds along lines drawn first.
 * - Skyline: a line drawn from it through the hunter to the wall; it rides
 *   the bolt along it, and (later) strikes fall along the line behind it.
 * - Static: a fan of slow bolts that turn a little after the hunter.
 * - Thunderclap: close in, a circle round itself, and later a ring after.
 * - Eye of the storm (from the second stage): a calm circle drifts across the
 *   floor while everywhere else is struck, three times. Stay in it.
 * - Second storm (last stage): a cloud of its own drifts over the room and
 *   throws forecast strikes too.
 *
 * Its own memory is kept beside the enemy, never saved.
 */

const C = WEEKLY_BOSSES.herald;

export type HeraldMove = "forecast" | "rods" | "skyline" | "static" | "clap" | "eye";

const MOVES: HeraldMove[][] = [
  ["forecast", "rods", "skyline", "static"],
  ["forecast", "rods", "skyline", "static", "eye"],
  ["forecast", "rods", "skyline", "static", "eye"],
];

/** Moves that fill the room: with other masters up they wait their turn. */
const BIG: HeraldMove[] = ["rods", "eye"];

export interface Rod {
  x: number;
  y: number;
  /** Seconds before it burns out. */
  life: number;
}

export interface Eye {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds to the next strike outside it, and how long that warning is. */
  t: number;
  total: number;
  pulses: number;
}

export interface Storm {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
}

interface Herald {
  later: { t: number; act: () => void }[];
  rods: Rod[];
  /** Seconds to the next arc between the rods, and which way they are joined next. */
  chainT: number;
  chainN: number;
  eye: Eye | null;
  storm: Storm | null;
  /** Lightning still to fall where a strike was warned: drawn from the sky when it lands. */
  strikes: { x: number; y: number; t: number }[];
  /** Riding its own bolt across the room. */
  ride: { x0: number; y0: number; x1: number; y1: number; t: number } | null;
  /** The move it made last (the tests read it). */
  move: HeraldMove | null;
  /** Static bolts still hanging, so the view can draw where each will fly. */
  sparks: Projectile[];
}

const memory = new WeakMap<Enemy, Herald>();

function mind(e: Enemy): Herald {
  let m = memory.get(e);
  if (!m) {
    m = { later: [], rods: [], chainT: 0, chainN: 0, eye: null, storm: null, strikes: [], ride: null, move: null, sparks: [] };
    memory.set(e, m);
  }
  return m;
}

/** What the view needs: rods, the eye, the second storm. */
export function heraldView(e: Enemy): { rods: readonly Rod[]; eye: Eye | null; storm: Storm | null; move: HeraldMove | null; sparks: readonly Projectile[] } {
  const m = mind(e);
  return { rods: m.rods, eye: m.eye, storm: m.storm, move: m.move, sparks: m.sparks };
}

const crowded = (w: World) => w.enemies.filter((o) => o.boss && o.hp > 0).length > 1;

/** A warned strike from the sky: a zone, and the lightning drawn as it lands. */
function strike(w: World, e: Enemy, m: Herald, x: number, y: number, radius: number, warn: number, dmg: number): void {
  const at = { x: clamp(x, 40, ROOM.w - 40), y: clamp(y, 40, ROOM.h - 40) };
  zone(w, e, at.x, at.y, radius, warn, dmg);
  m.strikes.push({ x: at.x, y: at.y, t: Math.max(warn, 0.45) });
}

/** Where the hunter will be `lead` seconds from now if they keep going, never too far ahead. */
function ahead(w: World, lead: number): { x: number; y: number } {
  const p = w.player;
  let vx = ((p.x - (p.px ?? p.x)) / STEP) * lead;
  let vy = ((p.y - (p.py ?? p.y)) / STEP) * lead;
  const d = Math.hypot(vx, vy);
  if (d > C.forecast.maxLead) {
    vx *= C.forecast.maxLead / d;
    vy *= C.forecast.maxLead / d;
  }
  return { x: p.x + vx, y: p.y + vy };
}

/** Spots for rods: inside the room, clear of the hunter and of each other. */
function rodSpots(w: World, m: Herald, n: number): { x: number; y: number }[] {
  const p = w.player;
  const out: { x: number; y: number }[] = [];
  for (let tries = 0; out.length < n && tries < 150; tries++) {
    const x = 120 + w.rng() * (ROOM.w - 240);
    const y = 110 + w.rng() * (ROOM.h - 220);
    if (Math.hypot(x - p.x, y - p.y) < 150) continue;
    if ([...m.rods, ...out].some((o) => Math.hypot(o.x - x, o.y - y) < 230)) continue;
    out.push({ x, y });
  }
  return out;
}

/** Arcs between the rods: round the ring of them, or out from one to all the others, by turns. */
function chain(w: World, e: Enemy, m: Herald): void {
  const R = C.rods;
  const rods = m.rods;
  if (rods.length < 2) return;
  const pairs: [Rod, Rod][] = [];
  if (m.chainN % 2 === 0 || rods.length < 3) {
    for (let i = 0; i < rods.length; i++) {
      if (rods.length === 2 && i === 1) break;
      pairs.push([rods[i], rods[(i + 1) % rods.length]]);
    }
  } else {
    const hub = rods[Math.floor(m.chainN / 2) % rods.length];
    for (const r of rods) if (r !== hub) pairs.push([hub, r]);
  }
  m.chainN += 1;
  for (const [a, b] of pairs) {
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    bar(w, (a.x + b.x) / 2, (a.y + b.y) / 2, Math.atan2(b.y - a.y, b.x - a.x), len, R.width, R.warn, e.dmg * R.dmg);
  }
  sfx(w, "chain");
}

/** Where a ray from (x, y) along `a` meets the room, kept a little inside the walls. */
function toWall(x: number, y: number, a: number): { x: number; y: number } {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const tx = dx > 0 ? (ROOM.w - 50 - x) / dx : dx < 0 ? (50 - x) / dx : Infinity;
  const ty = dy > 0 ? (ROOM.h - 50 - y) / dy : dy < 0 ? (50 - y) / dy : Infinity;
  const t = Math.max(0, Math.min(tx, ty));
  return { x: x + dx * t, y: y + dy * t };
}

/** Carry out a move; returns how long it keeps the floor busy, in seconds. */
function perform(w: World, e: Enemy, m: Herald, move: HeraldMove): number {
  const p = w.player;
  if (move === "forecast") {
    const F = C.forecast;
    const n = F.count[e.stage];
    for (let i = 0; i < n; i++) {
      const fire = () => {
        const at = ahead(w, F.lead);
        strike(w, e, m, at.x, at.y, F.radius, F.warn, e.dmg * F.dmg);
      };
      if (i === 0) fire();
      else m.later.push({ t: i * F.gap, act: fire });
    }
    e.state = "cast";
    e.t = 0.5;
    sfx(w, "chain");
    return (n - 1) * F.gap + F.warn;
  }
  if (move === "rods") {
    const R = C.rods;
    const n = R.count[e.stage];
    // Room for the new ones: the oldest burn out first.
    while (m.rods.length + n > R.max) m.rods.shift();
    for (const at of rodSpots(w, m, n)) {
      m.rods.push({ x: at.x, y: at.y, life: R.life });
      burst(w, at.x, at.y, "#9fd0ff", 10, 160);
    }
    m.chainT = 1.1;
    e.state = "cast";
    e.t = 0.8;
    floatText(w, e.x, e.y - 50, "LIGHTNING RODS", "#9fd0ff", true);
    sfx(w, "phase");
    return 1.1 + R.warn;
  }
  if (move === "skyline") {
    const S = C.skyline;
    const a = Math.atan2(p.y - e.y, p.x - e.x);
    const end = toWall(e.x, e.y, a);
    const len = Math.hypot(end.x - e.x, end.y - e.y);
    const t = S.warn;
    bar(w, (e.x + end.x) / 2, (e.y + end.y) / 2, a, len, S.width, t, e.dmg * S.dmg);
    const from = { x: e.x, y: e.y };
    m.later.push({
      t,
      act: () => {
        m.ride = { x0: from.x, y0: from.y, x1: end.x, y1: end.y, t: 0 };
        sfx(w, "blast");
        // Later on, strikes fall along the line behind it.
        if (e.stage < 1) return;
        for (let i = 1; i <= S.after; i++) {
          const k = i / (S.after + 1);
          strike(w, e, m, from.x + (end.x - from.x) * k, from.y + (end.y - from.y) * k, S.afterR, S.afterWarn + i * 0.1, e.dmg * C.forecast.dmg);
        }
      },
    });
    e.state = "windup";
    e.t = t;
    e.dirX = Math.cos(a);
    e.dirY = Math.sin(a);
    floatText(w, e.x, e.y - 50, "SKYLINE", "#9fd0ff", true);
    return t + (e.stage >= 1 ? S.afterWarn + S.after * 0.1 : 0.3);
  }
  if (move === "static") {
    const S = C.stat;
    const toward = Math.atan2(p.y - e.y, p.x - e.x);
    const before = w.projectiles.length;
    for (let i = 0; i < S.count; i++) {
      const a = toward + (i / (S.count - 1) - 0.5) * S.spread;
      bolt(w, e.x + Math.cos(a) * (e.radius + 30), e.y + Math.sin(a) * (e.radius + 30), a, S.speed, e.dmg * S.dmg, { look: "bolt", wait: 0.55, home: S.home });
    }
    m.sparks.push(...w.projectiles.slice(before));
    e.state = "cast";
    e.t = 0.55;
    sfx(w, "shot");
    return 0.8;
  }
  if (move === "clap") {
    const K = C.clap;
    zone(w, e, e.x, e.y, K.radius, K.warn, e.dmg * K.dmg);
    if (e.stage >= 1) ring(w, e.x, e.y, e.dmg * K.dmg * 0.6, 340, 520, K.radius, K.warn + 0.5);
    e.state = "windup";
    e.t = K.warn;
    sfx(w, "quake");
    return K.warn;
  }
  // The eye of the storm: a calm circle that drifts; everywhere else is struck.
  const E = C.eye;
  const a = w.rng() * Math.PI * 2;
  m.eye = {
    x: clamp(p.x, E.radius + 50, ROOM.w - E.radius - 50),
    y: clamp(p.y, E.radius + 50, ROOM.h - E.radius - 50),
    vx: Math.cos(a) * E.drift,
    vy: Math.sin(a) * E.drift,
    t: E.first,
    total: E.first,
    pulses: E.pulses,
  };
  e.state = "cast";
  e.t = E.first;
  floatText(w, e.x, e.y - 50, "EYE OF THE STORM", "#9fd0ff", true);
  sfx(w, "alarm");
  return E.first + (E.pulses - 1) * E.gap;
}

/** The eye drifts, bouncing off the walls; each pulse strikes everything outside it. */
function stepEye(w: World, e: Enemy, m: Herald, dt: number): void {
  const E = C.eye;
  const eye = m.eye;
  if (!eye) return;
  eye.x += eye.vx * dt;
  eye.y += eye.vy * dt;
  const lo = E.radius + 40;
  if (eye.x < lo || eye.x > ROOM.w - lo) eye.vx = -eye.vx;
  if (eye.y < lo || eye.y > ROOM.h - lo) eye.vy = -eye.vy;
  eye.x = clamp(eye.x, lo, ROOM.w - lo);
  eye.y = clamp(eye.y, lo, ROOM.h - lo);
  eye.t -= dt;
  if (eye.t > 0) return;
  const p = w.player;
  if (Math.hypot(p.x - eye.x, p.y - eye.y) > E.radius) hurtPlayer(w, e.dmg * E.dmg);
  // Lightning everywhere but the eye, drawn only (the blow is the one above).
  for (let i = 0; i < 9; i++) {
    const x = 60 + w.rng() * (ROOM.w - 120);
    const y = 60 + w.rng() * (ROOM.h - 120);
    if (Math.hypot(x - eye.x, y - eye.y) < E.radius + 40) continue;
    w.fx.push({ kind: "column", x, y, radius: 16, t: 0.3, total: 0.3, color: "#bfe0ff" });
  }
  w.shake = Math.max(w.shake, 8);
  sfx(w, "blast");
  eye.pulses -= 1;
  eye.t = E.gap;
  eye.total = E.gap;
  if (eye.pulses <= 0) m.eye = null;
}

/** The second storm drifts and throws strikes where the hunter is heading. */
function stepStorm(w: World, e: Enemy, m: Herald, dt: number): void {
  const S = C.storm;
  const st = m.storm;
  if (!st) return;
  st.x += st.vx * dt;
  st.y += st.vy * dt;
  if (st.x < 120 || st.x > ROOM.w - 120) st.vx = -st.vx;
  if (st.y < 120 || st.y > ROOM.h - 120) st.vy = -st.vy;
  st.x = clamp(st.x, 120, ROOM.w - 120);
  st.y = clamp(st.y, 120, ROOM.h - 120);
  st.t -= dt;
  // It waits while the eye is open: one storm at a time is enough to watch.
  if (st.t > 0 || m.eye) return;
  st.t = S.every;
  const at = ahead(w, C.forecast.lead);
  strike(w, e, m, at.x, at.y, S.radius, S.warn, e.dmg * S.dmg);
}

export function stepHerald(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  const m = mind(e);
  if (newStage(w, e, ["The sky answers it now.", "A second storm gathers."])) {
    w.zones = w.zones.filter((z) => z.owner !== e);
    m.strikes = [];
    m.later = [];
    m.eye = null;
    m.ride = null;
    if (e.stage >= 2 && !m.storm) {
      const x = e.x < ROOM.w / 2 ? ROOM.w - 200 : 200;
      m.storm = { x, y: ROOM.h / 2, vx: C.storm.drift * (x > ROOM.w / 2 ? -1 : 1), vy: C.storm.drift * 0.6, t: C.storm.every + 1.5 };
    }
  }
  e.facing = Math.atan2(dy, dx);

  for (const l of m.later) {
    l.t -= dt;
    if (l.t <= 0) l.act();
  }
  m.later = m.later.filter((l) => l.t > 0);
  m.sparks = m.sparks.filter((s) => s.life > 0 && (s.wait ?? 0) > 0);
  for (const s of m.strikes) {
    s.t -= dt;
    if (s.t <= 0) w.fx.push({ kind: "column", x: s.x, y: s.y, radius: 18, t: 0.3, total: 0.3, color: "#bfe0ff" });
  }
  m.strikes = m.strikes.filter((s) => s.t > 0);
  for (const r of m.rods) r.life -= dt;
  m.rods = m.rods.filter((r) => r.life > 0);
  if (m.rods.length >= 2) {
    m.chainT -= dt;
    if (m.chainT <= 0) {
      m.chainT = C.rods.every;
      chain(w, e, m);
    }
  }
  stepEye(w, e, m, dt);
  stepStorm(w, e, m, dt);

  if (m.ride) {
    // It crosses the room along its own bolt in a blink, then stands where it ended.
    m.ride.t += dt / 0.16;
    const k = Math.min(1, m.ride.t);
    e.x = m.ride.x0 + (m.ride.x1 - m.ride.x0) * k;
    e.y = m.ride.y0 + (m.ride.y1 - m.ride.y0) * k;
    e.state = "charge";
    if (k >= 1) {
      m.ride = null;
      e.state = "recover";
      e.t = 0.5;
    }
    return;
  }

  if (e.state !== "idle") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    if (e.state === "recover" || e.state === "windup") return;
  }
  const pace = dist > C.keep + 80 ? 1 : dist < C.keep - 80 ? -0.7 : 0;
  approach(e, dx, dy, dist, pace, dt);

  if (e.cd > 0 || m.eye) return;
  let move: HeraldMove;
  if (dist < C.clap.reach && w.rng() < 0.55) move = "clap";
  else {
    const options = MOVES[e.stage].filter((mv) => w.bossLull <= 0 || !BIG.includes(mv));
    move = pickMove(w, e, options);
  }
  m.move = move;
  const busy = perform(w, e, m, move);
  e.cd = busy * 0.5 + C.every[e.stage];
  if (BIG.includes(move) && crowded(w)) w.bossLull = Math.max(MULTI.lull, busy);
}

/** The eye as the bot sees it: the one place to be when the storm strikes. */
export function heraldThreats(w: World, out: Threat[]): void {
  for (const e of w.enemies) {
    if (e.kind !== "herald" || e.hp <= 0) continue;
    const eye = memory.get(e)?.eye;
    if (eye) out.push({ x: eye.x + eye.vx * 0.4, y: eye.y + eye.vy * 0.4, r: C.eye.radius, refuge: true });
  }
}
