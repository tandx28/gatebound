import { describe, expect, it } from "vitest";
import { KINDS, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import { beginWyrm, WYRM, type WyrmMove } from "./gravewyrm";
import { arena, hurtTo, master, newWatch, run, Walker } from "./testArena";

const G = WEEKLY_BOSSES.gravewyrm;

function setup(stage = 0, seed = 5) {
  const w = arena(["gravewyrm"], seed);
  const e = master(w, "gravewyrm");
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

const BURST = G.burrow.dig + G.burrow.chase + G.burrow.warn;

describe("the Gravewyrm", () => {
  const every: [WyrmMove, number][] = [
    ["bite", 0],
    ["sweep", 0],
    ["spit", 0],
    ["burrow", 0],
    ["burrow", 2],
    ["collapse", 1],
    ["collapse", 2],
  ];

  it.each(every)("performs %s at stage %i, and warns of all of it", (move, stage) => {
    const { w, e } = setup(stage);
    expect(e.stage).toBe(stage);
    w.player.x = e.x + 260;
    w.player.y = e.y;
    w.player.iframes = 1e9;
    beginWyrm(w, e, move);
    const watch = newWatch();
    let drawn = 0;
    run(w, 7, new Walker(), watch, (ww) => {
      drawn = Math.max(drawn, ww.zones.length + ww.bars.length + ww.shockwaves.length);
    });
    expect(drawn).toBeGreaterThan(0);
    expect(watch.unwarned).toEqual([]);
    expect(watch.nan).toEqual([]);
  });

  it("cannot be struck or bumped while burrowed, follows the hunter under the floor, and bursts out where it stopped", () => {
    const { w, e } = setup(0);
    w.player.x = e.x + 400;
    w.player.y = e.y;
    w.player.iframes = 1e9;
    beginWyrm(w, e, "burrow");
    run(w, G.burrow.dig + 0.3, new Walker(false));
    expect(e.state).toBe("vanish");
    expect(e.inv).toBeGreaterThan(0);
    expect(damageEnemy(w, e, 100, false, e.x, e.y, 0)).toBe(false);
    expect(e.radius).toBeLessThan(5);
    const d0 = Math.hypot(w.player.x - e.x, w.player.y - e.y);
    run(w, 1, new Walker(false));
    expect(Math.hypot(w.player.x - e.x, w.player.y - e.y)).toBeLessThan(d0);
    run(w, G.burrow.chase - 1.2, new Walker(false));
    const zones = w.zones.filter((z) => z.owner === e);
    expect(zones.length).toBe(1);
    const at = { x: zones[0].x, y: zones[0].y };
    run(w, G.burrow.warn + 0.2, new Walker(false));
    expect(e.radius).toBe(KINDS.gravewyrm.radius);
    expect(e.inv).toBe(0);
    expect(Math.hypot(e.x - at.x, e.y - at.y)).toBeLessThan(2);
  });

  it("sends a second tremor in its last stage, which bursts first", () => {
    const { w, e } = setup(2);
    w.player.x = 700;
    w.player.y = 450;
    e.x = 300;
    w.player.iframes = 1e9;
    beginWyrm(w, e, "burrow");
    run(w, G.burrow.dig + 0.1, new Walker(false));
    expect(e.ax).toBe(1);
    run(w, G.burrow.chase - 0.45, new Walker(false));
    expect(w.zones.filter((z) => z.owner === e).length).toBe(1);
    run(w, 0.5, new Walker(false));
    expect(w.zones.filter((z) => z.owner === e).length).toBe(2);
    run(w, BURST, new Walker(false));
    expect(e.ax).toBe(0);
  });

  it("drops the floor wave by wave, marking each wave only once the one before lands, over the whole room", () => {
    const { w, e } = setup(1);
    // Kept out of harm, so the clock runs through every wave.
    w.player.iframes = 1e9;
    beginWyrm(w, e, "collapse");
    run(w, 0.02, new Walker(false));
    const mine = () => w.bars.filter((b) => b.owner === e);
    const first = mine();
    // Only the first wave is marked, and it leaves safe tiles.
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThan(G.collapse.cols * G.collapse.rows);
    for (const b of first) expect(b.t).toBeGreaterThan(G.collapse.warn - 0.05);
    let marked = first.length;
    run(w, G.collapse.warn, new Walker(false));
    const second = mine();
    expect(second.length).toBeGreaterThan(0);
    for (const b of second) expect(b.t).toBeGreaterThan(G.collapse.next - 0.05);
    marked += second.length;
    // A checkerboard is two waves: once the second lands, nothing is left marked.
    run(w, G.collapse.next + 0.05, new Walker(false));
    // Every tile fell once in all.
    expect(marked).toBe(G.collapse.cols * G.collapse.rows);
    expect(mine()).toEqual([]);
  });

  it("throws the hunter clear, harmlessly, at each new stage", () => {
    const { w, e } = setup(0);
    w.player.x = e.x + 50;
    w.player.y = e.y;
    beginWyrm(w, e, "sweep");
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
    w.rushPlan = [["gravewyrm"]];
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
    for (const code of Object.values(WYRM)) expect(used.has(code)).toBe(true);
  });
});
