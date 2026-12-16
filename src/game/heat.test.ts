import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { HEAT_TUNE, PLAYER, RANK_IDS, ROOM, STEP } from "./config";
import { spawnEnemy } from "./enemies";
import { canDrink, cleanHeat, dropChanceMult, dropWeights, enemyPace, HEAT_IDS, HEATS, heatReward, heatTotal, toggleHeat } from "./heat";
import { DROP_WEIGHT } from "./items";
import { settleClear } from "./profile";
import { applySave, parseSave, toSave } from "./save";
import type { World } from "./state";
import { createWorld, enterArena, enterGate, enterRoom, snapshotGate, step, resumeGate } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = ROOM.w / 2 + 300;
  aimY = ROOM.h / 2;
  attackHeld = false;
  move = { x: 0, y: 0 };
  private presses = new Set<string>();
  axis() {
    return this.move;
  }
  press(code: string) {
    this.presses.add(code);
  }
  consume(...codes: string[]) {
    let hit = false;
    for (const c of codes) if (this.presses.delete(c)) hit = true;
    return hit;
  }
}

function run(w: World, c: Controls, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(w, c, STEP);
}

/** A hunter past the first gate, in an empty arena with the given heat. */
function arena(heat: (typeof HEAT_IDS)[number][]): World {
  const w = createWorld(seeded(3));
  w.profile.tips = false;
  enterArena(w, "E");
  w.heat = heat;
  return w;
}

