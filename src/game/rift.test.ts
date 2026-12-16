import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { RANKS, RIFT } from "./config";
import { dayString, riftBonusOpen, riftPlan, riftUnlocked } from "./rift";
import { settleClear } from "./profile";
import { createWorld, enterRift, snapshotGate } from "./world";

const DAY = 20803;

describe("the Daily Rift", () => {
  it("names days by the calendar, without a clock", () => {
    expect(dayString(0)).toBe("1970-01-01");
    expect(dayString(11016)).toBe("2000-02-29");
    expect(dayString(DAY)).toBe("2026-12-16");
  });

  it("is the same for everyone on a day, whatever the game's own dice", () => {
    const a = createWorld(seeded(1));
    const b = createWorld(seeded(999));
    for (const w of [a, b]) {
      w.today = DAY;
      w.profile.gatesCleared = RIFT.unlock;
      w.profile.tips = false;
      w.player.prog.level = 14;
      enterRift(w);
    }
    expect(JSON.stringify(a.dungeon)).toBe(JSON.stringify(b.dungeon));
    expect(a.heat).toEqual(b.heat);
    expect(a.heat.length).toBe(RIFT.heat);
    expect(a.encounter?.kind).toBe(b.encounter?.kind);
    expect(a.encounter?.roomId).toBe(b.encounter?.roomId);
    expect(a.rank).toBe("C");
  });

  it("changes from day to day, and fits the hunter's rank", () => {
    const plans = Array.from({ length: 8 }, (_, i) => riftPlan(DAY + i, 14));
    expect(new Set(plans.map((p) => JSON.stringify([p.heat, p.encounter, p.dungeon.rooms.map((r) => [r.gx, r.gy])]))).size).toBeGreaterThan(4);
    expect(riftPlan(DAY, 1).rank).toBe("E");
    expect(riftPlan(DAY, 45).rank).toBe("S");
    expect(JSON.stringify(riftPlan(DAY, 14))).toBe(JSON.stringify(riftPlan(DAY, 14)));
  });

  it("opens after a few gates", () => {
    const w = createWorld(seeded(1));
    expect(riftUnlocked(w.profile)).toBe(false);
    w.today = DAY;
    enterRift(w);
    expect(w.mode).toBe("select");
    w.profile.gatesCleared = RIFT.unlock;
    expect(riftUnlocked(w.profile)).toBe(true);
  });

  it("pays its bonus once a day, and keeps the best time", () => {
    const w = createWorld(seeded(3));
    w.today = DAY;
    w.profile.gatesCleared = RIFT.unlock;
    w.profile.tips = false;
    enterRift(w);
    expect(snapshotGate(w)).toBeNull();
    w.rift!.time = 100;
    const gold = w.profile.gold;
    settleClear(w);
    expect(w.profile.marks).toBe(RIFT.marks);
    expect(w.profile.gold - gold).toBeGreaterThanOrEqual(Math.round(RIFT.gold * RANKS.E.xpMult));
    expect(w.profile.rift).toMatchObject({ day: DAY, dayBest: 100, clears: 1 });
    expect(w.profile.records.rift).toBe(100);
    expect(riftBonusOpen(w.profile, DAY)).toBe(false);

    enterRift(w);
    w.rift!.time = 80;
    settleClear(w);
    expect(w.profile.marks).toBe(RIFT.marks);
    expect(w.profile.rift).toMatchObject({ dayBest: 80, clears: 2 });
    expect(w.profile.records.rift).toBe(80);

    w.today = DAY + 1;
    enterRift(w);
    w.rift!.time = 120;
    settleClear(w);
    expect(w.profile.marks).toBe(RIFT.marks * 2);
    expect(w.profile.rift).toMatchObject({ day: DAY + 1, dayBest: 120 });
    expect(w.profile.records.rift).toBe(80);
  });

  it("its clock runs while the gate is fought", async () => {
    const { step } = await import("./world");
    const w = createWorld(seeded(3));
    w.today = DAY;
    w.profile.gatesCleared = RIFT.unlock;
    enterRift(w);
    const still = { mouseX: 0, mouseY: 0, aimX: 0, aimY: 0, attackHeld: false, axis: () => ({ x: 0, y: 0 }), consume: () => false };
    for (let i = 0; i < 120; i++) step(w, still, 1 / 120);
    expect(w.rift!.time).toBeCloseTo(1, 1);
  });
});
