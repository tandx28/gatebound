import { describe, it } from "vitest";
import { BREAK, BOUNTY, ECONOMY, KEYS, NGPLUS, RANK_IDS, RANKS, RIFT, STREAK, TOWER, type Rank } from "../config";
import { dailyBounties, weeklyBounties, type Fit } from "../bounties";
import { sellValue } from "../items";
import { playGate, squadFor, type Loadout } from "./bot";

/**
 * Economy report: how much gold and how many Ledger Marks play earns, so
 * prices can be set against it (docs/ECONOMY.md holds the last table).
 * Slow, so it only runs when asked:  ECONOMY=1 npx vitest run src/game/balance/economy.test.ts
 */

const BUILD = { str: 0.45, vit: 0.35, agi: 0.2 };
/** A hunter late in each rank, farming it: the last rows of each rank in report.test.ts. */
const CASES: { rank: Rank; level: number; gear: string[]; army?: boolean }[] = [
  { rank: "E", level: 5, gear: ["iron_fang", "padded_coat"] },
  { rank: "D", level: 12, gear: ["hunters_kris", "scale_vest"] },
  { rank: "C", level: 19, gear: ["voltaic_edge", "gatehide_mail"] },
  { rank: "B", level: 29, gear: ["nightglass", "bastion_plate"], army: true },
  { rank: "A", level: 41, gear: ["nightglass", "bastion_plate"], army: true },
  { rank: "S", level: 58, gear: ["nightglass", "bastion_plate"], army: true },
];
/** How quickly the bot reconsiders: a sharp player, then an average one (as in report.test.ts). */
const SKILL: [string, number][] = [
  ["sharp", 0.08],
  ["average", 0.2],
];
const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const RUNS = Number(env.RUNS ?? 8);
/** Seconds between gates: the board, the shop, the walk to the portal. */
const TOWN_SECONDS = 30;

describe.skipIf(!env.ECONOMY)("economy report", () => {
  it("prints gold per gate and per minute, and Marks per day", () => {
    const rows: string[] = ["rank lvl player   heat clear  time  kill-gold  loot-sell  per-gate  per-min(+town)"];
    for (const c of CASES) {
      for (const [who, reaction] of SKILL) for (const heat of [[], ["fury", "swarm"]] as const) {
        const load: Loadout = { level: c.level, build: BUILD, gear: c.gear, potions: 3, echoes: c.army ? squadFor(c.rank, c.level) : undefined };
        let clears = 0;
        let time = 0;
        let gold = 0;
        let loot = 0;
        for (let seed = 1; seed <= RUNS; seed++) {
          const r = playGate(c.rank, load, reaction, seed * 13, 900, false, [...heat]);
          time += r.seconds;
          if (!r.cleared) continue;
          clears += 1;
          gold += r.gold;
          loot += r.items.reduce((n, o) => n + sellValue(o, ECONOMY.sell[c.rank]), 0);
        }
        // Per attempt, so failed runs (nothing kept) count against the rate.
        const perGate = (gold + loot) / RUNS;
        const perMin = (perGate * 60) / (time / RUNS + TOWN_SECONDS);
        rows.push(
          [
            c.rank.padEnd(4),
            String(c.level).padEnd(3),
            who.padEnd(8),
            String(heat.length ? 4 : 0).padEnd(4),
            `${Math.round((clears / RUNS) * 100)}%`.padStart(5),
            `${Math.round(time / RUNS)}s`.padStart(5),
            String(Math.round(gold / Math.max(1, clears))).padStart(10),
            String(Math.round(loot / Math.max(1, clears))).padStart(10),
            String(Math.round(perGate)).padStart(9),
            String(Math.round(perMin)).padStart(15),
          ].join(" "),
        );
      }
    }
    // Other income at each rank, worked out from the same tables the game pays from.
    rows.push("", "rank  bounties/day(gold)  weekly(gold)  rift(gold)  break  key  tower-boss(f)");
    const DAY0 = 20800;
    for (const rank of RANK_IDS) {
      const ri = RANK_IDS.indexOf(rank);
      const f: Fit = { rank, ri, tower: ri >= 2, caller: ri >= 3, keys: true, heat: true, weapons: ["dagger", "sword"] };
      let dayGold = 0;
      let dayMarks = 0;
      let weekGold = 0;
      let weekMarks = 0;
      const days = 28;
      for (let d = 0; d < days; d++) {
        for (const b of dailyBounties(DAY0 + d, f)) {
          dayGold += b.reward.gold;
          dayMarks += b.reward.marks;
        }
        if (d % 7 === 0) for (const b of weeklyBounties(DAY0 + d, f)) {
          weekGold += b.reward.gold;
          weekMarks += b.reward.marks;
        }
      }
      const mult = RANKS[rank].xpMult;
      const floor = (ri + 1) * TOWER.floorsPerRank - 5;
      rows.push(
        [
          rank.padEnd(5),
          String(Math.round(dayGold / days)).padStart(18),
          String(Math.round(weekGold / 4)).padStart(13),
          String(Math.round(RIFT.gold * mult)).padStart(11),
          String(Math.round(BREAK.gold * mult)).padStart(6),
          String(Math.round(KEYS.gold * mult)).padStart(4),
          `${TOWER.gold * floor} (${floor})`.padStart(14),
        ].join(" "),
      );
      if (rank === "S") {
        const streak = 1 + STREAK.perDay * (STREAK.cap - 1);
        const perDay = dayMarks / days;
        const perWeek = weekMarks / 4;
        rows.push(
          "",
          `Marks: dailies ${perDay.toFixed(1)}/day (x${streak.toFixed(1)} on a full streak = ${(perDay * streak).toFixed(1)}), weekly ${perWeek.toFixed(1)} (x${streak.toFixed(1)} = ${(perWeek * streak).toFixed(1)}), rift ${RIFT.marks}/day`,
          `A full week with a full streak: ${Math.round((perDay * 7 + perWeek) * streak + RIFT.marks * 7)} Marks; a casual week (4 days, 2 dailies, no streak, weekly done): ${Math.round(((perDay * 2) / 3) * 4 + perWeek + RIFT.marks * 4)}`,
          `Bounty base: ${BOUNTY.marks} Marks; New Game+ multiplies gold by up to ${1 + NGPLUS.reward * NGPLUS.max}`,
        );
      }
    }
    console.log("\n" + rows.join("\n") + "\n");
  }, 1800000);
});
