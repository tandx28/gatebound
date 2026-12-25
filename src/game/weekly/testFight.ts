import type { Controls } from "../../engine/input";
import { seeded } from "../../engine/rng";
import { ROOM, STEP, type EnemyKind } from "../config";
import { spawnEnemy } from "../enemies";
import type { Bar, Enemy, Projectile, Shockwave, World, Zone } from "../state";
import { createWorld, enterRush, step } from "../world";
import { applyLoadout, Bot, spendPoints, squadFor, type Loadout } from "../balance/bot";
import { MIN_WARN } from "./kit";

/**
 * A test bench for the weekly masters (only tests import it): a level-60
 * hunter in the weekly rush's arena facing the given masters, a stand-still
 * pair of hands, and a watch over every hazard that appears, to prove none
 * can hurt on the step it is made.
 */

export class StillHands implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = ROOM.w / 2;
  aimY = ROOM.h / 2;
  attackHeld = false;
  move = { x: 0, y: 0 };
  axis() {
    return this.move;
  }
  consume() {
    return false;
  }
}

/** The rush's arena with these masters in it, awake, and a level-60 hunter at the bottom middle. */
export function arena(kinds: EnemyKind[], seed = 1): World {
  const w = createWorld(seeded(seed));
  w.profile.tips = false;
  applyLoadout(w, { level: 60, build: { str: 0.45, vit: 0.35, agi: 0.2 }, gear: ["nightglass", "bastion_plate"], potions: 3 });
  enterRush(w, true);
  w.enemies = [];
  w.spawnQueue = [];
  w.rushPlan = [kinds];
  kinds.forEach((k, i) => {
    const e = spawnEnemy(w, k, ROOM.w / 2 + (i - (kinds.length - 1) / 2) * 300, 240);
    e.state = "idle";
    e.t = 0;
    w.enemies.push(e);
  });
  w.player.x = ROOM.w / 2;
  w.player.y = ROOM.h - 160;
  w.sting = null;
  return w;
}

/** Every master of a kind on the field. */
export const masters = (w: World, kind: EnemyKind): Enemy[] => w.enemies.filter((e) => e.kind === kind);

/**
 * Watches hazards as they appear. Each new zone, bar, waiting ring and enemy
 * bolt must give at least MIN_WARN of warning; `bad` lists any that did not.
 */
export class Watch {
  private seen = new WeakSet<object>();
  bad: string[] = [];
  counts = { zones: 0, bars: 0, rings: 0, bolts: 0 };

  look(w: World): void {
    for (const z of w.zones) this.note(z, "zones", (z as Zone).t >= MIN_WARN - 1e-6, () => `zone t=${z.t}`);
    for (const b of w.bars) this.note(b, "bars", (b as Bar).t >= MIN_WARN - 1e-6, () => `bar t=${b.t}`);
    for (const s of w.shockwaves) this.note(s, "rings", (s as Shockwave).wait >= MIN_WARN - 1e-6, () => `ring wait=${s.wait}`);
    for (const s of w.projectiles) this.note(s, "bolts", ((s as Projectile).wait ?? 0) >= MIN_WARN - 1e-6, () => `bolt wait=${s.wait}`);
  }

  private note(o: object, kind: keyof Watch["counts"], ok: boolean, why: () => string): void {
    if (this.seen.has(o)) return;
    this.seen.add(o);
    this.counts[kind] += 1;
    if (!ok) this.bad.push(why());
  }
}

/** Run the world for `seconds`, watching every step; `each` runs before each step. */
export function run(w: World, seconds: number, opts: { hands?: StillHands; watch?: Watch; each?: (w: World) => void } = {}): void {
  const hands = opts.hands ?? new StillHands();
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    opts.each?.(w);
    step(w, hands, STEP);
    opts.watch?.look(w);
    w.sounds.length = 0;
    w.notices.length = 0;
    if (w.mode !== "gate") return;
  }
}

/** Keep the hunter alive and the master's health at a share, so a stage can be held and watched. */
export function holdAt(w: World, kind: EnemyKind, share: number): (w: World) => void {
  return () => {
    w.player.hp = w.player.d.maxHp;
    for (const e of masters(w, kind)) e.hp = Math.max(1, Math.round(e.maxHp * share));
  };
}

/** Every position on the field is a real number. */
export function allFinite(w: World): boolean {
  const things = [w.player, ...w.enemies, ...w.projectiles, ...w.zones, ...w.bars, ...w.shockwaves];
  return things.every((t) => Number.isFinite(t.x) && Number.isFinite(t.y));
}

/** One bot-played fight against these masters in the rush's arena. */
export function playMasters(kinds: EnemyKind[], level: number, reaction: number, seed: number, limit = 300, viaRush = false): { won: boolean; seconds: number; hpLeft: number; potions: number } {
  const w = createWorld(seeded(seed));
  w.profile.tips = false;
  const load: Loadout = { level, build: { str: 0.45, vit: 0.35, agi: 0.2 }, gear: ["nightglass", "bastion_plate"], potions: 3, echoes: squadFor("S", level) };
  applyLoadout(w, load);
  enterRush(w, true);
  w.enemies = [];
  w.spawnQueue = [];
  w.rushPlan = [kinds];
  // Through the rush's own round start: shared rounds are weakened as in play, and the Twins come as a pair.
  if (viaRush) {
    w.rushIdx = -1;
    w.towerRest = STEP;
  }
  if (!viaRush) kinds.forEach((k, i) => {
    const e = spawnEnemy(w, k, ROOM.w / 2 + (i - (kinds.length - 1) / 2) * 300, 220);
    e.t = 0.8;
    w.enemies.push(e);
  });
  w.sting = null;
  const bot = new Bot(reaction);
  let t = 0;
  while (w.mode === "gate" && t < limit) {
    bot.update(w, STEP);
    step(w, bot, STEP);
    t += STEP;
    spendPoints(w, load.build);
    w.sounds.length = 0;
    w.notices.length = 0;
    if (w.enemies.length === 0 && w.spawnQueue.length === 0 && w.towerRest <= 0) break;
  }
  return { won: w.enemies.length === 0 && w.mode !== "dead", seconds: t, hpLeft: w.player.hp, potions: 3 - w.profile.potions };
}
