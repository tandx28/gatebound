import { HEAT_TUNE, PACT, RANK_IDS, RANKS, RIFT, type Rank } from "./config";
import { DROP_WEIGHT, type Rarity } from "./items";
import { floatText, sfx, type Enemy, type Profile, type World } from "./state";

/**
 * Heat: optional modifiers picked on the Gates tab before a gate, each
 * making it harder in its own way and paying a share more experience and
 * gold for it. Also the altar's pacts, which work the same way for the rest
 * of one gate. Everything here reads `w.heat` (the gate's modifiers) and
 * the encounter's pact; at heat 0 every function is a no-op, which is how
 * the bot plays.
 */

export type HeatId = "fury" | "haste" | "dry" | "elites" | "woken" | "dark" | "brittle" | "swarm" | "still" | "cursed";

export interface HeatDef {
  /** The toggle's label on the Gates tab: short enough for its button. */
  short: string;
  name: string;
  /** What it does, in a line. */
  about: string;
  heat: number;
  /** Extra experience and gold, as a share (0.15 = +15%). */
  reward: number;
}

export const HEATS: Record<HeatId, HeatDef> = {
  fury: { short: "CLAWS", name: "Sharpened Claws", about: `Enemies hit ${Math.round((HEAT_TUNE.fury - 1) * 100)}% harder.`, heat: 2, reward: 0.15 },
  haste: { short: "QUICKENED", name: "Quickened", about: `Enemies move and act ${Math.round((HEAT_TUNE.haste - 1) * 100)}% faster.`, heat: 2, reward: 0.15 },
  dry: { short: "DRY FLASK", name: "Dry Flask", about: "No potions, no flask, no greater draughts.", heat: 2, reward: 0.15 },
  elites: { short: "GILDED PACK", name: "Gilded Pack", about: "An elite with affixes in every room.", heat: 3, reward: 0.25 },
  woken: { short: "WOKEN BOSS", name: "Woken Master", about: `The boss starts enraged, in its second phase, and hits ${Math.round((HEAT_TUNE.woken - 1) * 100)}% harder.`, heat: 2, reward: 0.15 },
  dark: { short: "LIGHTLESS", name: "Lightless", about: "Only the hunter's own light: the room beyond it is dark.", heat: 1, reward: 0.1 },
  brittle: { short: "BRITTLE", name: "Brittle Step", about: `Every dash costs ${Math.round(HEAT_TUNE.brittle * 100)}% of your health (never the last point).`, heat: 1, reward: 0.1 },
  swarm: { short: "TEEMING", name: "Teeming", about: `${Math.round(HEAT_TUNE.swarm.more * 100)}% more enemies in each room, each with ${Math.round(HEAT_TUNE.swarm.hp * 100)}% of its health.`, heat: 2, reward: 0.15 },
  still: { short: "STILL WELL", name: "Still Well", about: "Mana does not come back by itself.", heat: 2, reward: 0.15 },
  cursed: { short: "CURSED LOOT", name: "Cursed Spoils", about: "Half as many drops, but each rolled from the rank above.", heat: 1, reward: 0.05 },
};
export const HEAT_IDS = Object.keys(HEATS) as HeatId[];

/** Pacts a cursed altar offers: a gift and its price, for the rest of the gate. */
export type PactId = "blood" | "hunger" | "haste";
export const PACTS: Record<PactId, { name: string; about: string }> = {
  blood: { name: "Blood Pact", about: `+${Math.round((PACT.dealt - 1) * 100)}% damage dealt, +${Math.round((PACT.taken - 1) * 100)}% damage taken` },
  hunger: { name: "Hunger Pact", about: `each kill heals ${Math.round(PACT.heal * 100)}% health, but no potions` },
  haste: { name: "Restless Pact", about: `dash twice as often, but each dash costs ${Math.round(HEAT_TUNE.brittle * 100)}% health` },
};
export const PACT_IDS = Object.keys(PACTS) as PactId[];

/** A known heat id, from untrusted input. */
export function isHeat(v: unknown): v is HeatId {
  return typeof v === "string" && (HEAT_IDS as string[]).includes(v);
}

/** Heat ids from untrusted input: known ones only, each once, in the table's order. */
export function cleanHeat(v: unknown): HeatId[] {
  const raw = Array.isArray(v) ? v : [];
  return HEAT_IDS.filter((id) => raw.includes(id));
}

export function heatTotal(ids: HeatId[]): number {
  return ids.reduce((n, id) => n + HEATS[id].heat, 0);
}

/** Extra experience and gold for these modifiers, as a share. */
export function heatReward(ids: HeatId[]): number {
  return ids.reduce((n, id) => n + HEATS[id].reward, 0);
}

export function heatOn(w: World, id: HeatId): boolean {
  return w.heat.includes(id);
}

function pactOn(w: World, id: PactId): boolean {
  return w.encounter?.pact === id;
}

/** Switch one modifier on the Gates tab on or off. */
export function toggleHeat(w: World, id: HeatId): void {
  const pr = w.profile;
  pr.heatPick = pr.heatPick.includes(id) ? pr.heatPick.filter((h) => h !== id) : cleanHeat([...pr.heatPick, id]);
  w.dirty = true;
  sfx(w, "heat");
}

/**
 * Modifiers applied to an enemy as it is made: harder blows, a thinner
 * swarm, an enraged boss, and the reward for all of it (experience, and the
 * gold that follows from it).
 */
