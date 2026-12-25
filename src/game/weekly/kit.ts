import { clamp, norm } from "../../engine/vec";
import { KINDS, RING_WARNING, ROOM } from "../config";
import { bossStage } from "../bosses";
import { burst, sfx, type Enemy, type Projectile, type ShotLook, type World } from "../state";

/**
 * Shared moves for the weekly rush's masters. Every damaging thing here is
 * warned of before it can hurt: a zone shows its circle for `warn` seconds,
 * a ring waits under a warning, a bolt hangs still first, a bar is drawn
 * before it falls. A master's own file decides when and where; this file
 * keeps the telegraph rules in one place.
 */

/** The shortest warning any weekly master may give, in seconds. */
export const MIN_WARN = 0.45;

const inRoom = (x: number, y: number) => ({ x: clamp(x, 40, ROOM.w - 40), y: clamp(y, 40, ROOM.h - 40) });

/** A circle on the floor that goes off after `warn` seconds; cancelled if the master dies first. */
export function zone(w: World, e: Enemy, x: number, y: number, radius: number, warn: number, damage: number, patch?: number): void {
  const at = inRoom(x, y);
  const t = Math.max(MIN_WARN, warn);
  w.zones.push({ x: at.x, y: at.y, radius, t, total: t, damage, owner: e, patch });
}

/** An expanding ring from (x, y) that must be dashed through or outrun. */
export function ring(w: World, x: number, y: number, damage: number, speed = 300, maxR = 640, startR = 40, wait = RING_WARNING): void {
  w.shockwaves.push({ x, y, wait: Math.max(MIN_WARN, wait), r: startR, speed, maxR, damage, hit: false });
}

/** A straight band across the floor, drawn first and landing once after `warn` seconds. */
export function bar(w: World, x: number, y: number, angle: number, len: number, width: number, warn: number, damage: number): void {
  const t = Math.max(MIN_WARN, warn);
  w.bars.push({ x, y, angle, len, width, t, total: t, damage });
}

/** A bolt that hangs harmless for `wait` seconds under a ring, then flies. */
export function bolt(w: World, x: number, y: number, angle: number, speed: number, damage: number, opts: { look?: ShotLook; radius?: number; wait?: number; home?: number; life?: number } = {}): void {
  const wait = Math.max(MIN_WARN, opts.wait ?? RING_WARNING);
  const shot: Projectile = { x, y, radius: opts.radius ?? 9, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, damage, life: (opts.life ?? 4) + wait, wait, look: opts.look, home: opts.home };
  w.projectiles.push(shot);
}

/** A ring of `n` bolts from the master, turned by `turn`, with one warning ring drawn round it. */
export function volley(w: World, e: Enemy, n: number, speed: number, damage: number, turn = 0, look?: ShotLook): void {
  for (let i = 0; i < n; i++) bolt(w, e.x, e.y, turn + (i / n) * Math.PI * 2, speed, damage, { look });
  w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 50, t: RING_WARNING, total: RING_WARNING, color: "#ff5a60" });
}

/** Walk toward (or, with a negative pace, away from) the hunter at the master's speed times `pace`. */
export function approach(e: Enemy, dx: number, dy: number, dist: number, pace: number, dt: number): void {
  if (dist <= 0) return;
  const speed = KINDS[e.kind].speed * pace;
  e.x += (dx / dist) * speed * dt;
  e.y += (dy / dist) * speed * dt;
  e.dirX = dx / dist;
  e.dirY = dy / dist;
}

/**
 * Note a new stage, once. A master entering a new stage throws the hunter
 * clear, harmlessly, before its new moves begin (a design rule), and says so.
 * Returns true on the step the stage changes. `stage` defaults to the master's
 * own health; a master that shares a stage with another (the Eclipse Twins)
 * passes the shared one.
 */
export function newStage(w: World, e: Enemy, lines: [string, string], stage = bossStage(w, e)): boolean {
  if (stage <= e.stage) return false;
  e.stage = stage;
  const p = w.player;
  const k = norm(p.x - e.x, p.y - e.y);
  p.kx = (k.x || 1) * 900;
  p.ky = k.y * 900;
  e.state = "recover";
  e.t = 1.4;
  e.cd = Math.max(e.cd, 1.6);
  w.notices.push({ title: KINDS[e.kind].name.toUpperCase(), body: lines[stage - 1], life: 3 });
  w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 140, t: 0.6, total: 0.6, color: "#ff3355" });
  burst(w, e.x, e.y, "#ff3355", 24, 320);
  sfx(w, "phase");
  return true;
}

/** Pick one of `options` with the game's dice, never the one used last (kept in e.n). */
export function pickMove<T extends string>(w: World, e: Enemy, options: T[]): T {
  const fresh = options.filter((_, i) => i !== e.n);
  const pool = fresh.length > 0 ? fresh : options;
  const choice = pool[Math.floor(w.rng() * pool.length)];
  e.n = options.indexOf(choice);
  return choice;
}

/**
 * A master's own hazard as the scripted player (balance/bot.ts) must see it,
 * when it is not a zone, ring, bar or bolt: a circle to keep out of, or, with
 * `refuge`, the one circle to be inside when the blow falls.
 */
export interface Threat {
  x: number;
  y: number;
  r: number;
  refuge?: boolean;
}

/** One entry per master whose hazards the bot cannot see otherwise (weekly/index.ts). */
export const THREATS: ((w: World, out: Threat[]) => void)[] = [];

/** Every weekly master's own hazards in force now, for the bot. */
export function threatsOf(w: World): Threat[] {
  const out: Threat[] = [];
  for (const f of THREATS) f(w, out);
  return out;
}
