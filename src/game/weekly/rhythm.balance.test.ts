import { describe, it } from "vitest";
import type { EnemyKind } from "../config";
import { playMasters } from "./testFight";

/**
 * How the balance bot fares against the rhythm masters alone, at level 58
 * and 60, beside the Hollow Monarch as a yardstick. Slow, so only on asking:
 * RUSH=1 fights through the rush's own round start (shared rounds weakened).
 *   WEEKLY=1 npx vitest run src/game/weekly/rhythm.balance.test.ts --reporter=verbose
 */
const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const RUNS = Number(env.RUNS ?? 16);
const KINDS: EnemyKind[][] = (env.ONLY ? env.ONLY.split(",").map((k) => k.split("+") as EnemyKind[]) : [["monarch"], ["hierophant"], ["magistrate"], ["herald"]]);

describe.skipIf(!env.WEEKLY)("rhythm masters, bot-played", () => {
  it("prints win rates and fight times", () => {
    const rows = ["master          lvl player  win   time  hp   pots"];
    for (const kinds of KINDS) {
      for (const level of [58, 60]) {
        for (const [name, reaction] of [["sharp", 0.08], ["average", 0.2]] as const) {
          let wins = 0;
          let time = 0;
          let hp = 0;
          let pots = 0;
          for (let seed = 1; seed <= RUNS; seed++) {
            const r = playMasters(kinds, level, reaction, seed * 17, 300, env.RUSH === "1");
            if (r.won) {
              wins += 1;
              time += r.seconds;
              hp += r.hpLeft;
              pots += r.potions;
            }
          }
          const avg = (v: number) => (wins ? v / wins : 0);
          rows.push(`${kinds.join("+").padEnd(16)}${String(level).padEnd(4)}${name.padEnd(8)}${`${Math.round((wins / RUNS) * 100)}%`.padStart(4)}${`${Math.round(avg(time))}s`.padStart(7)}${String(Math.round(avg(hp))).padStart(5)}${avg(pots).toFixed(1).padStart(6)}`);
        }
      }
    }
    console.log(rows.join("\n"));
  }, 600_000);
});
