import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { STEP, TOWNLIFE } from "./config";
import { CUTSCENES, MAX_SCENE, roomStaged, sceneLength, seenScenes, SKIP_HOLD } from "./cutscenes";
import { BUILDINGS, PORTALS, TOWN, TOWN_PROPS, TOWN_SPAWN } from "./hub";
import { applySave, parseSave, toSave } from "./save";
import { sectionOf, visibleTabs, type World } from "./state";
import { CHAPTERS, TOWN_TALK } from "./story";
import { besidePortal, chapterOf, closeBoard, enterTown, openBoard, openBuilding, talkTo, FOLK_PATHS, folkCount, townBadges, townRects, walkTo } from "./town";
import { makeItem } from "./items";
import { previewWeapon } from "./ui";
import { createWorld, enterGate, step, toSelect } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  move = { x: 0, y: 0 };
  down = new Set<string>();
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
  held(code: string) {
    return this.down.has(code);
  }
}

function run(w: World, c: Controls, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(w, c, STEP);
}

/** A hunter back in the plaza after a gate, with nothing waiting to be said. */
function plaza(): { w: World; c: FakeControls } {
  const w = createWorld(seeded(5));
  toSelect(w);
  w.pendingDialogue = [];
  w.dialogue = null;
  w.town!.boardOpen = false;
  return { w, c: new FakeControls() };
}

function standAt(w: World, x: number, y: number): void {
  w.player.x = w.player.px = x;
  w.player.y = w.player.py = y;
}

