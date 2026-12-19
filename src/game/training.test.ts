import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { ROOM, STEP, TRAIN, VIEW_H } from "./config";
import { ULTIMATES, type PowerId } from "./items";
import type { World } from "./state";
import { commas, DEMOS, demoStrike, DUMMY_LABELS, dummyOf, meterDps, meterHit, meterTick, newMeter } from "./training";
import { hubButtons } from "./ui";
import { createWorld, enterPractice, enterTraining, snapshotGate, step } from "./world";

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

/** Stand the hunter beside the striking dummy, inside its reach. */
function byStriker(w: World): void {
  const s = dummyOf(w, "striker")!;
  w.player.x = w.player.px = s.x - 120;
  w.player.y = w.player.py = s.y;
}

function inTown(): World {
  const w = createWorld(seeded(7));
  w.mode = "select";
  return w;
}

describe("the damage meter", () => {
  it("counts total, hits, crits and the biggest hit", () => {
    const m = newMeter();
    meterHit(m, 100, false);
    meterHit(m, 250, true);
    meterHit(m, 0, true);
    expect(m.total).toBe(350);
    expect(m.hits).toBe(2);
    expect(m.crits).toBe(1);
    expect(m.biggest).toBe(250);
  });

  it("damage a second looks back only over its window, and never divides by less than a second", () => {
    const m = newMeter();
    meterHit(m, 300, false);
    // Half a second in: still divided by a whole second.
    meterTick(m, 0.5);
    expect(meterDps(m)).toBe(300);
    meterTick(m, 1.5);
    expect(meterDps(m)).toBe(150);
    // Past the window the old hit has dropped out.
    meterTick(m, TRAIN.window);
    expect(meterDps(m)).toBe(0);
    expect(m.total).toBe(300);
  });

  it("writes numbers with thousands marked", () => {
    expect(commas(12480)).toBe("12,480");
    expect(commas(999)).toBe("999");
    expect(commas(1234567.4)).toBe("1,234,567");
  });
});

