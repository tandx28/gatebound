import { describe, expect, it } from "vitest";
import { STEP, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import { heraldView, type HeraldMove } from "./herald";
import { allFinite, arena, holdAt, masters, run, StillHands, Watch } from "./testFight";

const C = WEEKLY_BOSSES.herald;

describe("the Storm Herald", () => {
  it("makes every move across its stages, each warned before it can hurt", () => {
    const seen = new Set<HeraldMove>();
    const watch = new Watch();
    for (const [stage, share] of [[0, 0.9], [1, 0.5], [2, 0.2]] as const) {
      for (const seed of [1, 2, 3]) {
        const w = arena(["herald"], seed + stage * 10);
        const hold = holdAt(w, "herald", share);
        run(w, 40, {
          watch,
          each: (w2) => {
            hold(w2);
            const e = masters(w2, "herald")[0];
            if (seed === 3) {
              w2.player.x = Math.min(1300, e.x + 140);
              w2.player.y = e.y;
            }
            const mv = heraldView(e).move;
            if (mv) seen.add(mv);
          },
        });
        expect(allFinite(w)).toBe(true);
        expect(masters(w, "herald")[0].stage).toBe(stage);
      }
    }
    expect([...seen].sort()).toEqual((["forecast", "rods", "skyline", "static", "clap", "eye"] as HeraldMove[]).sort());
    expect(watch.bad).toEqual([]);
    expect(watch.counts.zones).toBeGreaterThan(30);
    expect(watch.counts.bars).toBeGreaterThan(5);
  });

  it("strikes ahead of a running hunter, not where they stand", () => {
    const leads: number[] = [];
    for (const seed of [1, 2, 3, 4]) {
      const w = arena(["herald"], seed);
      const e = masters(w, "herald")[0];
      const hands = new StillHands();
      const seenZones = new WeakSet<object>();
      run(w, 40, {
        hands,
        each: (w2) => {
          holdAt(w2, "herald", 0.9)(w2);
          const p = w2.player;
          // Run left and right along the bottom of the room, turning at the walls.
          if (p.x > 1150) hands.move = { x: -1, y: 0 };
          else if (p.x < 250 || hands.move.x === 0) hands.move = { x: 1, y: 0 };
          for (const z of w2.zones) {
            if (seenZones.has(z)) continue;
            seenZones.add(z);
            const fromHerald = Math.hypot(z.x - e.x, z.y - e.y);
            if (heraldView(e).move === "forecast" && fromHerald > 220 && p.x > 320 && p.x < 1080) leads.push((z.x - p.x) * hands.move.x);
          }
        },
      });
    }
    expect(leads.length).toBeGreaterThan(3);
    // Most land well ahead in the direction of travel (a turn at a wall can spoil one).
    expect(leads.filter((d) => d > 80).length / leads.length).toBeGreaterThan(0.7);
  });

  it("opens an eye that drifts and spares only those inside it", () => {
    const w = arena(["herald"], 5);
    const e = masters(w, "herald")[0];
    let opened = 0;
    const hurt = { inside: 0, outside: 0, pulses: 0 };
    let pending: { inside: boolean; hp: number } | null = null;
    run(w, 90, {
      each: (w2) => {
        const p = w2.player;
        if (pending) {
          hurt.pulses += 1;
          if (p.hp < pending.hp) hurt[pending.inside ? "inside" : "outside"] += 1;
          pending = null;
        }
        e.hp = Math.round(e.maxHp * 0.5);
        w2.zones = [];
        w2.bars = [];
        w2.projectiles = [];
        w2.shockwaves = [];
        p.hp = p.d.maxHp;
        p.iframes = 0;
        const eye = heraldView(e).eye;
        if (!eye) return;
        opened += 1;
        if (eye.t > STEP * 1.5) return;
        // The pulse lands on the coming step: stand inside on odd pulses, outside on even ones.
        const inside = eye.pulses % 2 === 1;
        const off = C.eye.radius + 120;
        p.x = inside ? eye.x : eye.x + off > 1350 ? eye.x - off : eye.x + off;
        p.y = eye.y;
        pending = { inside, hp: p.hp };
      },
    });
    expect(opened).toBeGreaterThan(0);
    expect(hurt.pulses).toBeGreaterThanOrEqual(3);
    expect(hurt.inside).toBe(0);
    expect(hurt.outside).toBeGreaterThan(0);
  });

  it("chains its rods with lines drawn first", () => {
    const w = arena(["herald"], 6);
    const e = masters(w, "herald")[0];
    let rods = 0;
    const watch = new Watch();
    run(w, 60, { watch, each: (w2) => { holdAt(w2, "herald", 0.9)(w2); rods = Math.max(rods, heraldView(e).rods.length); } });
    expect(rods).toBeGreaterThanOrEqual(2);
    expect(watch.bad).toEqual([]);
  });

  it("gathers a second storm in its last stage", () => {
    const w = arena(["herald"], 6);
    const e = masters(w, "herald")[0];
    run(w, 2, { each: holdAt(w, "herald", 0.5) });
    expect(heraldView(e).storm).toBeNull();
    run(w, 2, { each: holdAt(w, "herald", 0.2) });
    expect(heraldView(e).storm).not.toBeNull();
  });

  it("throws the hunter clear without hurting them when a stage begins", () => {
    const w = arena(["herald"]);
    const e = masters(w, "herald")[0];
    w.player.x = e.x + 40;
    const hp = w.player.hp;
    e.hp = Math.round(e.maxHp * 0.55);
    run(w, STEP);
    expect(e.stage).toBe(1);
    expect(Math.hypot(w.player.kx, w.player.ky)).toBeGreaterThan(0);
    expect(w.player.hp).toBe(hp);
  });

  it("can be killed, ending the round", () => {
    const w = arena(["herald"]);
    const e = masters(w, "herald")[0];
    w.player.iframes = 1e9;
    run(w, 10);
    damageEnemy(w, e, e.hp + 10, false, e.x, e.y, 0);
    run(w, 6);
    expect(w.mode).toBe("cleared");
  });
});