export function heatEnemy(w: World, e: Enemy): void {
  if (w.heat.length === 0 && !w.encounter?.pact) return;
  if (heatOn(w, "fury")) e.dmg *= HEAT_TUNE.fury;
  if (pactOn(w, "blood")) e.dmg *= PACT.taken;
  if (heatOn(w, "swarm") && !e.boss) {
    e.maxHp = Math.max(1, Math.round(e.maxHp * HEAT_TUNE.swarm.hp));
    e.hp = e.maxHp;
  }
  if (heatOn(w, "woken") && e.boss) e.dmg *= HEAT_TUNE.woken;
  e.xp = Math.round(e.xp * (1 + heatReward(w.heat)));
}

/** How much faster enemies go under Quickened. */
export function enemyPace(w: World): number {
  return heatOn(w, "haste") ? HEAT_TUNE.haste : 1;
}

/** Damage the hunter deals is multiplied by this (the Blood Pact). */
export function dealtMult(w: World): number {
  return pactOn(w, "blood") ? PACT.dealt : 1;
}

/** Whether healing draughts work in this gate. */
export function canDrink(w: World): boolean {
  return !heatOn(w, "dry") && !pactOn(w, "hunger");
}

/** A draught refused: said once, with a sound. */
export function refuseDrink(w: World): void {
  floatText(w, w.player.x, w.player.y, "DRY", "#ff8a3c");
  sfx(w, "deny");
}

/** Dash cooldown multiplier: the Restless Pact halves it. */
export function dashCooldownMult(w: World): number {
  return pactOn(w, "haste") ? PACT.dash : 1;
}

/** A dash under Brittle Step or the Restless Pact costs health, never the last point. */
export function dashCost(w: World): void {
  const share = (heatOn(w, "brittle") ? HEAT_TUNE.brittle : 0) + (pactOn(w, "haste") ? HEAT_TUNE.brittle : 0);
  const p = w.player;
  if (share <= 0 || p.hp <= 1) return;
  const loss = Math.min(p.hp - 1, Math.max(1, Math.round(p.d.maxHp * share)));
  p.hp -= loss;
  floatText(w, p.x, p.y, `-${loss}`, "#ff8a3c");
}

/** The Hunger Pact: a kill feeds the hunter. Returns the share of health to heal. */
export function killHeal(w: World): number {
  return pactOn(w, "hunger") ? PACT.heal : 0;
}

/** Mana regeneration multiplier: Still Well stops it. */
export function manaRegenMult(w: World): number {
  return heatOn(w, "still") ? 0 : 1;
}

/** Cursed Spoils: drop chance multiplier, and the rarity table drops are rolled from. */
export function dropChanceMult(w: World): number {
  return heatOn(w, "cursed") ? HEAT_TUNE.cursedDrop : 1;
}
export function dropWeights(w: World): Record<Rarity, number> {
  if (!heatOn(w, "cursed")) return DROP_WEIGHT[w.rank];
  return DROP_WEIGHT[RANK_IDS[Math.min(RANK_IDS.length - 1, RANK_IDS.indexOf(w.rank) + 1)]];
}

/**
 * A normal gate was cleared: record the heat it was cleared at, and pay the
 * Daily Rift's first clear of the day. Returns lines for the result screen.
 */
export function settleHeat(w: World): string[] {
  const pr = w.profile;
  const out: string[] = [];
  const rift = w.rift;
  if (rift) {
    const secs = Math.max(1, Math.round(rift.time));
    const first = pr.rift.day !== rift.day;
    pr.rift.clears += 1;
    pr.rift.dayBest = first ? secs : Math.min(pr.rift.dayBest || secs, secs);
    const record = pr.rift.best === 0 || secs < pr.rift.best;
    if (record) pr.rift.best = secs;
    out.push(`Daily Rift cleared in ${clock(secs)}${record ? "  ·  a new best" : ""}`);
    if (first) {
      pr.rift.day = rift.day;
      const gold = Math.round(RIFT.gold * RANKS[w.rank].xpMult);
      pr.gold += gold;
      pr.marks += RIFT.marks;
      sfx(w, "marks");
      out.push(`First clear today: +${gold} gold, +${RIFT.marks} Ledger Marks`);
    }
    return out;
  }
  const heat = heatTotal(w.heat);
  if (heat > 0) {
    const best = pr.heatBest[w.rank];
    if (heat > best) {
      pr.heatBest[w.rank] = heat;
      out.push(`Heat ${heat} cleared at Rank ${w.rank}: a new record`);
    } else out.push(`Heat ${heat} cleared  ·  rewards +${Math.round(heatReward(w.heat) * 100)}%`);
  }
  return out;
}

/** Whole seconds as m:ss. */
export function clock(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** New-profile values for the fields this file owns. */
export function newHeatBest(): Record<Rank, number> {
  return { E: 0, D: 0, C: 0, B: 0, A: 0, S: 0 };
}

/** Read this file's profile fields from an untrusted save, bounded. */
export function parseHeatFields(rf: Record<string, unknown>, profile: Profile): void {
  const num = (v: unknown, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.floor(v))) : 0);
  profile.heatPick = cleanHeat(rf.heatPick);
  const best = typeof rf.heatBest === "object" && rf.heatBest !== null ? (rf.heatBest as Record<string, unknown>) : {};
  const maxHeat = heatTotal(HEAT_IDS);
  for (const r of RANK_IDS) profile.heatBest[r] = num(Object.prototype.hasOwnProperty.call(best, r) ? best[r] : 0, maxHeat);
  const rift = typeof rf.rift === "object" && rf.rift !== null ? (rf.rift as Record<string, unknown>) : {};
  profile.rift = { day: num(rift.day, 1e7), dayBest: num(rift.dayBest, 1e6), best: num(rift.best, 1e6), clears: num(rift.clears, 1e9) };
}
