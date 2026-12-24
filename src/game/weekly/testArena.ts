import type { Controls } from "../../engine/input";
import { seeded } from "../../engine/rng";
import { STEP, type EnemyKind } from "../config";
import type { Enemy, World } from "../state";
import { createWorld, enterRush, step } from "../world";
import { MIN_WARN } from "./kit";

/**
 * A test bench for the arena-shaping masters (imported by their tests only):
 * bring masters into the weekly rush's arena, run the world, and watch every
 * hazard that appears for its warning.
 */

/** Controls that walk in a slow circle, or stand, and never press anything. */
export class Walker implements Controls {
  mouseX = 700;
  mouseY = 450;
  aimX = 700;
  aimY = 450;
  attackHeld = false;
  t = 0;
  constructor(public moving = true) {}
  axis() {
    if (!this.moving) return { x: 0, y: 0 };
    this.t += STEP;
    return { x: Math.cos(this.t * 0.7), y: Math.sin(this.t * 0.9) };
  }
  consume() {
    return false;
  }
}

/** A world in the weekly rush's arena with these masters on the field (and nothing else). */
export function arena(kinds: EnemyKind[], seed = 5): World {
  const w = createWorld(seeded(seed));
  w.today = 20808;
  w.profile.tips = false;
  enterRush(w, true);
  w.enemies = [];
  w.spawnQueue = [];
  w.rushPlan = [kinds, kinds];
  w.rushIdx = -1;
  w.towerRest = 0.01;
  run(w, 0.05, new Walker(false));
  w.notices.length = 0;
  return w;
}

/** The first master of this kind on the field. */
export function master(w: World, kind: EnemyKind): Enemy {
  const e = w.enemies.find((o) => o.kind === kind);
  if (!e) throw new Error(`no ${kind} on the field`);
  return e;
}

/** Problems found while watching: hazards that could hurt sooner than they warned. */
export interface Watch {
  unwarned: string[];
  nan: string[];
  /** The fewest seconds any new hazard warned before it could hurt. */
  shortest: number;
}

/**
 * Run the world for `seconds`, checking every zone, bar, ring and bolt on
 * the step it first appears: each must wait at least MIN_WARN before it can
 * hurt. Positions are checked for NaN every step.
 */
export function run(w: World, seconds: number, c: Controls = new Walker(), watch?: Watch, each?: (w: World) => void): void {
  const seen = new WeakSet<object>();
  const note = (o: object) => {
    const fresh = !seen.has(o);
    seen.add(o);
    return fresh;
  };
  for (const o of [...w.zones, ...w.bars, ...w.shockwaves, ...w.projectiles]) seen.add(o);
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(w, c, STEP);
    each?.(w);
    if (!watch) continue;
    // A hazard first seen here has already had one step of its warning taken off.
    const slack = MIN_WARN - STEP * 1.5;
    for (const z of w.zones) {
      if (!note(z)) continue;
      watch.shortest = Math.min(watch.shortest, z.t + STEP);
      if (z.t < slack) watch.unwarned.push(`zone ${z.t.toFixed(2)}`);
    }
    for (const b of w.bars) {
      if (!note(b)) continue;
      watch.shortest = Math.min(watch.shortest, b.t + STEP);
      if (b.t < slack) watch.unwarned.push(`bar ${b.t.toFixed(2)}`);
    }
    for (const s of w.shockwaves) {
      if (!note(s)) continue;
      watch.shortest = Math.min(watch.shortest, s.wait + STEP);
      if (s.wait < slack) watch.unwarned.push(`ring ${s.wait.toFixed(2)}`);
    }
    for (const s of w.projectiles) {
      if (!note(s) || s.mine) continue;
      watch.shortest = Math.min(watch.shortest, (s.wait ?? 0) + STEP);
      if ((s.wait ?? 0) < slack) watch.unwarned.push(`bolt ${(s.wait ?? 0).toFixed(2)}`);
    }
    for (const e of w.enemies) if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.hp)) watch.nan.push(e.kind);
    if (!Number.isFinite(w.player.x) || !Number.isFinite(w.player.y)) watch.nan.push("player");
  }
}

export function newWatch(): Watch {
  return { unwarned: [], nan: [], shortest: Infinity };
}

/** Set a master's health to a share of its most. */
export function hurtTo(e: Enemy, share: number): void {
  e.hp = Math.round(e.maxHp * share);
}