describe("the training ground", () => {
  it("is a row on Adventure > Trials, and every row there fits on the screen", () => {
    const w = inTown();
    w.tab = "trials";
    w.profile.marginFound = true;
    const rows = hubButtons(w).filter((b) => b.kind === "row");
    expect(rows[0].id).toBe("train:enter");
    expect(rows[0].enabled).toBe(true);
    for (const b of rows) expect(b.rect.y + 50).toBeLessThanOrEqual(VIEW_H);
  });

  it("hitting the dummies grants nothing: no experience, gold, loot or kills; and they never fall", () => {
    const w = inTown();
    const xp = w.player.prog.xp;
    const level = w.player.prog.level;
    const gold = w.profile.gold;
    const items = w.profile.inventory.length;
    enterTraining(w);
    expect(w.gateKind).toBe("training");
    expect(w.enemies.map((e) => e.label)).toEqual(Object.values(DUMMY_LABELS));
    const still = dummyOf(w, "still")!;
    // A dummy one hit from falling is filled again rather than killed.
    still.hp = 2;
    const c = new FakeControls();
    c.aimX = still.x;
    c.aimY = still.y;
    w.player.x = still.x - 60;
    w.player.y = still.y;
    c.attackHeld = true;
    run(w, c, 6);
    expect(w.mode).toBe("gate");
    expect(w.training!.meter.hits).toBeGreaterThan(0);
    expect(w.training!.meter.total).toBeGreaterThan(0);
    expect(w.enemies.length).toBe(3);
    for (const e of w.enemies) expect(e.hp).toBeGreaterThan(e.maxHp * TRAIN.refill - 1);
    expect(w.player.prog.xp).toBe(xp);
    expect(w.player.prog.level).toBe(level);
    expect(w.profile.gold).toBe(gold);
    expect(w.profile.inventory.length).toBe(items);
    expect(Object.values(w.profile.kills).reduce((n, k) => n + k, 0)).toBe(0);
    // Never saved as a gate to come back to.
    expect(snapshotGate(w)).toBeNull();
  });

  it("the striking dummy warns, then strikes; the hunter is never killed and pays nothing", () => {
    const w = inTown();
    const gold = w.profile.gold;
    enterTraining(w, "S");
    byStriker(w);
    w.player.hp = 1;
    const c = new FakeControls();
    run(w, c, TRAIN.every + TRAIN.warn + 0.3);
    expect(w.training!.blows).toBe(1);
    // It stood in the ring: not a dodge.
    expect(w.training!.dodged).toBe(0);
    expect(w.mode).toBe("gate");
    // Felled, the hunter is back up at full health, and the blow counts as taken.
    expect(w.player.hp).toBe(w.player.d.maxHp);
    expect(w.training!.taken).toBeGreaterThan(0);
    expect(w.profile.gold).toBe(gold);
  });

  it("blow after blow, damage taken keeps counting (health is never left pinned at one)", () => {
    const w = inTown();
    enterTraining(w, "S");
    byStriker(w);
    const c = new FakeControls();
    run(w, c, TRAIN.every * 8);
    const t = w.training!;
    expect(t.blows).toBeGreaterThanOrEqual(4);
    expect(t.taken).toBeGreaterThan(w.player.d.maxHp);
    expect(w.player.hp).toBeGreaterThan(1);
  });

  it("the striking dummy leaves alone a hunter working on the other dummies", () => {
    const w = inTown();
    enterTraining(w, "S");
    const still = dummyOf(w, "still")!;
    w.player.x = w.player.px = still.x - 60;
    w.player.y = w.player.py = still.y;
    const c = new FakeControls();
    run(w, c, TRAIN.every * 4);
    expect(w.training!.blows).toBe(0);
    expect(w.zones.length).toBe(0);
    expect(w.player.hp).toBe(w.player.d.maxHp);
    // Anywhere a sword's reach round the still dummy is out of the striker's reach.
    const striker = dummyOf(w, "striker")!;
    for (let a = 0; a < 16; a++) {
      const x = still.x + Math.cos((a / 16) * Math.PI * 2) * 150;
      const y = still.y + Math.sin((a / 16) * Math.PI * 2) * 150;
      expect(Math.hypot(x - striker.x, y - striker.y)).toBeGreaterThan(TRAIN.reach);
    }
  });

  it("walking out of the warned ring counts as a dodge", () => {
    const w = inTown();
    enterTraining(w, "S");
    byStriker(w);
    const c = new FakeControls();
    run(w, c, TRAIN.every + 0.05);
    expect(w.zones.length).toBe(1);
    c.move = { x: -1, y: 0 };
    run(w, c, TRAIN.warn + 0.3);
    expect(w.training!.blows).toBe(1);
    expect(w.training!.dodged).toBe(1);
    expect(w.training!.taken).toBe(0);
  });

  it("K resets the meter and every cooldown; L changes the dummies' rank; T leaves with the real cooldown and potions back", () => {
    const w = inTown();
    w.player.ultCd = 33;
    w.profile.potions = 2;
    enterTraining(w, "E");
    w.training!.meter.total = 500;
    w.profile.potions = 0;
    w.player.skillCd.pierce = 5;
    const c = new FakeControls();
    c.press("KeyK");
    run(w, c, 0.1);
    expect(w.training!.meter.total).toBe(0);
    expect(w.player.skillCd.pierce).toBe(0);
    expect(w.profile.potions).toBe(2);
    c.press("KeyL");
    run(w, c, 0.1);
    expect(w.training!.rank).toBe("D");
    expect(w.rank).toBe("D");
    c.press("KeyT");
    run(w, c, 0.1);
    expect(w.mode).toBe("select");
    expect(w.training).toBeNull();
    expect(w.tab).toBe("trials");
    expect(w.player.ultCd).toBe(33);
    expect(w.profile.potions).toBe(2);
  });
});

