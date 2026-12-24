import { describe, expect, it } from "vitest";
import { STEP, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import { hierophantBeat, type HieroPattern } from "./hierophant";
import { allFinite, arena, holdAt, masters, run, Watch } from "./testFight";

const C = WEEKLY_BOSSES.hierophant;

describe("the Bell Hierophant", () => {
  it("plays every pattern across its stages, each warned before it can hurt", () => {
    const seen = new Set<HieroPattern>();
    const watch = new Watch();
    for (const [stage, share] of [[0, 0.9], [1, 0.5], [2, 0.2]] as const) {
      for (const seed of [1, 2, 3, 4]) {
        const w = arena(["hierophant"], seed + stage * 10);
        const hold = holdAt(w, "hierophant", share);
        run(w, 40, {
          watch,
          each: (w2) => {
            hold(w2);
            // One hunter stays close, so the censer is drawn too.
            const e = masters(w2, "hierophant")[0];
            if (seed === 4 && e) {
              w2.player.x = Math.min(1300, e.x + 150);
              w2.player.y = e.y;
            }
            if (e) seen.add(hierophantBeat(e).pattern);
          },
        });
        expect(allFinite(w)).toBe(true);
        expect(masters(w, "hierophant")[0].stage).toBe(stage);
      }
    }
    expect([...seen].sort()).toEqual((["rest", "toll1", "toll2", "toll3", "procession", "hymn", "censer", "peal", "great", "chorus"] as HieroPattern[]).sort());
    expect(watch.bad).toEqual([]);
    expect(watch.counts.rings).toBeGreaterThan(20);
    expect(watch.counts.zones).toBeGreaterThan(10);
  });

  it("counts four beats to a measure, quicker in each stage", () => {
    const w = arena(["hierophant"]);
    const e = masters(w, "hierophant")[0];
    expect(hierophantBeat(e).len).toBeCloseTo(C.beat[0]);
    run(w, C.beat[0] * 4 + STEP * 2, { each: holdAt(w, "hierophant", 0.9) });
    expect(hierophantBeat(e).beat).toBe(0);
    run(w, 3, { each: holdAt(w, "hierophant", 0.5) });
    expect(hierophantBeat(e).len).toBeCloseTo(C.beat[1]);
    run(w, 3, { each: holdAt(w, "hierophant", 0.2) });
    expect(hierophantBeat(e).len).toBeLessThanOrEqual(C.beat[2]);
    expect(hierophantBeat(e).len).toBeGreaterThanOrEqual(C.fastest);
  });

  it("throws the hunter clear without hurting them when a stage begins", () => {
    const w = arena(["hierophant"]);
    const e = masters(w, "hierophant")[0];
    w.player.x = e.x + 40;
    w.player.y = e.y + 10;
    const hp = w.player.hp;
    e.hp = Math.round(e.maxHp * 0.55);
    run(w, STEP);
    expect(e.stage).toBe(1);
    expect(Math.hypot(w.player.kx, w.player.ky)).toBeGreaterThan(0);
    expect(w.player.hp).toBe(hp);
  });

  it("raises bell posts that ring on the third beat until broken; breaking one costs it a measure", () => {
    const w = arena(["hierophant"], 4);
    const e = masters(w, "hierophant")[0];
    // Wait for a peal.
    let bells = 0;
    run(w, 60, {
      each: (w2) => {
        holdAt(w2, "hierophant", 0.9)(w2);
        bells = w2.enemies.filter((o) => o.kind === "bell").length;
      },
    });
    expect(bells).toBeGreaterThan(0);
    const bell = w.enemies.find((o) => o.kind === "bell")!;
    const at = { x: bell.x, y: bell.y };
    // It never moves, whatever hits it.
    bell.kx = 900;
    run(w, 0.5, { each: holdAt(w, "hierophant", 0.9) });
    expect(bell.x).toBe(at.x);
    damageEnemy(w, bell, bell.hp + 10, false, bell.x, bell.y, 0);
    run(w, 0.2, { each: holdAt(w, "hierophant", 0.9) });
    expect(w.enemies.includes(bell)).toBe(false);
    // It owes a measure of rest, and pays it at its next downbeat.
    expect(hierophantBeat(e).discord).toBe(C.discord);
    let paid = false;
    run(w, C.beat[0] * 9, {
      each: (w2) => {
        holdAt(w2, "hierophant", 0.9)(w2);
        const b = hierophantBeat(e);
        if (b.discord === 0 && b.pattern === "rest") paid = true;
      },
    });
    expect(paid).toBe(true);
  });

  it("can be killed, and its bells fall silent with it, ending the round", () => {
    const w = arena(["hierophant"], 4);
    const e = masters(w, "hierophant")[0];
    run(w, 60, { each: holdAt(w, "hierophant", 0.9) });
    expect(w.enemies.some((o) => o.kind === "bell")).toBe(true);
    w.player.iframes = 1e9;
    damageEnemy(w, e, e.hp + 10, false, e.x, e.y, 0);
    run(w, 0.2);
    expect(w.enemies.length).toBe(0);
    run(w, 6);
    expect(w.mode).toBe("cleared");
  });

  it("takes turns with other masters in a trio", () => {
    const w = arena(["hierophant", "magistrate", "herald"], 5);
    const watch = new Watch();
    w.player.iframes = 1e9;
    run(w, 60, { watch, each: (w2) => { for (const o of w2.enemies) if (o.boss) o.hp = Math.round(o.maxHp * 0.25); } });
    expect(watch.bad).toEqual([]);
    expect(allFinite(w)).toBe(true);
    expect(masters(w, "hierophant").length).toBe(1);
  });
});
