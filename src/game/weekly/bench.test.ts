import { describe, it } from "vitest";
import { seeded } from "../../engine/rng";
import { STEP, type EnemyKind } from "../config";
import { applyLoadout, Bot, squadFor } from "../balance/bot";
import { createWorld, enterRush, step } from "../world";

/**
 * The weekly masters fought alone by the balance bot, at level 58 to 60 and
 * Rank S gear with a full squad, beside the classic rush's Rank S master for
 * comparison. Slow, so it runs only when asked:
 *   BENCH=1 ONLY=tidewarden npx vitest run src/game/weekly/bench.test.ts
 */

const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
const RUNS = Number(env.RUNS ?? 12);

/** Fight one master in the rush's arena; returns whether it fell, the seconds taken, and the hunter's health share left. */
export function duel(kinds: EnemyKind[], level: number, reaction: number, seed: number, limit = 240): { won: boolean; seconds: number; hp: number } {
  const w = createWorld(seeded(seed));
  w.hiddenChance = 0;
  w.profile.tips = false;
  applyLoadout(w, { level, build: { str: 0.45, vit: 0.35, agi: 0.2 }, gear: ["nightglass", "bastion_plate"], potions: 3, echoes: squadFor("S", level) });
  enterRush(w, true);
  w.enemies = [];
  w.spawnQueue = [];
  w.rushPlan = [kinds];
  w.rushIdx = -1;
  w.towerRest = 0.01;
  const bot = new Bot(reaction);
  let t = 0;
  while (w.mode === "gate" && t < limit) {
    bot.update(w, STEP);
    step(w, bot, STEP);
    t += STEP;
    w.sounds.length = 0;
    w.notices.length = 0;
  }
  return { won: w.mode === "cleared", seconds: t, hp: w.player.hp / w.player.d.maxHp };
}

describe.skipIf(!env.BENCH)("weekly masters against the bot", () => {
  it("prints win rates and fight times", () => {
    const fights: EnemyKind[][] = [["monarch"], ["tidewarden"], ["gravewyrm"], ["forgeheart"]];
    const rows = ["master        lvl react   win   time   hp"];
    for (const kinds of fights) {
      if (env.ONLY && !kinds.some((k) => env.ONLY!.includes(k))) continue;
      for (const level of [58, 60]) {
        for (const reaction of [0.08, 0.2]) {
          let wins = 0;
          let time = 0;
          let hp = 0;
          for (let s = 1; s <= RUNS; s++) {
            const r = duel(kinds, level, reaction, s * 17);
            if (r.won) {
              wins += 1;
              time += r.seconds;
              hp += r.hp;
            }
          }
          rows.push(`${kinds.join("+").padEnd(13)} ${level}  ${reaction.toFixed(2)}  ${String(Math.round((wins / RUNS) * 100)).padStart(3)}%  ${wins ? Math.round(time / wins) : "-"}s  ${wins ? Math.round((hp / wins) * 100) : "-"}%`);
        }
      }
    }
    console.log(rows.join("\n"));
  }, 600000);
});