describe("See Ultimate: every ultimate shows its numbers", () => {
  it("every caption fits its line at 130% text (about 66 monospace characters; 62 kept as margin)", () => {
    for (const plan of Object.values(DEMOS)) for (const c of plan.captions) expect(c.text.length, c.text).toBeLessThanOrEqual(62);
  });

  function play(power: PowerId): World {
    const w = inTown();
    w.tab = "gear";
    enterPractice(w, power);
    const c = new FakeControls();
    // Up to the closing card, which is then read before it goes.
    for (let i = 0; i < Math.round(12 / STEP) && w.practice && !w.practice.card; i++) step(w, c, STEP);
    return w;
  }

  for (const power of Object.keys(ULTIMATES) as PowerId[]) {
    it(`${power}: a closing card with numbers on it`, () => {
      const w = play(power);
      expect(w.practice?.card?.length, power).toBeGreaterThan(0);
      expect(w.practice!.card!.join(" ")).toMatch(/\d/);
      // Shown within twelve seconds, card included.
      expect(w.practice!.age).toBeLessThan(12 - 3.5 + 0.01);
    });
  }

  it("the damaging ultimates count real damage on the foes", () => {
    for (const power of ["ashen_wake", "twin_fang", "trials_end", "hollow_crown", "breakwater", "blank_quill"] as PowerId[]) {
      const s = play(power).practice!.stats;
      expect(s.damage, power).toBeGreaterThan(0);
      expect(s.struck.length, power).toBeGreaterThan(0);
    }
  });

  it("Fang Storm and Final Verdict leave the foes out of reach untouched; Erasure strikes them all", () => {
    let s = play("twin_fang").practice!.stats;
    expect(s.struck.length).toBe(4);
    s = play("trials_end").practice!.stats;
    expect(s.struck.length).toBe(8);
    s = play("blank_quill").practice!.stats;
    expect(s.struck.length).toBe(s.foes);
  });

  it("Untouchable and Cinder Lines: monsters and a boss strike, and every blow does 0", () => {
    for (const power of ["untouched_mantle", "ashen_wake"] as PowerId[]) {
      const w = play(power);
      const s = w.practice!.stats;
      expect(s.blows, power).toBeGreaterThan(0);
      expect(s.carried, power).toBeGreaterThan(0);
      expect(s.landed, power).toBe(0);
      expect(w.player.hp, power).toBe(w.player.d.maxHp);
    }
  });

  it("those same blows land on a hunter the ultimate is not protecting", () => {
    const w = inTown();
    enterPractice(w, "untouched_mantle");
    const p = w.player;
    p.mantleT = 0;
    p.iframes = 0;
    demoStrike(w, w.enemies[4], false);
    expect(w.practice!.stats.landed).toBeGreaterThan(0);
    expect(p.hp).toBeLessThan(p.d.maxHp);
  });

  it("Breakwater hits harder at low health; Favour Called heals and its mark raises the same blow", () => {
    const b = play("breakwater").practice!.stats;
    expect(b.perFire[1]).toBeGreaterThan(b.perFire[0] * 2);
    const f = play("ledgers_favour").practice!.stats;
    expect(f.healed).toBeGreaterThan(0);
    expect(f.flaskTo).toBeGreaterThan(f.flaskFrom);
    expect(f.probes[1]).toBeGreaterThan(f.probes[0]);
  });

  it("Broken Seals shatters guards, stuns the foes and cuts their swings short; Hollow Court's echoes deal the damage", () => {
    const s = play("seal_breaker").practice!.stats;
    expect(s.guards).toBeGreaterThan(0);
    expect(s.stunned).toBe(5);
    expect(s.held).toBe(5);
    expect(s.blows).toBe(0);
    expect(s.bossHeld).toBeGreaterThan(0);
    const c = play("hollow_crown").practice!.stats;
    expect(c.echoes).toBeGreaterThan(0);
  });

  it("the flask the scene empties and refills is given back as it was", () => {
    const w = inTown();
    w.profile.flask.charges = 1;
    enterPractice(w, "ledgers_favour");
    const c = new FakeControls();
    run(w, c, 12);
    expect(w.mode).toBe("select");
    expect(w.profile.flask.charges).toBe(1);
  });
});
