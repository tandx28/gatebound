import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { ROOM, STEP, VIEW_H, VIEW_W } from "./config";
import { HINT_TIME, HINTS, oldHints, stepHints } from "./hints";
import { applySetting } from "./profile";
import { parseSave, toSave } from "./save";
import type { Bounty } from "./bounties";
import { compareItem, hubButtons, PAUSE_PANEL, pauseButtons, pointIn, SYSTEM, trackerEntries, TRACKER_BOUNTIES, wornFor } from "./ui";
import { createWorld, enterGate, step, toSelect, type World } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = ROOM.w / 2 + 400;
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

function bounty(id: string, have: number, goal: number, extra: Partial<Bounty> = {}): Bounty {
  return { id, text: `Bounty ${id}`, goal, have, reward: { gold: 10, xp: 10, marks: 1 }, claimed: false, span: "daily", ...extra };
}

describe("one-time hints", () => {
  it("the first gate raises its hint once, with its sound, and never again", () => {
    const w = createWorld(seeded(3));
    const c = new FakeControls();
    enterGate(w, "E", { sealed: false });
    w.sounds = [];
    run(w, c, 0.05);
    expect(w.hint?.id).toBe("gate");
    expect(w.sounds).toContain("hint");
    expect(w.profile.hintsSeen).toContain("gate");
    run(w, c, HINT_TIME + 0.1);
    expect(w.hint).toBeNull();
    toSelect(w);
    enterGate(w, "E", { sealed: false });
    run(w, c, 0.5);
    expect(w.hint?.id).not.toBe("gate");
  });

  it("switched off, no hint shows and none is used up", () => {
    const w = createWorld(seeded(3));
    applySetting(w, "hints");
    expect(w.profile.hints).toBe(false);
    enterGate(w, "E", { sealed: false });
    run(w, new FakeControls(), 0.5);
    expect(w.hint).toBeNull();
    expect(w.profile.hintsSeen).toEqual([]);
  });

  it("switching hints off takes down the one on screen", () => {
    const w = createWorld(seeded(3));
    enterGate(w, "E", { sealed: false });
    run(w, new FakeControls(), 0.05);
    expect(w.hint).not.toBeNull();
    applySetting(w, "hints");
    expect(w.hint).toBeNull();
  });

  it("waits while a menu is open, and does not age behind it", () => {
    const w = createWorld(seeded(3));
    enterGate(w, "E", { sealed: false });
    w.menu = "pause";
    stepHints(w, 0.1);
    expect(w.hint).toBeNull();
    w.menu = "none";
    stepHints(w, 0.1);
    expect(w.hint?.id).toBe("gate");
    w.menu = "pause";
    stepHints(w, 5);
    expect(w.hint!.t).toBe(HINT_TIME);
  });

  it("one at a time: stat points wait for the gate's hint to go", () => {
    const w = createWorld(seeded(3));
    enterGate(w, "E", { sealed: false });
    w.player.prog.points = 2;
    stepHints(w, STEP);
    expect(w.hint?.id).toBe("gate");
    stepHints(w, HINT_TIME + 0.1);
    stepHints(w, STEP);
    expect(w.hint?.id).toBe("points");
    expect(w.hint!.text).toContain("Press C");
  });

  it("names the player's own key when it has been moved", () => {
    const w = createWorld(seeded(3));
    w.settings.keys.KeyC = "KeyK";
    w.player.prog.points = 1;
    w.mode = "select";
    stepHints(w, STEP);
    expect(w.hint?.text).toContain("Press K");
  });

  it("the town hint shows only with the board closed, and bounties only when one is open", () => {
    const w = createWorld(seeded(3));
    w.profile.hintsSeen = HINTS.map((h) => h.id).filter((id) => id !== "town" && id !== "bounty");
    w.town = { boardOpen: true, near: null, people: [], age: 0, talk: null, at: null, target: null, goal: null, inPortal: null, talks: { mara: 0, dov: 0 } };
    const town = w.town;
    stepHints(w, STEP);
    expect(w.hint).toBeNull();
    town.boardOpen = false;
    stepHints(w, STEP);
    expect(w.hint?.id).toBe("town");
    w.hint = null;
    stepHints(w, STEP);
    expect(w.hint).toBeNull();
    w.profile.bounties = [bounty("a", 0, 3)];
    // Not before the first gate is over: the new hunter's board points at the E gate alone.
    w.profile.tips = true;
    stepHints(w, STEP);
    expect(w.hint).toBeNull();
    w.profile.tips = false;
    stepHints(w, STEP);
    expect((w.hint as World["hint"])?.id).toBe("bounty");
  });

  it("a hint about the board or the plaza never follows the hunter into a gate", () => {
    const w = createWorld(seeded(3));
    w.mode = "select";
    w.hint = { id: "heat", text: "Heat", t: 8 };
    w.mode = "gate";
    stepHints(w, STEP);
    expect(w.hint).toBeNull();
    // One about the hunter itself stays.
    w.hint = { id: "points", text: "Points", t: 8 };
    stepHints(w, STEP);
    expect(w.hint).not.toBeNull();
  });

  it("every hint has a distinct id and short words", () => {
    const w = createWorld(seeded(3));
    expect(new Set(HINTS.map((h) => h.id)).size).toBe(HINTS.length);
    for (const h of HINTS) expect(h.text(w).length).toBeLessThanOrEqual(150);
  });
});

