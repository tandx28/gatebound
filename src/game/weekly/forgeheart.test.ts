import { describe, expect, it } from "vitest";
import { MARK, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import { beginForge, FORGE, type ForgeMove } from "./forgeheart";
import { arena, hurtTo, master, newWatch, run, Walker } from "./testArena";

const F = WEEKLY_BOSSES.forgeheart;

function setup(stage = 0, seed = 5) {
  const w = arena(["forgeheart"], seed);
  const e = master(w, "forgeheart");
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

describe("Forgeheart", () => {
  const every: [ForgeMove, number][] = [
    ["slam", 0],
    ["slam", 2],
    ["stomp", 0],
    ["swing", 0],
    ["inhale", 1],
    ["core", 2],
  ];

  it.each(every)("performs %s at stage %i, and warns of all of it", (move, stage) => {
    const { w, e } = setup(stage);
    expect(e.stage).toBe(stage);
    w.player.x = e.x + 200;
    w.player.y = e.y;
    w.player.iframes = 1e9;
    beginForge(w, e, move);
    const watch = newWatch();
    let drawn = 0;
    run(w, 7, new Walker(false), watch, (ww) => {
      drawn = Math.max(drawn, ww.zones.length + ww.bars.length + ww.shockwaves.length);
    });
    expect(drawn).toBeGreaterThan(0);
    expect(watch.unwarned).toEqual([]);
    expect(watch.nan).toEqual([]);
  });

  it("runs its cracks outward, the far blasts landing last, and leaves molten ground from stage 2", () => {
    const { w, e } = setup(1);
    w.player.x = e.x + 300;
    w.player.y = e.y;
    w.player.iframes = 1e9;
    beginForge(w, e, "slam");
    run(w, F.slam.windup + 0.02, new Walker(false));
    const cracks = w.zones.filter((z) => z.owner === e);
    expect(cracks.length).toBe(F.slam.lines[1] * F.slam.n);
    const near = cracks.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) < Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
    const far = cracks.reduce((a, b) => (Math.hypot(a.x - e.x, a.y - e.y) > Math.hypot(b.x - e.x, b.y - e.y) ? a : b));
    expect(far.t).toBeGreaterThan(near.t);
    run(w, 2, new Walker(false));
    expect(w.patches.some((p) => p.status === "burn")).toBe(true);
  });

  it("spaces its stomp rings wider than the dash's cooldown", () => {
    const { w, e } = setup(2);
    beginForge(w, e, "stomp");
    run(w, 0.02, new Walker(false));
    const waits = w.shockwaves.map((s) => s.wait).sort((a, b) => a - b);
    expect(waits.length).toBe(F.stomp.rings[2]);
    for (let i = 1; i < waits.length; i++) expect(waits[i] - waits[i - 1]).toBeGreaterThan(0.9);
  });

  it("draws the hunter in while it breathes in", () => {
    const { w, e } = setup(1);
    w.player.x = e.x + 400;
    w.player.y = e.y;
    w.player.iframes = 1e9;
    const d0 = Math.hypot(w.player.x - e.x, w.player.y - e.y);
    beginForge(w, e, "inhale");
    run(w, 1, new Walker(false));
    expect(Math.hypot(w.player.x - e.x, w.player.y - e.y)).toBeLessThan(d0 - 60);
  });

  it("takes more damage while its core is open", () => {
    const { w, e } = setup(2);
    w.player.iframes = 1e9;
    const shut = e.hp;
    damageEnemy(w, e, 1000, false, e.x - 10, e.y, 0);
    const plain = shut - e.hp;
    beginForge(w, e, "core");
    run(w, 0.1, new Walker(false));
    e.inv = 0;
    const open = e.hp;
    damageEnemy(w, e, 1000, false, e.x - 10, e.y, 0);
    expect(open - e.hp).toBeGreaterThanOrEqual(Math.floor(plain * MARK.vulnerable * 0.95));
  });

  it("throws the hunter clear, harmlessly, at each new stage", () => {
    const { w, e } = setup(0);
    w.player.x = e.x + 70;
    w.player.y = e.y;
    beginForge(w, e, "slam");
    run(w, 0.2, new Walker(false));
    const hp = w.player.hp;
    hurtTo(e, 0.55);
    run(w, 0.02, new Walker(false));
    expect(e.stage).toBe(1);
    expect(Math.hypot(w.player.kx, w.player.ky)).toBeGreaterThan(300);
    expect(w.zones.filter((z) => z.owner === e)).toEqual([]);
    run(w, 1.2, new Walker(false));
    expect(w.player.hp).toBe(hp);
  });

  it("can be killed", () => {
    const { w, e } = setup(0);
    w.rushPlan = [["forgeheart"]];
    e.hp = 1;
    damageEnemy(w, e, 10, false, e.x - 10, e.y, 0);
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
    for (const code of Object.values(FORGE)) expect(used.has(code)).toBe(true);
  });
});