describe("the plaza between gates", () => {
  it("is there after a gate, with the hunter beside the gate portal, and gone inside one", () => {
    const { w } = plaza();
    expect(w.mode).toBe("select");
    expect(w.town).not.toBeNull();
    expect(w.town!.boardOpen).toBe(false);
    expect(w.player.x).toBe(besidePortal().x);
    expect(w.player.y).toBe(besidePortal().y);
    // Beside, not inside: arriving must not open the portal at once.
    const g = PORTALS[0];
    expect(Math.hypot(w.player.x - g.x, w.player.y - g.y)).toBeGreaterThan(g.r);
    enterGate(w, "E");
    expect(w.town).toBeNull();
  });

  it("in New Game+ Mara and Dov talk to the veteran, not to a new Rank E", () => {
    const { w } = plaza();
    w.profile.cycle = 2;
    w.profile.quests.main = 0;
    talkTo(w, "mara");
    const said = w.dialogue!.lines[0].text;
    expect(TOWN_TALK.mara.lines.at(-1)).toContain(said);
    expect(said).not.toContain("Rank E. My advice");
  });

  it("a door this hunter cannot use yet says so, and never opens some other page", () => {
    const { w } = plaza();
    w.profile.classUnlocked = false;
    openBuilding(w, "echoyard");
    expect(w.town!.boardOpen).toBe(false);
    expect(w.notices.at(-1)?.title).toBe("ECHO YARD");
    w.profile.classUnlocked = true;
    w.profile.cls = "echo";
    openBuilding(w, "echoyard");
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("echoes");
  });

  it("starts at the spawn point after the title screen, and the bridge-free world starts without one", () => {
    const w = createWorld(seeded(1));
    expect(w.town).toBeNull();
    w.mode = "title";
    const c = new FakeControls();
    c.press("Enter");
    step(w, c, STEP);
    expect(w.town).not.toBeNull();
    expect(w.player.x).toBe(TOWN_SPAWN.x);
    expect(w.player.y).toBe(TOWN_SPAWN.y);
  });

  it("story waiting on arrival opens the board for it", () => {
    const w = createWorld(seeded(1));
    w.pendingDialogue = ["m2"];
    toSelect(w);
    expect(w.dialogue).not.toBeNull();
    expect(w.town!.boardOpen).toBe(true);
  });

  it("walls stop the hunter: buildings, props and the plaza's edge", () => {
    const { w, c } = plaza();
    const assoc = BUILDINGS.find((b) => b.id === "association")!;
    standAt(w, 1100, 500);
    c.move = { x: 0, y: -1 };
    run(w, c, 2);
    expect(w.player.y).toBeGreaterThanOrEqual(assoc.y + assoc.h / 2 + w.player.radius - 0.01);
    expect(w.player.x).toBeCloseTo(1100, 0);

    const lantern = TOWN_PROPS.find((p) => p.kind === "lantern")!;
    standAt(w, lantern.x - 100, lantern.y);
    c.move = { x: 1, y: 0 };
    run(w, c, 0.5);
    expect(Math.hypot(w.player.x - lantern.x, w.player.y - lantern.y)).toBeGreaterThanOrEqual(lantern.r + w.player.radius - 0.01);

    standAt(w, 1200, TOWN.h - 100);
    c.move = { x: 0, y: 1 };
    run(w, c, 2);
    expect(w.player.y).toBeLessThanOrEqual(TOWN.h - TOWNLIFE.edge);
  });

  it("walks at the hunter's pace, and dashes", () => {
    const { w, c } = plaza();
    standAt(w, 1000, 950);
    c.move = { x: 1, y: 0 };
    run(w, c, 0.5);
    const walked = w.player.x - 1000;
    expect(walked).toBeCloseTo(w.player.d.moveSpeed * 0.5, -1);
    standAt(w, 1000, 950);
    c.press("Space");
    run(w, c, 0.5);
    expect(w.player.x - 1000).toBeGreaterThan(walked + 50);
  });

  it("knows what is in reach: a door, a portal, or Mara", () => {
    const { w, c } = plaza();
    const smithy = BUILDINGS.find((b) => b.id === "smithy")!;
    standAt(w, smithy.door.x + 30, smithy.door.y - 60);
    step(w, c, STEP);
    expect(w.town!.near).toBe("smithy");
    expect(w.town!.talk).toBeNull();
    standAt(w, 1300, 460);
    step(w, c, STEP);
    expect(w.town!.talk).toBe("mara");
    expect(w.town!.near).toBeNull();
    standAt(w, 1200, 1050);
    step(w, c, STEP);
    expect(w.town!.near).toBeNull();
  });

  it("E at a door opens that building's first tab; the Lodge, Trophy Hall and merchant open their own panels", () => {
    for (const [id, tab] of [["smithy", "shop"], ["shrine", "skills"], ["association", "gates"], ["archive", "bounties"], ["apothecary", "supplies"], ["lodge", "lodge"], ["trophies", "trophies"], ["merchant", "merchant"]] as const) {
      const { w, c } = plaza();
      const b = BUILDINGS.find((x) => x.id === id)!;
      standAt(w, b.door.x, b.door.y);
      step(w, c, STEP);
      expect(w.town!.near).toBe(id);
      c.press("KeyE");
      step(w, c, STEP);
      expect(w.town!.boardOpen).toBe(true);
      expect(w.town!.at).toBe(id);
      expect(w.tab).toBe(tab);
    }
  });

  it("walking into the gate portal opens the Gates tab, once per step in", () => {
    const { w, c } = plaza();
    w.tab = "shop";
    c.move = { x: 0, y: -1 };
    run(w, c, 0.5);
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("gates");
    expect(w.sounds).toContain("portal");
    // Put away while still in the ring: it stays away.
    c.move = { x: 0, y: 0 };
    c.press("Escape");
    run(w, c, 0.5);
    expect(w.town!.boardOpen).toBe(false);
  });

  it("has one portal, open to every hunter, leading to the whole Adventure section", () => {
    expect(PORTALS.length).toBe(1);
    // A fresh Rank E hunter walks in from the north side too: the ring opens from any side.
    const { w, c } = plaza();
    const g = PORTALS[0];
    standAt(w, g.x, g.y - g.r - 20);
    c.move = { x: 0, y: 1 };
    run(w, c, 0.4);
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("gates");
    expect(sectionOf(w.tab)).toBe("adventure");
    // Trials is one page over, in the same section.
    expect(visibleTabs(w)).toContain("trials");
    expect(sectionOf("trials")).toBe("adventure");
  });

  it("Tab opens and closes the board; Esc closes it, and with it closed opens the pause menu", () => {
    const { w, c } = plaza();
    c.press("Tab");
    step(w, c, STEP);
    expect(w.town!.boardOpen).toBe(true);
    expect(w.menu).toBe("none");
    c.press("Tab");
    step(w, c, STEP);
    expect(w.town!.boardOpen).toBe(false);
    c.press("Tab");
    step(w, c, STEP);
    c.press("Escape");
    step(w, c, STEP);
    expect(w.town!.boardOpen).toBe(false);
    expect(w.menu).toBe("none");
    c.press("Escape");
    step(w, c, STEP);
    expect(w.menu).toBe("pause");
    // C still opens the status window in town.
    c.press("Escape");
    step(w, c, STEP);
    c.press("KeyC");
    step(w, c, STEP);
    expect(w.menu).toBe("status");
  });

  it("the shop's turning weapon is drawn only while the board is open on it", () => {
    const { w, c } = plaza();
    w.profile.equipped.weapon = makeItem("militia_sword", []);
    const shopOpen = () => {
      openBoard(w, "shop");
      expect(previewWeapon(w)).toBe(w.profile.equipped.weapon);
    };
    // Each way the board can close takes the preview with it.
    shopOpen();
    c.press("Escape");
    step(w, c, STEP);
    expect(w.town!.boardOpen).toBe(false);
    expect(w.tab).toBe("shop");
    expect(previewWeapon(w)).toBeNull();
    shopOpen();
    c.press("Tab");
    step(w, c, STEP);
    expect(previewWeapon(w)).toBeNull();
    shopOpen();
    closeBoard(w);
    expect(previewWeapon(w)).toBeNull();
    // Left on the shop tab, a fresh arrival in the plaza shows none either.
    w.tab = "gear";
    enterTown(w);
    w.town!.boardOpen = false;
    expect(previewWeapon(w)).toBeNull();
    // Nor while a scene plays over an open board.
    shopOpen();
    w.cutscene = { id: "town_intro", beat: 0, t: 0, hold: 0, flash: 0 } as never;
    expect(previewWeapon(w)).toBeNull();
  });

  it("the board's keys only work with the board open", () => {
    const { w, c } = plaza();
    c.press("Digit1");
    step(w, c, STEP);
    expect(w.mode).toBe("select");
    c.press("Tab");
    step(w, c, STEP);
    c.press("Digit1");
    step(w, c, STEP);
    expect(w.mode).toBe("gate");
  });

  it("R in town goes back into the last kind of gate entered", () => {
    const { w, c } = plaza();
    // With none yet, R brings up the Gates tab.
    c.press("KeyR");
    step(w, c, STEP);
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("gates");
    c.press("Digit2");
    step(w, c, STEP);
    expect(w.mode).toBe("gate");
    expect(w.rank).toBe("D");
    expect(w.profile.lastGate).toBe("gate:D");
    toSelect(w);
    w.pendingDialogue = [];
    w.dialogue = null;
    w.town!.boardOpen = false;
    c.press("KeyR");
    step(w, c, STEP);
    expect(w.mode).toBe("gate");
    expect(w.rank).toBe("D");
  });

  it("nothing swings, casts or drinks in town", () => {
    const { w, c } = plaza();
    const potions = w.profile.potions;
    c.attackHeld = true;
    c.press("KeyQ", "KeyF", "KeyY", "Mouse0");
    run(w, c, 0.5);
    expect(w.player.attackT).toBe(0);
    expect(w.profile.potions).toBe(potions);
    expect(w.attackLatched).toBe(true);
  });

  it("a click on a building walks the hunter there and opens it", () => {
    const { w, c } = plaza();
    const smithy = BUILDINGS.find((b) => b.id === "smithy")!;
    standAt(w, 700, 900);
    c.aimX = smithy.x;
    c.aimY = smithy.y;
    c.press("Mouse0");
    run(w, c, 4);
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("shop");
    expect(Math.hypot(w.player.x - smithy.door.x, w.player.y - smithy.door.y)).toBeLessThan(20);
  });

  it("a movement key takes over from walking by itself", () => {
    const { w, c } = plaza();
    walkTo(w, 400, 1000);
    expect(w.town!.target).not.toBeNull();
    c.move = { x: 1, y: 0 };
    step(w, c, STEP);
    expect(w.town!.target).toBeNull();
  });
});