describe("heat modifiers", () => {
  it("there are ten, each adding heat and reward, and the totals add up", () => {
    expect(HEAT_IDS.length).toBe(10);
    for (const id of HEAT_IDS) {
      expect(HEATS[id].heat).toBeGreaterThan(0);
      expect(HEATS[id].reward).toBeGreaterThan(0);
    }
    expect(heatTotal(["fury", "elites"])).toBe(HEATS.fury.heat + HEATS.elites.heat);
    expect(heatReward(["fury", "elites"])).toBeCloseTo(HEATS.fury.reward + HEATS.elites.reward);
  });

  it("Sharpened Claws: enemies hit harder, and every enemy is worth more", () => {
    const plain = spawnEnemy(arena([]), "swarmer", 100, 100);
    const hot = spawnEnemy(arena(["fury"]), "swarmer", 100, 100);
    expect(hot.dmg).toBeCloseTo(plain.dmg * HEAT_TUNE.fury);
    expect(hot.xp).toBe(Math.round(plain.xp * (1 + HEATS.fury.reward)));
  });

  it("Quickened: enemies cover more ground in the same time", () => {
    const dist = (heat: typeof HEAT_IDS) => {
      const w = arena(heat);
      const e = spawnEnemy(w, "swarmer", 200, 450);
      e.state = "chase";
      e.t = 0;
      w.enemies.push(e);
      w.player.x = 1300;
      run(w, new FakeControls(), 0.3);
      return e.x - 200;
    };
    expect(enemyPace(arena(["haste"]))).toBe(HEAT_TUNE.haste);
    expect(dist(["haste"])).toBeGreaterThan(dist([]) * 1.1);
  });

  it("Dry Flask: potions do nothing, even when asked", () => {
    const w = arena(["dry"]);
    const c = new FakeControls();
    w.profile.potions = 3;
    w.player.hp = 10;
    expect(canDrink(w)).toBe(false);
    c.press("KeyF");
    run(w, c, 0.05);
    expect(w.player.hp).toBe(10);
    expect(w.profile.potions).toBe(3);
    const ok = arena([]);
    ok.profile.potions = 3;
    ok.player.hp = 10;
    c.press("KeyF");
    run(ok, c, 0.05);
    expect(ok.profile.potions).toBe(2);
  });

  it("Gilded Pack: every ordinary room holds an elite", () => {
    const w = createWorld(seeded(7));
    w.profile.tips = false;
    w.profile.heatPick = ["elites"];
    enterGate(w, "E", { sealed: false });
    expect(w.heat).toEqual(["elites"]);
    w.encounter = null;
    for (const room of w.dungeon!.rooms.filter((r) => r.kind === "normal")) {
      enterRoom(w, room.id, null);
      expect(w.enemies.some((e) => e.affixes.length > 0), `room ${room.id}`).toBe(true);
    }
  });

  it("Woken Master: the boss starts in its second phase and hits harder", () => {
    const w = createWorld(seeded(7));
    w.profile.tips = false;
    w.profile.heatPick = ["woken"];
    enterGate(w, "E", { sealed: false });
    enterRoom(w, w.dungeon!.bossId, null);
    const boss = w.enemies.find((e) => e.boss)!;
    expect(boss.phase).toBe(2);
    expect(boss.hp).toBe(boss.maxHp);
    const calm = createWorld(seeded(7));
    calm.profile.tips = false;
    enterGate(calm, "E", { sealed: false });
    enterRoom(calm, calm.dungeon!.bossId, null);
    expect(boss.dmg).toBeCloseTo(calm.enemies.find((e) => e.boss)!.dmg * HEAT_TUNE.woken);
  });

  it("Lightless changes nothing in the simulation: it is darkness in the view only", () => {
    const a = arena(["dark"]);
    const b = arena([]);
    const ea = spawnEnemy(a, "charger", 100, 100);
    const eb = spawnEnemy(b, "charger", 100, 100);
    expect(ea.dmg).toBe(eb.dmg);
    expect(ea.maxHp).toBe(eb.maxHp);
    expect(ea.xp).toBeGreaterThan(eb.xp);
  });

  it("Brittle Step: a dash costs health, but never the last point", () => {
    const w = arena(["brittle"]);
    const c = new FakeControls();
    const full = w.player.hp;
    c.press("Space");
    run(w, c, 0.05);
    expect(w.player.hp).toBe(full - Math.round(w.player.d.maxHp * HEAT_TUNE.brittle));
    w.player.hp = 1;
    w.player.dashCd = 0;
    c.press("Space");
    run(w, c, 0.05);
    expect(w.player.hp).toBe(1);
  });

  it("Teeming: more enemies in each ordinary room, each thinner", () => {
    const make = (heat: typeof HEAT_IDS) => {
      const w = createWorld(seeded(11));
      w.profile.tips = false;
      w.profile.heatPick = heat;
      enterGate(w, "E", { sealed: false });
      w.encounter = null;
      const room = w.dungeon!.rooms.find((r) => r.kind === "normal")!;
      enterRoom(w, room.id, null);
      return { w, room };
    };
    const { w, room } = make(["swarm"]);
    const plain = w.enemies.filter((e) => e.affixes.length === 0);
    expect(w.enemies.length).toBe(room.spawns.length + Math.round(room.spawns.length * HEAT_TUNE.swarm.more));
    const ref = spawnEnemy(arena([]), plain[0].kind, 0, 0);
    expect(plain[0].maxHp).toBe(Math.round(ref.maxHp * HEAT_TUNE.swarm.hp));
  });

  it("Still Well: mana does not come back by itself", () => {
    const w = arena(["still"]);
    w.player.mana = 0;
    run(w, new FakeControls(), 2);
    expect(w.player.mana).toBe(0);
    const ok = arena([]);
    ok.player.mana = 0;
    run(ok, new FakeControls(), 2);
    expect(ok.player.mana).toBeCloseTo(PLAYER.manaRegen * 2, 0);
  });

  it("Cursed Spoils: half the drops, rolled from the rank above", () => {
    const w = arena(["cursed"]);
    expect(dropChanceMult(w)).toBe(HEAT_TUNE.cursedDrop);
    expect(dropWeights(w)).toBe(DROP_WEIGHT.D);
    expect(dropWeights(arena([]))).toBe(DROP_WEIGHT.E);
  });

  it("the first gate ignores the picks; later gates use them", () => {
    const w = createWorld(seeded(2));
    w.profile.heatPick = ["fury", "swarm"];
    w.profile.tips = true;
    enterGate(w, "E");
    expect(w.heat).toEqual([]);
    w.profile.tips = false;
    enterGate(w, "E");
    expect(w.heat).toEqual(["fury", "swarm"]);
  });

  it("toggles on and off, and only known ids survive", () => {
    const w = createWorld(seeded(2));
    toggleHeat(w, "still");
    toggleHeat(w, "fury");
    expect(w.profile.heatPick).toEqual(["fury", "still"]);
    toggleHeat(w, "fury");
    expect(w.profile.heatPick).toEqual(["still"]);
    expect(cleanHeat(["fury", "constructor", "fury", 3, "__proto__"])).toEqual(["fury"]);
  });

  it("a clear records the highest heat per rank", () => {
    const w = createWorld(seeded(5));
    w.profile.tips = false;
    w.profile.heatPick = ["fury", "elites"];
    enterGate(w, "D", { sealed: false });
    settleClear(w);
    expect(w.profile.heatBest.D).toBe(5);
    expect(w.run.summary.some((l) => l.includes("Heat 5"))).toBe(true);
    w.profile.heatPick = ["dark"];
    enterGate(w, "D", { sealed: false });
    settleClear(w);
    expect(w.profile.heatBest.D).toBe(5);
  });
});

