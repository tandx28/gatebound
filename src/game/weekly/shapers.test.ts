import { describe, expect, it } from "vitest";
import type { EnemyKind } from "../config";
// The world first: the masters reach the kit through it, and a master loaded alone meets the kit half-built.
import { arena, newWatch, run, Walker } from "./testArena";
import { FORGE } from "./forgeheart";
import { WYRM } from "./gravewyrm";
import { TIDE } from "./tidewarden";

/** Each master's big moves (the ones that fill the floor), by code. */
const BIG_CODES: Partial<Record<EnemyKind, number[]>> = {
  tidewarden: [TIDE.wave, TIDE.whirl, TIDE.flood],
  gravewyrm: [WYRM.burrow, WYRM.collapse],
  forgeheart: [FORGE.inhale, FORGE.core],
};

/** The three arena-shaping masters fought two and three at once, as the weekly rush's last rounds may bring them. */
describe("the arena-shaping masters together", () => {
  const groups: EnemyKind[][] = [
    ["tidewarden", "gravewyrm"],
    ["gravewyrm", "forgeheart"],
    ["tidewarden", "forgeheart"],
    ["tidewarden", "gravewyrm", "forgeheart"],
  ];
  it.each(groups.map((g) => [g.join(" + "), g] as const))("%s take turns with their big moves and never break", (_, kinds) => {
    const w = arena([...kinds], 13);
    w.player.iframes = 1e9;
    const watch = newWatch();
    let clash = 0;
    const last = new Map<object, number>();
    let lull = 0;
    let time = 0;
    run(w, 80, new Walker(), watch, (ww) => {
      time += 1 / 120;
      for (const e of ww.enemies) {
        const was = last.get(e) ?? 0;
        // A big move may only begin when no other master's big move has just begun.
        if (e.extraCd !== was && BIG_CODES[e.kind]?.includes(e.extraCd) && lull > 0.05) clash += 1;
        last.set(e, e.extraCd);
      }
      lull = ww.bossLull;
      // Halfway in, wound them all so the later stages are fought together too.
      if (Math.abs(time - 40) < 0.004) for (const e of ww.enemies) e.hp = Math.round(e.maxHp * 0.25);
    });
    expect(watch.unwarned).toEqual([]);
    expect(watch.nan).toEqual([]);
    expect(clash).toBe(0);
  });
});