describe("the people of Veyra", () => {
  it("Mara and Dov have two or three lines for every chapter and for after the story", () => {
    for (const who of ["mara", "dov"] as const) {
      expect(TOWN_TALK[who].lines.length).toBe(CHAPTERS.length + 1);
      for (const set of TOWN_TALK[who].lines) {
        expect(set.length).toBeGreaterThanOrEqual(2);
        expect(set.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it("E beside Mara brings her line for the chapter, then the next one", () => {
    const { w, c } = plaza();
    w.profile.quests.main = 2;
    expect(chapterOf(w.profile)).toBe(1);
    standAt(w, 1300, 460);
    step(w, c, STEP);
    c.press("KeyE");
    step(w, c, STEP);
    expect(w.dialogue?.lines[0].text).toBe(TOWN_TALK.mara.lines[1][0]);
    expect(w.town!.boardOpen).toBe(false);
    c.press("KeyE");
    step(w, c, STEP);
    expect(w.dialogue).toBeNull();
    c.press("KeyE");
    step(w, c, STEP);
    expect(w.dialogue?.lines[0].text).toBe(TOWN_TALK.mara.lines[1][1]);
  });

  it("Mara turns to watch the hunter come near", () => {
    const { w, c } = plaza();
    standAt(w, 1300, 600);
    step(w, c, STEP);
    const mara = w.town!.people.find((p) => p.who === "mara")!;
    expect(mara.facing).toBeCloseTo(Math.PI / 2, 1);
    standAt(w, 1100, 400);
    step(w, c, STEP);
    expect(Math.abs(mara.facing)).toBeGreaterThan(3);
  });

  it("more townsfolk walk the plaza at higher ranks", () => {
    const { w } = plaza();
    const at = (rank: "E" | "C" | "S") => {
      w.profile.hunterRank = rank;
      enterTown(w);
      return w.town!.people.filter((p) => p.who === "folk").length;
    };
    expect(at("E")).toBe(TOWNLIFE.folk);
    expect(at("C")).toBeGreaterThan(TOWNLIFE.folk);
    expect(at("S")).toBe(folkCount(w.profile));
    expect(at("S")).toBeLessThanOrEqual(TOWNLIFE.folkMax);
  });

  it("their paths stay clear of buildings, props and portals", () => {
    const solid = (x: number, y: number) =>
      townRects().some((r) => x > r.x - 16 && x < r.x + r.w + 16 && y > r.y - 16 && y < r.y + r.h + 16) ||
      TOWN_PROPS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r + 16) ||
      PORTALS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r + 16);
    for (const path of FOLK_PATHS) {
      path.forEach(([ax, ay], i) => {
        const [bx, by] = path[(i + 1) % path.length];
        for (let t = 0; t <= 1; t += 0.02) {
          const x = ax + (bx - ax) * t;
          const y = ay + (by - ay) * t;
          expect(solid(x, y), `${x},${y}`).toBe(false);
          expect(x > TOWNLIFE.edge && x < TOWN.w - TOWNLIFE.edge && y > TOWNLIFE.edge && y < TOWN.h - TOWNLIFE.edge).toBe(true);
        }
      });
    }
  });

  it("they walk, with where they were a step ago for drawing, and use none of the game's dice", () => {
    const { w, c } = plaza();
    const before = w.rng();
    const again = createWorld(seeded(5));
    toSelect(again);
    again.rng();
    const folk = w.town!.people.find((p) => p.who === "folk")!;
    const x0 = folk.x;
    const y0 = folk.y;
    run(w, c, 1);
    expect(Math.hypot(folk.x - x0, folk.y - y0)).toBeGreaterThan(30);
    expect(Math.hypot(folk.x - folk.px, folk.y - folk.py)).toBeGreaterThan(0);
    // The plaza drew nothing from w.rng: both worlds roll the same next number.
    run(again, c, 1);
    expect(w.rng()).toBe(again.rng());
    expect(before).toBeTypeOf("number");
  });
});

describe("the plaza's first-visit scene", () => {
  it("is short, in the town, and listed for replay once seen", () => {
    expect(CUTSCENES.town_intro.stage).toBe("town");
    expect(sceneLength("town_intro")).toBeLessThan(20);
    expect(sceneLength("town_intro")).toBeLessThan(MAX_SCENE);
    const w = createWorld(seeded(1));
    expect(seenScenes(w.profile)).not.toContain("town_intro");
    w.profile.scenesSeen.push("town_intro");
    expect(seenScenes(w.profile)).toContain("town_intro");
  });

  it("keeps everyone in clear view: nothing solid stands between an actor and the camera", () => {
    // The camera looks north from the south, so anything a little south of an
    // actor (larger y) and overlapping it sideways hides it.
    const solids = [
      ...BUILDINGS.map((b) => ({ x0: b.x - b.w / 2, x1: b.x + b.w / 2, y0: b.y - b.h / 2, y1: b.y + b.h / 2 })),
      ...TOWN_PROPS.map((p) => ({ x0: p.x - p.r, x1: p.x + p.r, y0: p.y - p.r, y1: p.y + p.r })),
    ];
    const points: [number, number][] = [];
    for (const beat of CUTSCENES.town_intro.beats) for (const cue of beat.cues ?? []) for (const pt of [cue.at, cue.to]) if (pt) points.push(pt);
    expect(points.length).toBeGreaterThan(3);
    for (const [x, y] of points) {
      for (const s of solids) {
        const sideways = x > s.x0 - 30 && x < s.x1 + 30;
        const inFront = s.y1 > y - 40 && s.y0 < y + 260;
        expect(sideways && inFront, `actor at ${x},${y} hidden by ${JSON.stringify(s)}`).toBe(false);
      }
    }
  });

  it("plays once, on the first visit after the first gate, and can be skipped", () => {
    const { w, c } = plaza();
    w.specialScenes = true;
    w.profile.introSeen = true;
    // Still in the first gate's tips: not yet.
    w.profile.tips = true;
    step(w, c, STEP);
    expect(w.cutscene).toBeNull();
    w.profile.tips = false;
    step(w, c, STEP);
    expect(w.cutscene?.id).toBe("town_intro");
    c.down.add("Escape");
    run(w, c, SKIP_HOLD + 0.1);
    c.down.clear();
    expect(w.cutscene).toBeNull();
    toSelect(w);
    w.pendingDialogue = [];
    run(w, c, 0.2);
    expect(w.cutscene).toBeNull();
    // And it survives the save.
    const back = parseSave(JSON.parse(JSON.stringify(toSave(w))))!;
    expect(back.profile.scenesSeen).toContain("town_intro");
  });

  it("the bot and the tests, without scenes, never see it", () => {
    const { w, c } = plaza();
    w.profile.introSeen = true;
    w.profile.tips = false;
    run(w, c, 0.2);
    expect(w.cutscene).toBeNull();
  });
});

describe("badges and the save", () => {
  it("badges the shrine for unspent points and the notice board for unseen scenes", () => {
    const { w, c } = plaza();
    w.player.prog.points = 0;
    w.profile.gold = 0;
    w.profile.storyRead = seenScenes(w.profile).length;
    expect(townBadges(w)).toEqual([]);
    w.player.prog.points = 2;
    expect(townBadges(w)).toContain("shrine");
    w.profile.introSeen = true;
    expect(townBadges(w)).toContain("archive");
    // Looking at the Story tab clears it.
    w.tab = "story";
    w.town!.boardOpen = true;
    step(w, c, STEP);
    expect(townBadges(w)).not.toContain("archive");
  });

  it("badges the Association for a bounty ready to claim, and the smithy for stock the hunter can afford", () => {
    const { w } = plaza();
    w.profile.bounties = [{ id: "x", text: "t", goal: 1, have: 1, reward: { gold: 0, xp: 0, marks: 0 }, claimed: false, span: "daily" }];
    expect(townBadges(w)).toContain("association");
    w.profile.gold = 1e9;
    w.profile.shop.stock = ["iron_fang"];
    w.profile.inventory = [];
    expect(townBadges(w)).toContain("smithy");
  });

  it("the last gate and the story read are kept, and junk is refused", () => {
    const { w } = plaza();
    w.profile.lastGate = "gate:tower";
    w.profile.storyRead = 3;
    const back = parseSave(JSON.parse(JSON.stringify(toSave(w))))!;
    expect(back.profile.lastGate).toBe("gate:tower");
    expect(back.profile.storyRead).toBe(3);
    const raw = JSON.parse(JSON.stringify(toSave(w)));
    raw.profile.lastGate = "gate:sealed";
    raw.profile.storyRead = -5;
    const junk = parseSave(raw)!;
    expect(junk.profile.lastGate).toBeNull();
    expect(junk.profile.storyRead).toBe(0);
    raw.profile.lastGate = "constructor";
    expect(parseSave(raw)!.profile.lastGate).toBeNull();
    // An old save without either field loads with the defaults.
    delete raw.profile.lastGate;
    delete raw.profile.storyRead;
    const old = parseSave(raw)!;
    expect(old.profile.lastGate).toBeNull();
    expect(old.profile.storyRead).toBe(0);
    const fresh = createWorld(seeded(2));
    applySave(fresh, back);
    expect(fresh.profile.lastGate).toBe("gate:tower");
  });
});

describe("R with nothing to go back into", () => {
  it("shows the Gates tab when the last gate can no longer be entered", () => {
    const { w, c } = plaza();
    w.profile.lastGate = "gate:key";
    w.profile.keys = 0;
    c.press("KeyR");
    step(w, c, STEP);
    expect(w.mode).toBe("select");
    expect(w.town!.boardOpen).toBe(true);
    expect(w.tab).toBe("gates");
  });
});

describe("which stage a scene plays on", () => {
  it("plays room scenes in the bare room even in town, and town scenes in the plaza", () => {
    const cs = (id: string) => ({ cutscene: { id, beat: 0, t: 0, hold: 0, flash: 0 } as never });
    expect(roomStaged({ cutscene: null })).toBe(false);
    expect(roomStaged(cs("town_intro"))).toBe(false);
    const roomScene = Object.keys(CUTSCENES).find((id) => CUTSCENES[id].stage !== "town");
    expect(roomScene).toBeDefined();
    expect(roomStaged(cs(roomScene as string))).toBe(true);
    expect(roomStaged(cs("__proto__"))).toBe(true);
  });
});
