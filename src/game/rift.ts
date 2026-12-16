import { pick, seeded } from "../engine/rng";
import { rankForLevel, RIFT, type Rank } from "./config";
import { generateDungeon, type Dungeon } from "./dungeon";
import { ENCOUNTER_KINDS, type EncounterKind } from "./encounters";
import { HEAT_IDS, type HeatId } from "./heat";
import type { Profile } from "./state";

/**
 * The Daily Rift: one gate a day, the same for every hunter of a rank. Its
 * layout, its two heat modifiers and its encounter come from the date alone
 * (never from the game's own dice), so two hunters on the same day can
 * compare times. The first clear each day pays gold and Ledger Marks.
 */

/** A calendar day number (days since 1 January 1970) as "YYYY-MM-DD", by arithmetic alone. */
export function dayString(day: number): string {
  // Howard Hinnant's days-to-civil algorithm.
  const z = Math.floor(day) + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** A seed from a date string (FNV-1a), with the rank mixed in so each rank has its own rift. */
export function riftSeed(date: string, rank: Rank): number {
  let h = 0x811c9dc5;
  for (const ch of `${date}|rift|${rank}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export interface RiftPlan {
  day: number;
  date: string;
  rank: Rank;
  heat: HeatId[];
  encounter: EncounterKind;
  dungeon: Dungeon;
  /** The day's dice, after the plan was drawn: the encounter's room comes from it. */
  rng: () => number;
}

/** Today's rift for a hunter of this level. */
export function riftPlan(day: number, level: number): RiftPlan {
  const rank = rankForLevel(level);
  const date = dayString(day);
  const rng = seeded(riftSeed(date, rank));
  const pool = [...HEAT_IDS];
  const heat: HeatId[] = [];
  for (let i = 0; i < RIFT.heat; i++) heat.push(pool.splice(pick(rng, pool.length), 1)[0]);
  const encounter = ENCOUNTER_KINDS[pick(rng, ENCOUNTER_KINDS.length)];
  const dungeon = generateDungeon(rank, rng);
  return { day, date, rank, heat: HEAT_IDS.filter((h) => heat.includes(h)), encounter, dungeon, rng };
}

/** The rift opens once the hunter has cleared a few gates. */
export function riftUnlocked(profile: Profile): boolean {
  return profile.gatesCleared >= RIFT.unlock;
}

/** Whether today's first-clear bonus is still to be had. */
export function riftBonusOpen(profile: Profile, day: number): boolean {
  return profile.rift.day !== day;
}
