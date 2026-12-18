import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { STEP, TOWNLIFE, VIEW_H, VIEW_W } from "./config";
import { BUILDINGS, TOWN_REACH } from "./hub";
import { makeItem } from "./items";
import { hubAction } from "./profile";
import { parseSave, toSave } from "./save";
import { HUB_TABS, SECTIONS, sectionOf, visibleSections, visibleTabs, type World } from "./state";
import { BUILDING_TAB, enterPortal } from "./town";
import { bagView, compareItem, DOLL, DOLL_SLOTS, hubButtons, previewItem } from "./ui";
import { createWorld, step, toSelect } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  move = { x: 0, y: 0 };
  private presses = new Set<string>();
  axis() {
    return this.move;
  }
  press(...codes: string[]) {
    for (const c of codes) this.presses.add(c);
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

function plaza(): World {
  const w = createWorld(seeded(5));
  toSelect(w);
  w.pendingDialogue = [];
  w.dialogue = null;
  w.town!.boardOpen = false;
  return w;
}

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the board's sections", () => {
  it("files every page under exactly one section, and the town's panels are pages too", () => {
    for (const tab of HUB_TABS) expect(SECTIONS.filter((s) => s.tabs.includes(tab)).length).toBe(1);
    expect(sectionOf("merchant")).toBe("market");
    expect(sectionOf("bounties")).toBe("journal");
    expect(sectionOf("lodge")).toBe("journal");
    expect(sectionOf("gear")).toBe("hunter");
  });

  it("shows Echoes only to an Echo Caller", () => {
    const w = createWorld(seeded(1));
    expect(visibleSections(w)).not.toContain("echoes");
    expect(visibleTabs(w)).not.toContain("echoes");
    w.profile.classUnlocked = true;
    w.profile.cls = "echo";
    expect(visibleSections(w)).toContain("echoes");
  });

  it("a section button goes to its first page, and its pages show as a second row", () => {
    const w = createWorld(seeded(1));
    toSelect(w);
    hubAction(w, "section:journal");
    expect(w.tab).toBe("quests");
    const pages = hubButtons(w).filter((b) => b.kind === "page").map((b) => b.id);
    expect(pages).toEqual(["tab:quests", "tab:bounties", "tab:story", "tab:bestiary", "tab:lodge", "tab:trophies"]);
    hubAction(w, "tab:bounties");
    expect(w.tab).toBe("bounties");
    // A one-page section has no second row.
    hubAction(w, "section:system");
    expect(hubButtons(w).some((b) => b.kind === "page")).toBe(false);
  });

  it("each building opens its own page", () => {
    expect(BUILDING_TAB.smithy).toBe("shop");
    expect(BUILDING_TAB.shrine).toBe("skills");
    expect(BUILDING_TAB.archive).toBe("bounties");
    expect(BUILDING_TAB.association).toBe("gates");
    expect(BUILDING_TAB.lodge).toBe("lodge");
  });
});

describe("the heat picker", () => {
  it("is one HEAT button under the cards, opening a window of toggles over them", () => {
    const w = createWorld(seeded(1));
    toSelect(w);
    w.tab = "gates";
    const closed = hubButtons(w);
    expect(closed.filter((b) => b.id.startsWith("heat:")).length).toBe(0);
    expect(closed.find((b) => b.id === "heatpanel")!.label).toBe("HEAT 0");
    hubAction(w, "heatpanel");
    expect(w.heatOpen).toBe(true);
    const open = hubButtons(w);
    // The cards are not clickable behind the window.
    expect(open.some((b) => b.kind === "card")).toBe(false);
    w.profile.heatPick = ["fury", "haste"];
    hubAction(w, "heatpanel");
    expect(w.heatOpen).toBe(false);
    expect(hubButtons(w).find((b) => b.id === "heatpanel")!.label).toBe("HEAT 4");
    // Another page closes it.
    hubAction(w, "heatpanel");
    hubAction(w, "tab:trials");
    expect(w.heatOpen).toBe(false);
  });
});