describe("hints in the save", () => {
  it("what was seen and the switch survive a round trip; unknown ids are dropped", () => {
    const w = createWorld(seeded(3));
    w.profile.hintsSeen = ["gate", "town"];
    w.profile.hints = false;
    const raw = JSON.parse(JSON.stringify(toSave(w)));
    raw.profile.hintsSeen.push("constructor", "nonsense", 5);
    const data = parseSave(raw)!;
    expect(data.profile.hintsSeen).toEqual(["gate", "town"]);
    expect(data.profile.hints).toBe(false);
  });

  it("a save from before hints counts the old ones as seen, but not the city's new ones", () => {
    const w = createWorld(seeded(3));
    w.profile.gatesCleared = 4;
    const raw = JSON.parse(JSON.stringify(toSave(w)));
    delete raw.profile.hintsSeen;
    delete raw.profile.hints;
    const data = parseSave(raw)!;
    expect(data.profile.hintsSeen).toEqual(oldHints());
    expect(data.profile.hintsSeen).not.toContain("town");
    expect(data.profile.hintsSeen).not.toContain("bounty");
    expect(data.profile.hints).toBe(true);
  });

  it("a brand-new save from before hints still gets them all", () => {
    const w = createWorld(seeded(3));
    const raw = JSON.parse(JSON.stringify(toSave(w)));
    delete raw.profile.hintsSeen;
    expect(parseSave(raw)!.profile.hintsSeen).toEqual([]);
  });
});

describe("accessibility settings", () => {
  it("text size steps 100, 115, 130 and back; flashing and marks toggle", () => {
    const w = createWorld(seeded(3));
    expect(w.settings.textSize).toBe(1);
    applySetting(w, "text");
    expect(w.settings.textSize).toBe(1.15);
    applySetting(w, "text");
    expect(w.settings.textSize).toBe(1.3);
    applySetting(w, "text");
    expect(w.settings.textSize).toBe(1);
    applySetting(w, "flash");
    applySetting(w, "patterns");
    expect(w.settings.reduceFlash).toBe(true);
    expect(w.settings.patterns).toBe(true);
    expect(w.settingsDirty).toBe(true);
  });

  it("every setting is on the System tab and the pause menu", () => {
    const w = createWorld(seeded(3));
    w.tab = "system";
    for (const list of [hubButtons(w), pauseButtons(w)]) {
      for (const id of ["set:hints", "set:text", "set:flash", "set:patterns", "set:tips", "set:keys", "set:shake"]) expect(list.some((b) => b.id === id)).toBe(true);
    }
  });

  it("each settings row's name fits before its control, and the pause menu holds every row", () => {
    const w = createWorld(seeded(3));
    w.tab = "system";
    // About 8 px a character at the rows' 13 px monospace, plus a gap.
    for (const b of [...hubButtons(w), ...pauseButtons(w)]) {
      if (b.kind !== "setting" || !b.text) continue;
      expect(b.textX! + b.text.length * 8 + 8).toBeLessThanOrEqual(b.rect.x);
    }
    for (const b of pauseButtons(w)) {
      expect(pointIn(PAUSE_PANEL, b.rect.x, b.rect.y)).toBe(true);
      expect(pointIn(PAUSE_PANEL, b.rect.x + b.rect.w, b.rect.y + b.rect.h)).toBe(true);
    }
    // The System tab's save buttons stand clear of the second settings column.
    const save = hubButtons(w).filter((b) => b.id.startsWith("save:"));
    for (const b of save) expect(b.rect.x).toBe(SYSTEM.saveX);
    for (const b of hubButtons(w).filter((b) => b.id.startsWith("set:"))) expect(b.rect.x + b.rect.w).toBeLessThan(SYSTEM.saveX);
    for (const b of hubButtons(w)) expect(b.rect.x + b.rect.w).toBeLessThanOrEqual(VIEW_W);
    for (const b of hubButtons(w)) expect(b.rect.y + b.rect.h).toBeLessThanOrEqual(VIEW_H - 24);
  });
});

