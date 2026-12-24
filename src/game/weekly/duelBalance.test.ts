import { describe, it } from "vitest";
import type { EnemyKind } from "../config";
import { arena, botFight } from "./duelHarness";

/**
 * How the balance bot fares against Vesk, the Eclipse Twins and the Mirror
 * Choir, alone, as a level-58 Rank S hunter with a full squad. Slow, so it
 * runs only when asked:  WEEKLY_BAL=1 npx vitest run src/game/weekly/duelBalance.test.ts
 */
const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const RUNS = Number(env.RUNS ?? 12);
const SCALE = Number(env.SCALE ?? 1);
const HIT = Number(env.HIT ?? 1);

describe.skipIf(!env.WEEKLY_BAL)("weekly duellists, bot-played", () => {
  it("prints win rates and fight times", () => {
    const rows = ["master       bot      win   time  hp-left"];
    const masters: EnemyKind[][] = (env.ONLY ?? "ashduelist,lumen,choir,monarch").split(",").map((k) => [k as EnemyKind]);
    for (const kinds of masters) {
      for (const [name, reaction] of [["sharp", 0.08], ["average", 0.2]] as const) {
        let wins = 0;
        let time = 0;
        let hp = 0;
        for (let seed = 1; seed <= RUNS; seed++) {
          const w = arena(kinds, seed * 13, true);
          for (const e of [...w.enemies, ...w.spawnQueue]) {
            e.maxHp = e.hp = Math.round(e.maxHp * SCALE);
            e.dmg *= HIT;
          }
          let t = 0;
          botFight(w, 300, (_w, tt) => { t = tt; }, reaction);
          if (w.mode === "cleared") {
            wins += 1;
            time += t;
            hp += w.player.hp / w.player.d.maxHp;
          }
        }
        rows.push(`${kinds[0].padEnd(12)} ${name.padEnd(8)} ${`${Math.round((wins / RUNS) * 100)}%`.padStart(4)} ${`${Math.round(wins ? time / wins : 0)}s`.padStart(6)} ${`${Math.round(wins ? (hp / wins) * 100 : 0)}%`.padStart(6)}`);
      }
    }
    console.log("\n" + rows.join("\n") + "\n");
  }, 900000);
});
