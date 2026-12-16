import { clamp } from "../engine/vec";
import { AFFIX, ELITE, KINDS, RANKS, ROOM } from "./config";
import { spawnEnemy } from "./enemies";
import { rollDrop } from "./items";
import { found } from "./profile";
import { insidePillar } from "./rooms";
import { burst, floatText, sfx, type Enemy, type World } from "./state";

/**
 * Elite affixes. An elite is an ordinary enemy made tougher, with one or two
 * of these; each changes how it must be fought, and each is shown in the view
 * (a coloured ring) and in the name over its head. Every damaging act is
 * warned on the ground first: thorns as a ring that fills before the spikes,
 * a teleport as a mark where it will appear, a summons as a ring round the
 * caller.
 */

export type AffixId = "shielded" | "vampiric" | "splitting" | "hasting" | "frost" | "thorns" | "teleport" | "summoner";

export const AFFIXES: Record<AffixId, { name: string; color: string; about: string }> = {
  shielded: { name: "Shielded", color: "#7fd0ff", about: "a ward soaks blows until it breaks" },
  vampiric: { name: "Vampiric", color: "#ff3a5a", about: "mends itself while close to you" },
  splitting: { name: "Splitting", color: "#c8e060", about: "breaks into two when it dies" },
  hasting: { name: "Hasting", color: "#ffb040", about: "others near it move faster" },
  frost: { name: "Frostbound", color: "#bfe8ff", about: "leaves slowing frost behind it" },
  thorns: { name: "Thorned", color: "#6dff9c", about: "spikes burst round it after a warning" },
  teleport: { name: "Shifting", color: "#c58bff", about: "marks a spot near you, then appears there" },
  summoner: { name: "Caller", color: "#b9a4ff", about: "calls lesser enemies to its side" },
};
export const AFFIX_IDS = Object.keys(AFFIXES) as AffixId[];

/** Seconds before an affix first acts, so a fresh elite never acts at once. */
function firstTimer(id: AffixId, w: World): number {
  const r = 0.5 + w.rng() * 0.5;
  if (id === "thorns") return AFFIX.thorns.every * r + 1;
  if (id === "teleport") return AFFIX.blink.every * r + 1;
  if (id === "summoner") return AFFIX.summon.every * r + 1;
  if (id === "frost") return AFFIX.frost.every;
  return 0;
}

/** Make an enemy elite: tougher, worth more, with one or two affixes (or the ones given). */
export function makeElite(w: World, e: Enemy, given?: AffixId[]): void {
  if (e.boss || e.affixes.length > 0) return;
  let ids = given;
  if (!ids) {
    const pool = [...AFFIX_IDS];
    const take = w.rng() < ELITE.second ? 2 : 1;
    ids = [];
    for (let i = 0; i < take; i++) ids.push(pool.splice(Math.min(pool.length - 1, Math.floor(w.rng() * pool.length)), 1)[0]);
  }
  e.affixes = [...ids];
  e.affixT = e.affixes.map((id) => firstTimer(id, w));
  e.maxHp = Math.round(e.maxHp * ELITE.hp);
  e.hp = e.maxHp;
  e.dmg *= ELITE.dmg;
  e.xp = Math.round(e.xp * ELITE.xp);
  e.radius = Math.round(e.radius * ELITE.size);
  if (e.affixes.includes("shielded")) e.ward = Math.round(e.maxHp * AFFIX.ward);
}

/** "Elite Charger · Shielded · Caller", or null for an ordinary enemy. */
export function eliteName(e: Enemy): string | null {
  if (e.affixes.length === 0) return null;
  return [`Elite ${KINDS[e.kind].name}`, ...e.affixes.map((a) => AFFIXES[a].name)].join(" · ");
}

/** Pace multiplier for an enemy standing in another's hasting aura. */
export function affixPace(w: World, e: Enemy): number {
  for (const o of w.enemies) {
    if (o === e || o.hp <= 0 || !o.affixes.includes("hasting")) continue;
    if (Math.hypot(o.x - e.x, o.y - e.y) <= AFFIX.haste.radius) return AFFIX.haste.pace;
  }
  return 1;
}

/** A free spot near the hunter, inside the room and clear of pillars, for a teleport to land on. */
function landing(w: World): { x: number; y: number } {
  const p = w.player;
  const { near, far } = AFFIX.blink;
  let best = { x: p.x + near, y: p.y };
  for (let i = 0; i < 12; i++) {
    const a = w.rng() * Math.PI * 2;
    const d = near + w.rng() * (far - near);
    const x = clamp(p.x + Math.cos(a) * d, 60, ROOM.w - 60);
    const y = clamp(p.y + Math.sin(a) * d, 60, ROOM.h - 60);
    best = { x, y };
    if (!insidePillar(x, y, w.pillars) && Math.hypot(x - p.x, y - p.y) >= near * 0.8) break;
  }
  return best;
}

/** One step of an elite's affixes. `dt` is already scaled by the enemy's pace. */
export function stepAffixes(w: World, e: Enemy, dt: number): void {
  if (e.affixes.length === 0 || e.hp <= 0 || e.immortal) return;
  const p = w.player;
  e.affixes.forEach((id, i) => {
    if (id === "vampiric") {
      if (e.hp < e.maxHp && Math.hypot(p.x - e.x, p.y - e.y) <= AFFIX.vampire.range) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * AFFIX.vampire.heal * dt);
      return;
    }
    if (id !== "frost" && id !== "thorns" && id !== "teleport" && id !== "summoner") return;
    const before = e.affixT[i];
    e.affixT[i] = before + (before < 0 ? dt : -dt);
    // A warning just ran out: the act it warned of happens now.
    if (before < 0 && e.affixT[i] >= 0) return finishAct(w, e, id, i);
    if (before >= 0 && e.affixT[i] <= 0) startAct(w, e, id, i);
  });
}

