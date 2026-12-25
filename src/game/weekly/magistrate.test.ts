import { describe, expect, it } from "vitest";
import { ROOM, STEP, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import { bobAt, CELL, cellOf, magistrateView, type MagMove } from "./magistrate";
import { allFinite, arena, holdAt, masters, run, Watch } from "./testFight";

const C = WEEKLY_BOSSES.magistrate;

describe("the Clockwork Magistrate", () => {
  it("makes every move across its stages, each warned before it can hurt", () => {
    const seen = new Set<MagMove>();
    const watch = new Watch();
    for (const [stage, share] of [[0, 0.9], [1, 0.5], [2, 0.2]] as const) {
      for (const seed of [1, 2, 3]) {
        const w = arena(["magistrate"], seed + stage * 10);
        const hold = holdAt(w, "magistrate", share);
        run(w, 40, {
          watch,
          each: (w2) => {
            hold(w2);
            const e = masters(w2, "magistrate")[0];
            if (seed === 3) {
              w2.player.x = Math.min(1300, e.x + 150);
              w2.player.y = e.y;
            }
            const mv = magistrateView(e).move;
            if (mv) seen.add(mv);
          },
        });
        expect(allFinite(w)).toBe(true);
        expect(masters(w, "magistrate")[0].stage).toBe(stage);
      }
    }
    expect([...seen].sort()).toEqual((["sweep", "cross", "checker", "stay", "gavel"] as MagMove[]).sort());
    expect(watch.bad).toEqual([]);
    expect(watch.counts.bars).toBeGreaterThan(40);
  });

  it("lays its strikes on the docket's cells", () => {
    expect(CELL.w * C.cols).toBe(ROOM.w);
    expect(CELL.h * C.rows).toBe(ROOM.h);
    expect(cellOf(0, 0)).toEqual({ c: 0, r: 0 });
    expect(cellOf(ROOM.w - 1, ROOM.h - 1)).toEqual({ c: C.cols - 1, r: C.rows - 1 });
    expect(cellOf(-50, 99999)).toEqual({ c: 0, r: C.rows - 1 });
  });

  it("stops its bolts in the air with a new aim, then lets them go", () => {
    const w = arena(["magistrate"], 7);
    const e = masters(w, "magistrate")[0];
    let held = 0;
    const was = new Map<object, { x: number; y: number }>();
    run(w, 60, {
      each: (w2) => {
        holdAt(w2, "magistrate", 0.5)(w2);
        const now = magistrateView(e).held.filter((s) => (s.wait ?? 0) > 0);
        held = Math.max(held, now.length);
        // A held bolt does not move.
        for (const s of now) {
          const before = was.get(s);
          if (before && (s.wait ?? 0) > 0) expect(Math.hypot(s.x - before.x, s.y - before.y)).toBeLessThan(1e-6);
          was.set(s, { x: s.x, y: s.y });
        }
      },
    });
    expect(held).toBeGreaterThan(0);
  });

  it("swings its pendulum only in the last stage, warned first, and hurts only while swinging", () => {
    const w = arena(["magistrate"], 8);
    const e = masters(w, "magistrate")[0];
    run(w, 5, { each: holdAt(w, "magistrate", 0.5) });
    expect(magistrateView(e).pendulum).toBeNull();
    e.hp = Math.round(e.maxHp * 0.2);
    run(w, STEP);
    const pend = magistrateView(e).pendulum!;
    expect(pend.phase).toBe("warn");
    expect(pend.t).toBeGreaterThanOrEqual(C.pendulum.warn);
    // Standing under the resting weight does nothing until it swings.
    const rest = bobAt(0);
    const phases: string[] = [];
    let hurtOutsideSwing = false;
    let hurtInSwing = false;
    let lastHp = w.player.hp;
    let lastPhase = "warn";
    run(w, 30, {
      each: (w2) => {
        const p = w2.player;
        if (lastPhase !== "swing" && p.hp < lastHp) hurtOutsideSwing = true;
        if (lastPhase === "swing" && p.hp < lastHp) hurtInSwing = true;
        const ph = magistrateView(e).pendulum!.phase;
        if (phases[phases.length - 1] !== ph) phases.push(ph);
        lastPhase = ph;
        e.hp = Math.round(e.maxHp * 0.2);
        w2.zones = [];
        w2.bars = [];
        w2.projectiles = [];
        w2.shockwaves = [];
        p.x = rest.x;
        p.y = rest.y;
        p.hp = p.d.maxHp;
        lastHp = p.hp;
      },
    });
    expect(phases.slice(0, 3)).toEqual(["warn", "swing", "rest"]);
    expect(hurtOutsideSwing).toBe(false);
    expect(hurtInSwing).toBe(true);
  });

  it("throws the hunter clear without hurting them when a stage begins", () => {
    const w = arena(["magistrate"]);
    const e = masters(w, "magistrate")[0];
    w.player.x = e.x + 40;
    const hp = w.player.hp;
    e.hp = Math.round(e.maxHp * 0.55);
    run(w, STEP);
    expect(e.stage).toBe(1);
    expect(Math.hypot(w.player.kx, w.player.ky)).toBeGreaterThan(0);
    expect(w.player.hp).toBe(hp);
  });

  it("can be killed, ending the round", () => {
    const w = arena(["magistrate"]);
    const e = masters(w, "magistrate")[0];
    w.player.iframes = 1e9;
    run(w, 10);
    damageEnemy(w, e, e.hp + 10, false, e.x, e.y, 0);
    run(w, 6);
    expect(w.mode).toBe("cleared");
  });

  it("fights fairly beside another master", () => {
    const w = arena(["magistrate", "hierophant"], 3);
    const watch = new Watch();
    w.player.iframes = 1e9;
    run(w, 60, { watch, each: (w2) => { for (const o of w2.enemies) if (o.boss) o.hp = Math.round(o.maxHp * 0.25); } });
    expect(watch.bad).toEqual([]);
    expect(allFinite(w)).toBe(true);
  });
});
