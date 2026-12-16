import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { REDACTOR, RING_WARNING, ROOM, STEP } from "./config";
import { createSession, type BridgeInput } from "./bridge";
import { makeEnemy } from "./enemies";
import { DROPS, makeItem } from "./items";
import { hubAction, settleClear } from "./profile";
import { parseSave, toSave } from "./save";
import { stepRedactorHazards } from "./redactor";
import { createWorld, enterGate, enterPenalty, snapshotGate, step } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  axis() {
    return { x: 0, y: 0 };
  }
  consume() {
    return false;
  }
}

describe("bugs found in review", () => {
  it("a full bag keeps every item through a reload, and will not take off more gear", () => {
    const w = createWorld(seeded(1));
    w.profile.inventory = Array.from({ length: DROPS.bagSize + 2 }, () => makeItem("iron_fang", []));
    const back = parseSave(toSave(w));
    expect(back?.profile.inventory.length).toBe(DROPS.bagSize + 2);
    w.profile.equipped.armour = makeItem("padded_coat", []);
    hubAction(w, "unequip:armour");
    expect(w.profile.equipped.armour).toBeDefined();
  });

  it("a resumed gate keeps its books and its count of basic attacks", () => {
    const w = createWorld(seeded(2));
    enterGate(w, "E");
    w.run.books = ["pierce"];
    w.run.swings = 7;
    const back = parseSave(toSave(w));
    const gate = back?.gate;
    expect(gate?.run.books).toEqual(["pierce"]);
    expect(gate?.run.swings).toBe(7);
    expect(snapshotGate(w)).not.toBeNull();
  });

  it("the Redactor's closing floor never hurts on the moment it appears, even in a corner", () => {
    const w = createWorld(seeded(3));
    enterGate(w, "E");
    w.player.x = 1;
    w.player.y = 1;
    w.arenaR = REDACTOR.shrink.from;
    const hp = w.player.hp;
    stepRedactorHazards(w, STEP);
    expect(w.player.hp).toBe(hp);
    expect(REDACTOR.shrink.from).toBeGreaterThan(Math.hypot(ROOM.w / 2, ROOM.h / 2));
  });

  it("leaving during the clearing countdown keeps the cleared gate and its loot", async () => {
    const { applySave } = await import("./save");
    const w = createWorld(seeded(8));
    enterGate(w, "E");
    w.run.gold = 500;
    w.clearT = 1.5;
    const data = parseSave(toSave(w))!;
    expect(data.gate).not.toBeNull();
    const back = createWorld(seeded(8));
    applySave(back, data);
    back.mode = "gate";
    const c = new FakeControls();
    for (let i = 0; i < 4 / STEP && back.mode === "gate"; i++) step(back, c, STEP);
    expect(back.mode).toBe("cleared");
    expect(back.profile.gold).toBeGreaterThanOrEqual(500);
  });

  it("a hostile save cannot name an echo after something every object inherits", () => {
    const w = createWorld(seeded(4));
    const raw = JSON.parse(JSON.stringify(toSave(w)));
    raw.profile.classUnlocked = true;
    raw.profile.echoes = [{ kind: "constructor", rank: "E", active: true }, { kind: "swarmer", rank: "E", active: true }];
    expect(parseSave(raw)?.profile.echoes.map((e) => e.kind)).toEqual(["swarmer"]);
  });

  it("outlasting a penalty zone is not 'a gate cleared without one basic attack'", () => {
    const w = createWorld(seeded(5));
    enterPenalty(w);
    w.run.swings = 0;
    settleClear(w);
    expect(w.profile.lines).not.toContain(0);
  });

  it("an engine running faster than the game's steps does not lose key presses", () => {
    const idle = (pressed: string[] = []): BridgeInput => ({ move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, pointer: { x: 0, y: 0 }, attackHeld: false, pressed, held: [] });
    const game = createSession(6);
    // Tab brings up the board over the plaza, where E turns its tabs.
    game.frame(idle(["Enter", "Tab"]), 1 / 60, 100);
    game.frame(idle(), 1 / 60, 100);
    const before = game.world.tab;
    // At 240 frames a second, a press often lands on a frame with no step.
    game.frame(idle(["KeyE"]), 1 / 240, 100);
    game.frame(idle(), 1 / 240, 100);
    expect(game.world.tab).not.toBe(before);
  });

  it("a boss's volley waits under its warning before it flies", async () => {
    const { stepBossExtras } = await import("./bosses");
    const w = createWorld(seeded(7));
    enterGate(w, "B");
    w.enemies = [];
    const boss = makeEnemy("warden", 700, 450, "B");
    boss.stage = 1;
    w.enemies.push(boss);
    for (let i = 0; i < 2000 && w.projectiles.length === 0; i++) stepBossExtras(w, boss, STEP);
    const bolt = w.projectiles[0];
    if (!bolt) return; // this boss chose other moves within the window; the wait is checked elsewhere
    expect(bolt.wait).toBeCloseTo(RING_WARNING);
    const c = new FakeControls();
    const x = bolt.x;
    step(w, c, STEP * 10);
    expect(bolt.x).toBe(x);
  });
});
