import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { KINDS, RUSH_WEEK, STEP, type EnemyKind } from "./config";
import { lodgeRecords } from "./records";
import { settleDeath } from "./profile";
import { fieldOf, masterGroups, masterName, masterShort, rosterLine, weekOf, weeklyRounds, weekStart } from "./rushWeek";
import { hurtPlayer, type World } from "./state";
import { parseSave, toSave } from "./save";
import { createWorld, enterRush, step } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 700;
  aimY = 450;
  attackHeld = false;
  axis() {
    return { x: 0, y: 0 };
  }
  consume() {
    return false;
  }
}

function run(w: World, seconds: number): void {
  const c = new FakeControls();
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(w, c, STEP);
}

/** Fell every master on the field and let the rush move on. */
function fellRound(w: World): void {
  w.enemies = [];
  w.spawnQueue = [];
  w.player.hp = w.player.d.maxHp;
  run(w, RUSH_WEEK.rest + 0.6);
}

describe("the weekly rush's roster", () => {
  it("counts weeks from Monday", () => {
    // 2026-12-21 is a Monday, 2026-12-27 the Sunday after it.
    const monday = 20808;
    expect(weekStart(weekOf(monday))).toBe("2026-12-21");
    expect(weekOf(monday + 6)).toBe(weekOf(monday));
    expect(weekOf(monday + 7)).toBe(weekOf(monday) + 1);
  });

  it("deals every weekly master exactly once, in rounds of the set sizes", () => {
    for (let week = 2900; week < 2960; week++) {
      const rounds = weeklyRounds(week);
      expect(rounds.map((r) => r.length)).toEqual(RUSH_WEEK.rounds);
      expect(rounds.flat().sort()).toEqual([...RUSH_WEEK.masters].sort());
      for (const k of rounds.flat()) expect(KINDS[k].boss).toBe(true);
    }
  });

  it("is the same for everyone in a week and changes between weeks", () => {
    expect(weeklyRounds(2920)).toEqual(weeklyRounds(2920));
    const orders = new Set(Array.from({ length: 12 }, (_, i) => JSON.stringify(weeklyRounds(2920 + i))));
    expect(orders.size).toBeGreaterThan(10);
  });

  it("brings Umbra with Lumen", () => {
    expect(fieldOf(["lumen", "herald"])).toEqual(["lumen", "umbra", "herald"]);
  });
});

describe("the weekly rush, played", () => {
  const monday = 20808;

  it("brings this week's masters round by round, then pays, with Marks once a week", () => {
    const w = createWorld(seeded(3));
    w.today = monday + 2;
    w.player.iframes = 1e9;
    enterRush(w, true);
    const rounds = weeklyRounds(weekOf(w.today));
    expect(w.rushWeekly).toBe(true);
    expect(w.rushPlan).toEqual(rounds);
    for (let i = 0; i < rounds.length; i++) {
      const field = [...w.enemies, ...w.spawnQueue].map((e) => e.kind).sort();
      expect(field).toEqual(fieldOf(rounds[i]).sort());
      fellRound(w);
    }
    expect(w.mode).toBe("cleared");
    expect(w.profile.rushWeek.week).toBe(weekOf(w.today));
    expect(w.profile.rushWeek.best).toBeGreaterThan(0);
    expect(w.profile.rushWeek.paid).toBe(true);
    const marks = w.profile.marks;
    expect(marks).toBe(RUSH_WEEK.marks);

    // A second clear the same week pays gold again, but no more Marks.
    enterRush(w, true);
    for (let i = 0; i < rounds.length; i++) fellRound(w);
    expect(w.mode).toBe("cleared");
    expect(w.profile.marks).toBe(marks);
  });

  it("weakens masters who share a round, by how many share it", () => {
    const w = createWorld(seeded(5));
    w.today = monday;
    enterRush(w, true);
    w.enemies = [];
    w.spawnQueue = [];
    w.rushPlan = [["herald"], ["herald", "choir", "magistrate"]];
    w.rushIdx = -1;
    w.towerRest = 0.01;
    run(w, 0.05);
    const alone = w.enemies.find((e) => e.kind === "herald")!;
    const soloHp = alone.maxHp;
    const soloDmg = alone.dmg;
    w.enemies = [];
    w.towerRest = 0.01;
    run(w, 0.05);
    const herald = w.enemies.find((e) => e.kind === "herald")!;
    expect(w.enemies.filter((e) => e.boss).length).toBe(3);
    expect(herald.maxHp).toBe(Math.round(soloHp * RUSH_WEEK.crowdHp[3]));
    expect(herald.dmg).toBe(Math.round(soloDmg * RUSH_WEEK.crowdDmg[3]));
  });

  it("every weekly master fights for a while without breaking the game", () => {
    for (const kind of RUSH_WEEK.masters) {
      const w = createWorld(seeded(11));
      w.today = monday;
      w.player.iframes = 1e9;
      enterRush(w, true);
      w.enemies = [];
      w.spawnQueue = [];
      w.rushPlan = [[kind]];
      // Bring the master on through the rush's own next-round path.
      w.rushIdx = -1;
      w.towerRest = 0.01;
      run(w, 0.1);
      expect(w.enemies.length + w.spawnQueue.length).toBeGreaterThan(0);
      run(w, 20);
      for (const e of w.enemies) {
        expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
      }
    }
  });
});