describe("heat in the save", () => {
  it("round-trips the picks, the records and the rift; garbage is bounded", () => {
    const w = createWorld(seeded(1));
    w.profile.heatPick = ["swarm", "dry"];
    w.profile.heatBest = { E: 3, D: 0, C: 7, B: 0, A: 0, S: 1 };
    w.profile.rift = { day: 20803, dayBest: 95, best: 80, clears: 4 };
    const back = parseSave(JSON.parse(JSON.stringify(toSave(w))))!;
    expect(back.profile.heatPick).toEqual(["dry", "swarm"]);
    expect(back.profile.heatBest).toEqual(w.profile.heatBest);
    expect(back.profile.rift).toEqual(w.profile.rift);

    const bad = JSON.parse(JSON.stringify(toSave(w)));
    bad.profile.heatPick = ["fury", "toString", 9];
    bad.profile.heatBest = { E: 1e9, D: -4, constructor: 3 };
    bad.profile.rift = { day: "x", best: -1, clears: 1e99 };
    const p = parseSave(bad)!.profile;
    expect(p.heatPick).toEqual(["fury"]);
    expect(p.heatBest.E).toBe(heatTotal(HEAT_IDS));
    expect(p.heatBest.D).toBe(0);
    for (const r of RANK_IDS) expect(Number.isFinite(p.heatBest[r])).toBe(true);
    expect(p.rift.day).toBe(0);
    expect(p.rift.best).toBe(0);
  });

  it("an old save without these fields loads with them empty", () => {
    const w = createWorld(seeded(1));
    const old = JSON.parse(JSON.stringify(toSave(w)));
    delete old.profile.heatPick;
    delete old.profile.heatBest;
    delete old.profile.rift;
    const p = parseSave(old)!.profile;
    expect(p.heatPick).toEqual([]);
    expect(p.heatBest).toEqual({ E: 0, D: 0, C: 0, B: 0, A: 0, S: 0 });
    expect(p.rift).toEqual({ day: 0, dayBest: 0, best: 0, clears: 0 });
  });

  it("a gate saved mid-run comes back with its heat", () => {
    const w = createWorld(seeded(4));
    w.profile.tips = false;
    w.profile.heatPick = ["haste"];
    enterGate(w, "E", { sealed: false });
    const data = parseSave(JSON.parse(JSON.stringify(toSave(w))))!;
    expect(data.gate?.heat).toEqual(["haste"]);
    const fresh = createWorld(seeded(4));
    applySave(fresh, data);
    expect(fresh.heat).toEqual(["haste"]);
    // An older snapshot without heat resumes at heat 0.
    const snap = snapshotGate(w)!;
    delete snap.heat;
    resumeGate(fresh, snap);
    expect(fresh.heat).toEqual([]);
  });
});
