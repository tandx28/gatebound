/**
 * Daily bounties, Ledger Marks and the play streak: the reasons to come back
 * tomorrow. This file starts as the shared contract (types) between the
 * rules, the HUD's quest tracker and the save; the rules fill it in.
 */

/** One task on the notice board. Generated from the day, so everyone gets the same set. */
export interface Bounty {
  /** Stable id within its day, e.g. "2026-12-16:0". */
  id: string;
  /** What the board and the tracker say, e.g. "Slay 40 swarmers without drinking". */
  text: string;
  /** How much is needed, and how much is done. */
  goal: number;
  have: number;
  reward: { gold: number; xp: number; marks: number };
  /** True once claimed at the notice board. */
  claimed: boolean;
  /** "daily" (three a day) or "weekly" (one chained contract a week). */
  span: "daily" | "weekly";
}

/** Days in a row with at least one bounty claimed; the bonus caps at 7. */
export interface Streak {
  /** The last day (w.today, "YYYY-MM-DD") a bounty was claimed; "" if never. */
  day: string;
  count: number;
}