describe("the weekly rush's names", () => {
  it("names the Eclipse Twins once, and groups them on the boss bar", () => {
    expect(masterName("lumen")).toBe("The Eclipse Twins");
    expect(masterName("umbra")).toBe("The Eclipse Twins");
    expect(masterName("herald")).toBe(KINDS.herald.name);
    const field = (["herald", "lumen", "forgeheart", "umbra"] as EnemyKind[]).map((kind) => ({ kind }));
    expect(masterGroups(field).map((g) => g.map((e) => e.kind))).toEqual([["herald"], ["lumen", "umbra"], ["forgeheart"]]);
    const line = rosterLine(weeklyRounds(2920));
    for (const k of RUSH_WEEK.masters) expect(line).toContain(masterShort(k));
    expect(line).not.toContain("Umbra");
  });

  it("shows this week's best on the Records page, and nothing from an older week", () => {
    const w = createWorld(seeded(2));
    w.today = 20808;
    w.profile.rushWeek = { week: weekOf(w.today), best: 372, paid: true };
    expect(lodgeRecords(w.profile, w.today).find(([k]) => k === "Weekly rush, this week")![1]).toBe("6:12");
    expect(lodgeRecords(w.profile, w.today + 7).find(([k]) => k === "Weekly rush, this week")![1]).toBe("—");
  });

  it("names the master that felled the hunter", () => {
    const w = createWorld(seeded(4));
    w.today = 20808;
    enterRush(w, true);
    w.player.iframes = 0;
    w.profile.potions = 0;
    hurtPlayer(w, 1e6);
    expect(w.mode).toBe("dead");
    settleDeath(w);
    expect(w.run.summary[0]).toContain(masterName(w.rushPlan[0][0]));
  });
});

describe("the weekly rush's record in the save", () => {
  it("survives a save and load, and an older save without it starts empty", () => {
    const w = createWorld(seeded(4));
    w.profile.rushWeek = { week: 2973, best: 412, paid: true };
    const back = parseSave(JSON.parse(JSON.stringify(toSave(w))))!;
    expect(back.profile.rushWeek).toEqual({ week: 2973, best: 412, paid: true });

    const old = JSON.parse(JSON.stringify(toSave(createWorld(seeded(5)))));
    delete old.profile.rushWeek;
    expect(parseSave(old)!.profile.rushWeek).toEqual({ week: 0, best: 0, paid: false });

    const bad = JSON.parse(JSON.stringify(toSave(createWorld(seeded(5)))));
    bad.profile.rushWeek = { week: -4, best: "fast", paid: "yes" };
    expect(parseSave(bad)!.profile.rushWeek).toEqual({ week: 0, best: 0, paid: false });
  });
});