/** An affix's timer ran out: act at once (frost), or begin a warning. */
function startAct(w: World, e: Enemy, id: AffixId, i: number): void {
  if (id === "frost") {
    e.affixT[i] = AFFIX.frost.every;
    // Only a moving elite leaves a trail; one standing still would bury itself in frost.
    if (Math.hypot(e.x - (e.px ?? e.x), e.y - (e.py ?? e.y)) < 0.01) return;
    w.patches.push({ x: e.x, y: e.y, radius: AFFIX.frost.radius, life: AFFIX.frost.life, status: "slow" });
    const frost = w.patches.filter((pt) => pt.status === "slow");
    if (frost.length > AFFIX.frost.max) w.patches.splice(w.patches.indexOf(frost[0]), 1);
    return;
  }
  if (id === "thorns") {
    // The zone is its own warning: a ring that fills, then the spikes. It dies with its owner.
    e.affixT[i] = AFFIX.thorns.every;
    w.zones.push({ x: e.x, y: e.y, radius: AFFIX.thorns.radius + e.radius, t: AFFIX.thorns.warn, total: AFFIX.thorns.warn, damage: e.dmg * AFFIX.thorns.dmg, owner: e });
    return;
  }
  if (id === "teleport") {
    const at = landing(w);
    e.ax = at.x;
    e.ay = at.y;
    e.affixT[i] = -AFFIX.blink.warn;
    w.fx.push({ kind: "ring", x: at.x, y: at.y, radius: e.radius + 26, t: AFFIX.blink.warn, total: AFFIX.blink.warn, color: AFFIXES.teleport.color });
    return;
  }
  // Summoner: never more than a few of its callings alive at once.
  const called = w.enemies.filter((o) => o.xp === 0 && o.hp > 0 && !o.boss && o !== e).length;
  if (called >= AFFIX.summon.max) {
    e.affixT[i] = AFFIX.summon.every * 0.5;
    return;
  }
  e.affixT[i] = -AFFIX.summon.warn;
  w.fx.push({ kind: "ring", x: e.x, y: e.y, radius: e.radius + 60, t: AFFIX.summon.warn, total: AFFIX.summon.warn, color: AFFIXES.summoner.color });
}

/** The warned act lands: the teleport arrives, the summons appear. */
function finishAct(w: World, e: Enemy, id: AffixId, i: number): void {
  if (id === "teleport") {
    e.affixT[i] = AFFIX.blink.every;
    burst(w, e.x, e.y, AFFIXES.teleport.color, 10, 200);
    e.x = e.ax;
    e.y = e.ay;
    e.kx = 0;
    e.ky = 0;
    // It gathers itself before it can strike: arriving is never a blow.
    e.state = "recover";
    e.t = Math.max(e.t, AFFIX.blink.rest);
    e.hasHit = true;
    burst(w, e.x, e.y, AFFIXES.teleport.color, 14, 220);
    sfx(w, "dash");
    return;
  }
  if (id !== "summoner") return;
  e.affixT[i] = AFFIX.summon.every;
  const kind = RANKS[w.rank].kinds.find((k) => k !== "totem") ?? "swarmer";
  for (let n = 0; n < AFFIX.summon.count; n++) {
    const a = (n / AFFIX.summon.count) * Math.PI * 2 + w.rng();
    const m = spawnEnemy(w, kind, clamp(e.x + Math.cos(a) * (e.radius + 30), 40, ROOM.w - 40), clamp(e.y + Math.sin(a) * (e.radius + 30), 40, ROOM.h - 40));
    m.xp = 0;
    m.state = "recover";
    m.t = AFFIX.summon.rest;
    w.spawnQueue.push(m);
    burst(w, m.x, m.y, AFFIXES.summoner.color, 8, 160);
  }
  sfx(w, "alarm");
}

/**
 * An elite has died: what it leaves. A splitting one breaks into smaller
 * copies (returned, to join the fight at once so the room stays locked);
 * any elite may leave an item.
 */
export function affixDeath(w: World, e: Enemy): Enemy[] {
  if (e.affixes.length === 0) return [];
  const field = w.gateKind === "normal" || w.gateKind === "key";
  if (field && e.xp > 0 && w.rng() < ELITE.drop) found(w, rollDrop(w.rank, w.rng), e);
  if (!e.affixes.includes("splitting")) return [];
  const out: Enemy[] = [];
  for (let n = 0; n < AFFIX.split.count; n++) {
    const side = n === 0 ? -1 : 1;
    const c = spawnEnemy(w, e.kind, clamp(e.x + side * (e.radius + 8), 30, ROOM.w - 30), e.y);
    c.maxHp = Math.max(1, Math.round(e.maxHp * AFFIX.split.hp));
    c.hp = c.maxHp;
    c.radius = Math.max(8, Math.round(KINDS[e.kind].radius * AFFIX.split.size));
    c.xp = 0;
    c.state = "recover";
    c.t = AFFIX.split.rest;
    out.push(c);
  }
  burst(w, e.x, e.y, AFFIXES.splitting.color, 18, 260);
  floatText(w, e.x, e.y, "SPLIT", AFFIXES.splitting.color, true);
  return out;
}
