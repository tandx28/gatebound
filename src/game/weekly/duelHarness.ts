import type { Controls } from "../../engine/input";
import { seeded } from "../../engine/rng";
import { STEP, type EnemyKind } from "../config";
import { applyLoadout, Bot, squadFor } from "../balance/bot";
import type { Enemy, World } from "../state";
import { createWorld, enterRush, step } from "../world";
import { MIN_WARN } from "./kit";

/**
 * A test bench for the weekly duellists and deceivers (Vesk, the Eclipse
 * Twins, the Mirror Choir): a weekly-rush arena holding only the masters
 * asked for, a level-58 hunter played by the balance bot, and a watcher that
 * checks every damaging thing gave its warning. Used by their test files and
 * their balance measurements only.
 */

/** A Monday the tests treat as today. */
export const MONDAY = 20808;

export class StillHands implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 700;
  aimY = 450;
  attackHeld = false;
  axis() {
    return { x: 0, y: 0 };
  }
  consume() {
    return false;
  }
}

/** A weekly-rush arena with just these masters, brought on through the rush's own round start. */
export function arena(kinds: EnemyKind[], seed = 7, hunter = false): World {
  const w = createWorld(seeded(seed));
  w.today = MONDAY;
  w.profile.tips = false;
  if (hunter) applyLoadout(w, { level: 58, build: { str: 0.45, vit: 0.35, agi: 0.2 }, gear: ["nightglass", "bastion_plate"], potions: 3, echoes: squadFor("S", 58) });
  enterRush(w, true);
  w.enemies = [];
  w.spawnQueue = [];
  w.rushPlan = [kinds];
  w.rushIdx = -1;
  w.towerRest = 0.01;
  step(w, new StillHands(), STEP);
  step(w, new StillHands(), STEP);
  return w;
}

/** What the watcher found wrong, if anything; empty when every blow was warned. */
export interface Watch {
  problems: string[];
  /** Every `kind:state` (and cone kind) a master was seen in. */
  seen: Set<string>;
  /** Player damage taken, total. */
  taken: number;
}

/**
 * Run the world for `seconds` with these hands, checking each step that
 * every new zone, ring, band and bolt waits at least MIN_WARN before it can
 * hurt, that every cone and lunge wind-up lasted at least MIN_WARN, and that
 * no master's position is ever NaN. `each` runs before every step.
 */
export function watch(w: World, seconds: number, hands: Controls & { update?: (w: World, dt: number) => void }, each?: (w: World, t: number) => void, out: Watch = { problems: [], seen: new Set(), taken: 0 }): Watch {
  const known = new WeakSet<object>();
  const wind = new Map<Enemy, { state: string; since: number; t: number }>();
  const note = (msg: string) => {
    if (out.problems.length < 20) out.problems.push(msg);
  };
  let t = 0;
  for (let i = 0; i < Math.round(seconds / STEP) && w.mode === "gate"; i++) {
    each?.(w, t);
    hands.update?.(w, STEP);
    const before = w.player.hp;
    step(w, hands, STEP);
    t += STEP;
    if (w.player.hp < before) out.taken += before - w.player.hp;
    for (const z of w.zones) if (!known.has(z)) {
      known.add(z);
      if (z.total < MIN_WARN - 1e-9) note(`zone warned only ${z.total}`);
    }
    for (const b of w.bars) if (!known.has(b)) {
      known.add(b);
      if (b.total < MIN_WARN - 1e-9) note(`bar warned only ${b.total}`);
    }
    for (const s of w.shockwaves) if (!known.has(s)) {
      known.add(s);
      // A ring found already moving was made with a wait no longer than one step: too short.
      if (s.wait < MIN_WARN - STEP * 2 && s.r <= 60) note(`ring warned only ${s.wait}`);
    }
    for (const s of w.projectiles) if (!known.has(s)) {
      known.add(s);
      if ((s.wait ?? 0) < MIN_WARN - STEP * 2) note(`bolt warned only ${s.wait}`);
    }
    for (const e of [...w.enemies, ...w.spawnQueue]) {
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.hp)) note(`${e.kind} has a bad number: ${e.x}, ${e.y}, ${e.hp}`);
      out.seen.add(`${e.kind}:${e.role ?? ""}${e.state}`);
      const prev = wind.get(e);
      const winding = e.state === "windup" || e.state === "dwind";
      if (winding) {
        // A fresh wind-up: the state just began, or its timer was wound back up.
        if (prev && prev.state === e.state && e.t > prev.t + 1e-6 && t - prev.since < MIN_WARN - STEP * 2) note(`${e.kind} ${prev.state} lasted only ${(t - prev.since).toFixed(3)} s`);
        if (!prev || prev.state !== e.state || e.t > prev.t + 1e-6) wind.set(e, { state: e.state, since: t, t: e.t });
        else prev.t = e.t;
      } else if (prev) {
        if (t - prev.since < MIN_WARN - STEP * 2 && e.state !== "recover") note(`${e.kind} ${prev.state} lasted only ${(t - prev.since).toFixed(3)} s`);
        wind.delete(e);
      }
    }
  }
  return out;
}

/** A bot-played fight: the level-58 hunter against these masters for `seconds`. */
export function botFight(w: World, seconds: number, each?: (w: World, t: number) => void, reaction = 0.12): Watch {
  return watch(w, seconds, new Bot(reaction), each);
}

/** Set every master of these kinds to a share of its health, to reach a stage. */
export function hurtTo(w: World, kinds: EnemyKind[], share: number): void {
  for (const e of w.enemies) if (kinds.includes(e.kind) && e.boss) e.hp = Math.min(e.hp, Math.round(e.maxHp * share));
}
