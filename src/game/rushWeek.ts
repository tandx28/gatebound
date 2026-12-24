import { seeded } from "../engine/rng";
import { RUSH_WEEK, type EnemyKind } from "./config";
import { dayString } from "./rift";

/**
 * The weekly boss rush's roster: which of the ten weekly masters stand in
 * each round. It comes from the week alone (never the game's own dice), so
 * every hunter faces the same rush that week and can compare times. Weeks
 * begin on Monday.
 */

/** The week a calendar day falls in (day 0, 1 January 1970, was a Thursday). */
export function weekOf(day: number): number {
  return Math.floor((Math.floor(day) + 3) / 7);
}

/** The Monday a week begins on, as "YYYY-MM-DD". */
export function weekStart(week: number): string {
  return dayString(week * 7 - 3);
}

/** A seed from the week number (FNV-1a over a fixed tag). */
function weekSeed(week: number): number {
  let h = 0x811c9dc5;
  for (const ch of `rushweek|${week}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * The week's rounds: the ten masters shuffled, then dealt into rounds of the
 * sizes in RUSH_WEEK. The Eclipse Twins count as one master and arrive as a
 * pair (Lumen with Umbra beside her).
 */
export function weeklyRounds(week: number): EnemyKind[][] {
  const rng = seeded(weekSeed(week));
  const order = [...RUSH_WEEK.masters];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rounds: EnemyKind[][] = [];
  let at = 0;
  for (const size of RUSH_WEEK.rounds) {
    rounds.push(order.slice(at, at + size));
    at += size;
  }
  return rounds;
}

/** The kinds that actually take the field for one round: the Twins bring Umbra. */
export function fieldOf(round: EnemyKind[]): EnemyKind[] {
  return round.flatMap((k) => (k === "lumen" ? (["lumen", "umbra"] as EnemyKind[]) : [k]));
}