describe("the pause menu by keyboard", () => {
  it("arrows move the pick and Enter uses it", () => {
    const w = createWorld(seeded(11));
    const c = new FakeControls();
    w.profile.hints = false;
    enterGate(w, "E", { sealed: false });
    c.press("Escape");
    run(w, c, 0.02);
    expect(w.menu).toBe("pause");
    expect(w.pauseFocus).toBe(0);
    expect(pauseButtons(w).find((b) => b.id === "pause:resume")!.on).toBe(true);
    c.press("ArrowDown");
    run(w, c, 0.02);
    expect(w.pauseFocus).toBe(1);
    c.press("Enter");
    run(w, c, 0.02);
    expect(w.notices.some((n) => n.title === "GAME SAVED")).toBe(true);
    c.press("ArrowUp");
    run(w, c, 0.02);
    c.press("ArrowUp");
    run(w, c, 0.02);
    expect(w.pauseFocus).toBe(2);
    c.press("Escape");
    run(w, c, 0.02);
    c.press("Escape");
    run(w, c, 0.02);
    // Opened again, the pick starts back on Resume.
    expect(w.pauseFocus).toBe(0);
  });
});

describe("item compare", () => {
  it("measures a weapon against the one in hand: damage, crit and perks, in the right direction", () => {
    const w = createWorld(seeded(3));
    const pr = w.profile;
    pr.equipped.weapon = "iron_fang+poison";
    const c = compareItem(pr, "hunters_kris+frost")!;
    expect(c.worn).toBe("iron_fang+poison");
    const damage = c.rows.find((r) => r.label === "Damage")!;
    expect(damage.value).toBe("7");
    expect(damage.delta).toBe("+4");
    expect(damage.better).toBe(true);
    expect(c.rows.find((r) => r.label === "Crit")!.better).toBe(true);
    expect(c.gained).toEqual(["frost"]);
    expect(c.lost).toEqual(["poison"]);
  });

  it("a slower weapon type reads red on swing time, a longer reach green", () => {
    const w = createWorld(seeded(3));
    w.profile.equipped.weapon = "iron_fang";
    const c = compareItem(w.profile, "falchion")!;
    const swing = c.rows.find((r) => r.label === "Swing")!;
    expect(swing.better).toBe(false);
    expect(swing.delta.startsWith("+")).toBe(true);
    expect(c.rows.find((r) => r.label === "Reach")!.better).toBe(true);
  });

  it("an empty slot shows plain numbers; the worn item shows no change", () => {
    const w = createWorld(seeded(3));
    const pr = w.profile;
    pr.equipped.weapon = undefined;
    pr.equipped.weapon2 = undefined;
    const bare = compareItem(pr, "iron_fang")!;
    expect(bare.worn).toBeNull();
    expect(bare.rows.every((r) => r.delta === "" && r.better === null)).toBe(true);
    pr.equipped.weapon = "iron_fang";
    const self = compareItem(pr, "iron_fang")!;
    expect(self.isWorn).toBe(true);
    expect(self.rows.every((r) => r.better === null)).toBe(true);
  });

  it("compares against the weapon in hand, falling back to the other", () => {
    const w = createWorld(seeded(3));
    const pr = w.profile;
    pr.equipped.weapon = "iron_fang";
    pr.equipped.weapon2 = "falchion";
    pr.activeWeapon = 1;
    expect(wornFor(pr, "gale_knife")).toBe("falchion");
    pr.equipped.weapon2 = undefined;
    expect(wornFor(pr, "gale_knife")).toBe("iron_fang");
    expect(compareItem(pr, "no_such_item")).toBeNull();
  });
});

describe("quest tracker", () => {
  it("the main quest first, then at most two unclaimed bounties, unfinished before finished", () => {
    const w = createWorld(seeded(3));
    const pr = w.profile;
    pr.bounties = [bounty("done", 5, 5), bounty("claimed", 1, 5, { claimed: true }), bounty("a", 1, 5), bounty("week", 0, 9, { span: "weekly" })];
    const t = trackerEntries(pr);
    expect(t[0].kind).toBe("main");
    expect(t.length).toBe(1 + TRACKER_BOUNTIES);
    expect(t.slice(1).map((e) => e.text)).toEqual(["Bounty a", "Bounty week"]);
    expect(t[2].head).toBe("WEEKLY CONTRACT");
  });

  it("a finished main chain leaves only bounties; nothing at all leaves it empty", () => {
    const w = createWorld(seeded(3));
    w.profile.quests.main = 999;
    expect(trackerEntries(w.profile)).toEqual([]);
    w.profile.bounties = [bounty("x", 7, 5)];
    expect(trackerEntries(w.profile)).toEqual([{ kind: "bounty", head: "DAILY BOUNTY", text: "Bounty x", have: 5, goal: 5, count: "5 / 5" }]);
  });
});
