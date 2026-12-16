import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { AFFIX, ELITE, ROOM, STEP } from "./config";
import { affixPace, AFFIX_IDS, eliteName, makeElite, stepAffixes, type AffixId } from "./affixes";
import { damageEnemy, spawnEnemy } from "./enemies";
import type { Enemy, World } from "./state";
import { createWorld, enterArena, step } from "./world";

const still: Controls = { mouseX: 0, mouseY: 0, aimX: 0, aimY: 0, attackHeld: false, axis: () => ({ x: 0, y: 0 }), consume: () => false };

function run(w: World, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(w, still, STEP);
}

/** An arena with one elite of the given affixes, standing idle (in recover) unless told otherwise. */
function withElite(affixes: AffixId[], kind: Enemy["kind"] = "brute"): { w: World; e: Enemy } {
  const w = createWorld(seeded(9));
  enterArena(w, "E");
  w.player.x = 200;
  w.player.y = 450;
  const e = spawnEnemy(w, kind, 700, 450);
  makeElite(w, e, affixes);
  e.state = "recover";
  e.t = 1e6;
  w.enemies.push(e);
  return { w, e };
}

describe("elites", () => {
  it("are tougher and worth more, with their affixes in their name", () => {
    const w = createWorld(seeded(1));
    enterArena(w, "E");
    const plain = spawnEnemy(w, "charger", 0, 0);
    const e = spawnEnemy(w, "charger", 0, 0);
    makeElite(w, e, ["shielded", "summoner"]);
    expect(e.maxHp).toBe(Math.round(plain.maxHp * ELITE.hp));
    expect(e.xp).toBe(Math.round(plain.xp * ELITE.xp));
    expect(eliteName(e)).toBe("Elite Charger · Shielded · Caller");
    expect(eliteName(plain)).toBeNull();
  });

  it("roll one or two different affixes from eight", () => {
    expect(AFFIX_IDS.length).toBe(8);
    const w = createWorld(seeded(21));
    enterArena(w, "E");
    const counts = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const e = spawnEnemy(w, "swarmer", 0, 0);
      makeElite(w, e);
      counts.add(e.affixes.length);
      expect(new Set(e.affixes).size).toBe(e.affixes.length);
    }
    expect([...counts].sort()).toEqual([1, 2]);
  });

  it("never touch a boss", () => {
    const w = createWorld(seeded(1));
    enterArena(w, "E");
    const boss = spawnEnemy(w, "warden", 0, 0);
    makeElite(w, boss);
    expect(boss.affixes).toEqual([]);
  });
});

describe("affixes", () => {
  it("shielded: the ward soaks blows before the body is hurt", () => {
    const { w, e } = withElite(["shielded"]);
    const ward = e.ward;
    expect(ward).toBe(Math.round(e.maxHp * AFFIX.ward));
    damageEnemy(w, e, ward - 1, false, 600, 450, 0);
    expect(e.hp).toBe(e.maxHp);
    damageEnemy(w, e, 10, false, 600, 450, 0);
    expect(e.ward).toBe(0);
    expect(e.hp).toBe(e.maxHp - 9);
  });

  it("vampiric: mends itself only while close to the hunter", () => {
    const { w, e } = withElite(["vampiric"]);
    e.hp = Math.round(e.maxHp / 2);
    stepAffixes(w, e, 1);
    expect(e.hp).toBe(Math.round(e.maxHp / 2));
    w.player.x = e.x - 100;
    stepAffixes(w, e, 1);
    expect(e.hp).toBeCloseTo(Math.round(e.maxHp / 2) + e.maxHp * AFFIX.vampire.heal);
  });

  it("splitting: breaks into two smaller copies, which keep the room locked", () => {
    const { w, e } = withElite(["splitting"], "charger");
    w.player.x = 1300;
    e.hp = 0;
    run(w, STEP);
    expect(w.enemies.length).toBe(AFFIX.split.count);
    for (const c of w.enemies) {
      expect(c.affixes).toEqual([]);
      expect(c.xp).toBe(0);
      expect(c.state).toBe("recover");
    }
  });

  it("hasting: others close to it move faster, far ones do not", () => {
    const { w, e } = withElite(["hasting"]);
    const near = spawnEnemy(w, "swarmer", e.x + 100, e.y);
    const far = spawnEnemy(w, "swarmer", e.x - 600, e.y);
    w.enemies.push(near, far);
    expect(affixPace(w, near)).toBe(AFFIX.haste.pace);
    expect(affixPace(w, far)).toBe(1);
    expect(affixPace(w, e)).toBe(1);
  });

  it("frost: a moving elite leaves slowing frost, never more than a few patches", () => {
    const { w, e } = withElite(["frost"], "swarmer");
    e.state = "chase";
    e.t = 0;
    run(w, 3);
    const frost = w.patches.filter((p) => p.status === "slow");
    expect(frost.length).toBeGreaterThan(0);
    expect(frost.length).toBeLessThanOrEqual(AFFIX.frost.max);
  });

  it("thorns: a warned ring first, and the spikes only when it has filled", () => {
    const { w, e } = withElite(["thorns"]);
    w.player.x = e.x + 40;
    w.player.y = e.y;
    e.affixT[0] = 0.01;
    const hp = w.player.hp;
    run(w, 0.05);
    expect(w.zones.length).toBe(1);
    expect(w.zones[0].total).toBe(AFFIX.thorns.warn);
    run(w, AFFIX.thorns.warn - 0.15);
    expect(w.player.hp).toBe(hp);
    run(w, 0.2);
    expect(w.player.hp).toBeLessThan(hp);
  });

  it("teleporting: marks the spot first, then arrives gathering itself", () => {
    const { w, e } = withElite(["teleport"]);
    e.t = 0;
    e.affixT[0] = 0.01;
    run(w, 0.05);
    const mark = w.fx.find((f) => f.kind === "ring");
    expect(mark).toBeDefined();
    expect(e.x).toBeGreaterThan(600);
    run(w, AFFIX.blink.warn);
    expect(Math.hypot(e.x - e.ax, e.y - e.ay)).toBeLessThan(40);
    expect(Math.hypot(e.x - w.player.x, e.y - w.player.y)).toBeGreaterThan(AFFIX.blink.near * 0.7);
    expect(e.state).toBe("recover");
  });

  it("summoner: a ring round the caller, then lesser enemies that give nothing and wait before acting", () => {
    const { w, e } = withElite(["summoner"]);
    e.affixT[0] = 0.01;
    run(w, 0.05);
    expect(w.enemies.length).toBe(1);
    expect(w.fx.some((f) => f.kind === "ring")).toBe(true);
    run(w, AFFIX.summon.warn);
    const called = w.enemies.filter((o) => o !== e);
    expect(called.length).toBe(AFFIX.summon.count);
    for (const c of called) expect(c.xp).toBe(0);
  });
});