describe("the Equipment page's figure", () => {
  function geared(): World {
    const w = createWorld(seeded(2));
    toSelect(w);
    w.tab = "gear";
    w.profile.equipped.weapon = makeItem("militia_sword", []);
    w.profile.inventory = [makeItem("iron_fang", []), makeItem("padded_coat", []), makeItem("focus_ring", []), makeItem("kingfisher", [])];
    return w;
  }

  it("has a box for every slot, inside its window and clear of each other", () => {
    const rects = Object.values(DOLL_SLOTS);
    for (const r of rects) {
      expect(r.x).toBeGreaterThanOrEqual(DOLL.x);
      expect(r.x + r.w).toBeLessThanOrEqual(DOLL.x + DOLL.w);
      expect(r.y + r.h).toBeLessThanOrEqual(DOLL.y + DOLL.h);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false);
  });

  it("lists only what fits the slot picked: weapons for either hand, the coat for the body", () => {
    const w = geared();
    const names = () => bagView(w).map((v) => v.owned);
    expect(names().sort()).toEqual(["iron_fang", "kingfisher"]);
    hubAction(w, "doll:armour");
    expect(names()).toEqual(["padded_coat"]);
    hubAction(w, "doll:weapon2");
    expect(names().sort()).toEqual(["iron_fang", "kingfisher"]);
    hubAction(w, "doll:accessory");
    expect(names()).toEqual(["focus_ring"]);
    // The bag beside the figure: one EQUIP per item that fits, into the slot picked.
    expect(hubButtons(w).filter((b) => b.id.startsWith("equipto:")).map((b) => b.id)).toEqual(["equipto:accessory:2"]);
  });

  it("wears a weapon in the off hand when that slot is picked, and puts the old one back in the bag", () => {
    const w = geared();
    hubAction(w, "doll:weapon2");
    hubAction(w, "equipto:weapon2:3");
    expect(w.profile.equipped.weapon2).toBe("kingfisher");
    expect(w.profile.equipped.weapon).toBe("militia_sword");
    hubAction(w, "equipto:weapon2:0");
    expect(w.profile.equipped.weapon2).toBe("iron_fang");
    expect(w.profile.inventory).toContain("kingfisher");
    // Armour never goes in a hand.
    const coat = w.profile.inventory.indexOf("padded_coat");
    hubAction(w, `equipto:weapon:${coat}`);
    expect(w.profile.equipped.weapon).toBe("militia_sword");
  });

  it("compares against what is in the slot picked", () => {
    const w = geared();
    w.profile.equipped.weapon2 = makeItem("short_bow", []);
    expect(compareItem(w.profile, "iron_fang", "weapon2")!.worn).toBe("short_bow");
    expect(compareItem(w.profile, "iron_fang", "weapon")!.worn).toBe("militia_sword");
  });

  it("keeps every button on screen and apart, with each slot picked", () => {
    const w = geared();
    w.profile.inventory = Array.from({ length: 20 }, () => makeItem("iron_fang", []));
    for (const slot of ["weapon", "weapon2", "armour", "accessory"] as const) {
      hubAction(w, `doll:${slot}`);
      const bs = hubButtons(w);
      for (const b of bs) {
        expect(b.rect.x).toBeGreaterThanOrEqual(0);
        expect(b.rect.x + b.rect.w).toBeLessThanOrEqual(VIEW_W);
        expect(b.rect.y + b.rect.h).toBeLessThanOrEqual(VIEW_H - 30);
      }
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) expect(overlap(bs[i].rect, bs[j].rect), `${bs[i].id} / ${bs[j].id}`).toBe(false);
    }
  });
});

describe("the board in the plaza", () => {
  it("Esc closes it, and the weapon preview goes with it", () => {
    const w = plaza();
    const c = new FakeControls();
    w.profile.equipped.weapon = makeItem("militia_sword", []);
    w.town!.boardOpen = true;
    w.tab = "shop";
    expect(previewItem(w)).toBe("militia_sword");
    c.press("Escape");
    run(w, c, 0.02);
    expect(w.town!.boardOpen).toBe(false);
    expect(previewItem(w)).toBeNull();
    expect(w.heatOpen).toBe(false);
  });

  it("walking away from the building whose board is open closes it", () => {
    const w = plaza();
    const c = new FakeControls();
    const smithy = BUILDINGS.find((b) => b.id === "smithy")!;
    w.player.x = w.player.px = smithy.door.x;
    w.player.y = w.player.py = smithy.door.y;
    run(w, c, 0.02);
    c.press("KeyE");
    run(w, c, 0.02);
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("shop");
    // A short shuffle stays open.
    c.move = { x: 1, y: 0 };
    run(w, c, 0.05);
    expect(w.town!.boardOpen).toBe(true);
    // Walk on: it closes once past the door's reach and a margin.
    run(w, c, 2);
    expect(w.town!.boardOpen).toBe(false);
    expect(Math.hypot(w.player.x - smithy.door.x, w.player.y - smithy.door.y)).toBeGreaterThan(TOWN_REACH + TOWNLIFE.leave - 10);
  });
});

describe("the way back to the margin", () => {
  it("is one click from Adventure once found", () => {
    const w = createWorld(seeded(1));
    toSelect(w);
    w.tab = "gates";
    expect(hubButtons(w).some((b) => b.id === "gate:margin")).toBe(false);
    w.profile.marginFound = true;
    const b = hubButtons(w).find((x) => x.id === "gate:margin")!;
    expect(b.enabled).toBe(true);
    expect(hubAction(w, "gate:margin")).toBe("margin");
    w.tab = "trials";
    expect(hubButtons(w).some((x) => x.id === "gate:margin")).toBe(true);
  });

  it("is reachable from the Trials portal in the plaza, even below the tower's rank", () => {
    const w = plaza();
    w.profile.hunterRank = "E";
    enterPortal(w, "trials");
    expect(w.town!.boardOpen).toBe(false);
    w.profile.marginFound = true;
    enterPortal(w, "trials");
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("trials");
    expect(hubButtons(w).find((b) => b.id === "gate:margin")!.enabled).toBe(true);
  });

  it("is found again on loading a save that beat or met the Redactor before the flag existed", () => {
    for (const mark of ["title", "quill", "kill"] as const) {
      const w = createWorld(seeded(1));
      const raw = JSON.parse(JSON.stringify(toSave(w)));
      delete raw.profile.marginFound;
      if (mark === "title") raw.profile.titles = ["unstruck"];
      if (mark === "quill") raw.profile.mythics = ["blank_quill"];
      if (mark === "kill") raw.profile.kills = { redactor: 1 };
      expect(parseSave(raw)!.profile.marginFound, mark).toBe(true);
    }
    const plain = JSON.parse(JSON.stringify(toSave(createWorld(seeded(1)))));
    expect(parseSave(plain)!.profile.marginFound).toBe(false);
  });
});
