import { describe, expect, it } from "vitest";
import { ROOM, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import { inBar } from "../redactor";
import { beginTide, TIDE, type TideMove } from "./tidewarden";
import { arena, hurtTo, master, newWatch, run, Walker } from "./testArena";

const T = WEEKLY_BOSSES.tidewarden;

/** A Tidewarden at a given stage, the hunter out of harm's way for setting up. */
function setup(stage = 0, seed = 5) {
  const w = arena(["tidewarden"], seed);
  const e = master(w, "tidewarden");
  if (stage > 0) {
    hurtTo(e, stage === 1 ? 0.5 : 0.2);
    run(w, 1.6, new Walker(false));
  }
  w.zones = [];
  w.bars = [];
  w.shockwaves = [];
  w.projectiles = [];
  w.patches = [];
  e.state = "idle";
  e.extraCd = 0;
  return { w, e };
}

describe("the Tidewarden", () => {
  const every: [TideMove, number][] = [
    ["thrust", 0],
    ["wave", 0],
    ["volley", 0],
    ["charge", 0],
    ["whirl", 1],
    ["flood", 2],
  ];

  it.each(every)("performs %s, and warns of all of it", (move, stage) => {
    const { w, e } = setup(stage);
    expect(e.stage).toBe(stage);
    w.player.x = e.x + 300;
    w.player.y = e.y;
    w.player.iframes = 1e9;
    beginTide(w, e, move);
    const watch = newWatch();
    let drawn = 0;
    run(w, 7, new Walker(false), watch, (ww) => {
      drawn = Math.max(drawn, ww.zones.length + ww.bars.length + ww.shockwaves.length + ww.projectiles.length);
    });
    expect(drawn).toBeGreaterThan(0);
    expect(watch.unwarned).toEqual([]);
    expect(watch.nan).toEqual([]);
  });

  it("leaves a gap in every column of its tide wall, as wide as it looks", () => {
    const { w, e } = setup(0);
    w.player.x = 700;
    w.player.y = 450;
    beginTide(w, e, "wave");
    run(w, 0.05, new Walker(false));
    const cols = new Map<number, typeof w.bars>();
    for (const b of w.bars) cols.set(Math.round(b.x), [...(cols.get(Math.round(b.x)) ?? []), b]);
    expect(cols.size).toBe(Math.ceil(ROOM.w / T.wave.width));
    // Somewhere along the wall's height, a hunter in every column is clear of it.
    const gapY = e.ty;
    for (const [x, bars] of cols) {
      expect(bars.some((b) => inBar(x, gapY, w.player.radius, b))).toBe(false);
      expect(bars.some((b) => inBar(x, gapY + T.wave.gap / 2 + 20, w.player.radius, b))).toBe(true);
    }
  });

  it("hurts a hunter who stands in the wave's path, and spares one in its gap", () => {
    const hit = setup(0);
    hit.w.player.x = 700;
    hit.w.player.y = 450;
    beginTide(hit.w, hit.e, "wave");
    run(hit.w, 0.02, new Walker(false));
    // Out of the gap.
    hit.w.player.y = hit.e.ty > 450 ? hit.e.ty - 250 : hit.e.ty + 250;
    const before = hit.w.player.hp;
    run(hit.w, 4, new Walker(false));
    expect(hit.w.player.hp).toBeLessThan(before);

    const safe = setup(0);
    safe.w.player.x = 700;
    beginTide(safe.w, safe.e, "wave");
    run(safe.w, 0.02, new Walker(false));
    safe.w.player.y = safe.e.ty;
    safe.w.projectiles = [];
    const hp = safe.w.player.hp;
    run(safe.w, 4, new Walker(false));
    expect(safe.w.player.hp).toBe(hp);
  });

  it("drags the hunter toward its whirlpool", () => {
    const { w, e } = setup(1);
    w.player.x = 500;
    w.player.y = 450;
    w.player.iframes = 1e9;
    beginTide(w, e, "whirl");
    run(w, 0.02, new Walker(false));
    const cx = e.tx;
    const cy = e.ty;
    w.player.x = cx + 250;
    w.player.y = cy;
    run(w, 1, new Walker(false));
    expect(Math.hypot(w.player.x - cx, w.player.y - cy)).toBeLessThan(200);
  });

  it("floods the top and the bottom of the room by turns, leaving shallows that slow", () => {
    const { w, e } = setup(2);
    w.player.x = 700;
    w.player.y = 200;
    w.player.iframes = 1e9;
    beginTide(w, e, "flood");
    run(w, 0.02, new Walker(false));
    expect(w.bars.every((b) => b.y < ROOM.h / 2)).toBe(true);
    run(w, T.flood.warn + 0.5, new Walker(false));
    expect(w.patches.length).toBeGreaterThan(0);
    expect(w.patches.every((p) => p.status === "slow" && p.y < ROOM.h / 2)).toBe(true);
    run(w, 1, new Walker(false));
    e.extraCd = 0;
    beginTide(w, e, "flood");
    run(w, 0.02, new Walker(false));
    expect(w.bars.filter((b) => b.owner === e).every((b) => b.y > ROOM.h / 2)).toBe(true);
  });

  it("throws the hunter clear, harmlessly, at each new stage, and takes back its warnings", () => {
    const { w, e } = setup(0);
    w.player.x = e.x + 60;
    w.player.y = e.y;
    beginTide(w, e, "wave");
    run(w, 0.2, new Walker(false));
    expect(w.bars.length).toBeGreaterThan(0);
    const hp = w.player.hp;
    hurtTo(e, 0.55);
    run(w, 0.02, new Walker(false));
    expect(e.stage).toBe(1);
    expect(Math.hypot(w.player.kx, w.player.ky)).toBeGreaterThan(300);
    expect(w.bars.filter((b) => b.owner === e)).toEqual([]);
    run(w, 1.2, new Walker(false));
    expect(w.player.hp).toBe(hp);
    expect(e.extraCd).toBe(TIDE.none);
  });

  it("can be killed, and its warnings die with it", () => {
    const { w, e } = setup(0);
    w.rushPlan = [["tidewarden"]];
    beginTide(w, e, "wave");
    run(w, 0.1, new Walker(false));
    e.hp = 1;
    damageEnemy(w, e, 10, false, e.x - 10, e.y, 0);
    run(w, 0.1, new Walker(false));
    expect(w.bars.length).toBe(0);
    run(w, 1, new Walker(false));
    expect(w.mode).toBe("cleared");
  });

  it("fights a long while through all three stages without a fault", () => {
    const { w, e } = setup(0, 9);
    w.player.iframes = 1e9;
    const watch = newWatch();
    const used = new Set<number>();
    run(w, 30, new Walker(), watch, () => used.add(e.extraCd));
    hurtTo(e, 0.5);
    run(w, 30, new Walker(), watch, () => used.add(e.extraCd));
    hurtTo(e, 0.2);
    run(w, 40, new Walker(), watch, () => used.add(e.extraCd));
    expect(watch.unwarned).toEqual([]);
    expect(watch.nan).toEqual([]);
    for (const code of Object.values(TIDE)) expect(used.has(code)).toBe(true);
  });
});
