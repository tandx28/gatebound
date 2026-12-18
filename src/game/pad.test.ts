import { describe, expect, it } from "vitest";
import { PadState, type Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { STEP } from "./config";
import { startCutscene, SKIP_HOLD } from "./cutscenes";
import { currentFocus, defaultFocus, menuButtons, nextFocus, type Focusable } from "./focus";
import { padAim, padContext, padControls, PAD_MAP, promptKey } from "./pad";
import { sectionOf, type World } from "./state";
import { openBoard } from "./town";
import { createWorld, enterGate, step, toSelect } from "./world";

/** Keys and mouse that do nothing, and a pad the test presses. */
class FakeControls implements Controls {
  mouseX = -100;
  mouseY = -100;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  pad = new PadState();
  axis() {
    return this.pad.move;
  }
  consume() {
    return false;
  }
  held() {
    return false;
  }
}

function run(w: World, c: FakeControls, seconds: number): void {
  for (let i = 0; i < Math.max(1, Math.round(seconds / STEP)); i++) step(w, c, STEP);
}

/** Press a pad button for one step, the pad in use. */
function tap(w: World, c: FakeControls, ...buttons: Parameters<PadState["press"]>[0][]): void {
  c.pad.active = true;
  for (const b of buttons) c.pad.press(b);
  step(w, c, STEP);
  c.pad.endFrame();
}

function plaza(): { w: World; c: FakeControls } {
  const w = createWorld(seeded(5));
  toSelect(w);
  w.pendingDialogue = [];
  w.dialogue = null;
  w.profile.introSeen = true;
  w.town!.boardOpen = false;
  return { w, c: new FakeControls() };
}

const box = (id: string, x: number, y: number, w = 100, h = 30): Focusable => ({ id, rect: { x, y, w, h } });

describe("focus moves by direction", () => {
  // A 3 x 2 grid, and one wide button under it.
  const grid = [box("a", 0, 0), box("b", 120, 0), box("c", 240, 0), box("d", 0, 50), box("e", 120, 50), box("f", 240, 50), box("wide", 0, 120, 340)];

  it("goes to the neighbour in that direction", () => {
    expect(nextFocus(grid, grid[0].rect, "right")?.id).toBe("b");
    expect(nextFocus(grid, grid[1].rect, "down")?.id).toBe("e");
    expect(nextFocus(grid, grid[4].rect, "left")?.id).toBe("d");
    expect(nextFocus(grid, grid[5].rect, "up")?.id).toBe("c");
    expect(nextFocus(grid, grid[4].rect, "down")?.id).toBe("wide");
  });

  it("keeps to the row rather than jumping to a nearer button off to the side", () => {
    const list = [box("from", 0, 0), box("row", 300, 0), box("near-below", 110, 60)];
    expect(nextFocus(list, list[0].rect, "right")?.id).toBe("row");
  });

  it("goes down to the nearest row below, even when it sits off to the side", () => {
    // A tab, a price button just below and to the right, a wide button far below.
    const list = [box("tab", 250, 180, 110, 32), box("price", 520, 250, 90, 28), box("wide", 150, 474, 460, 32)];
    expect(nextFocus(list, list[0].rect, "down")?.id).toBe("price");
    expect(nextFocus(list, list[1].rect, "down")?.id).toBe("wide");
  });

  it("wraps to the far end of its own row or column, and stays when nothing is in line", () => {
    expect(nextFocus(grid, grid[2].rect, "right")?.id).toBe("a");
    expect(nextFocus(grid, grid[3].rect, "left")?.id).toBe("f");
    expect(nextFocus(grid, grid[0].rect, "up")?.id).toBe("wide");
    // A lone button off to the side: nothing in line to wrap to.
    const lone = [box("x", 0, 0), box("y", 400, 400)];
    expect(nextFocus(lone, lone[0].rect, "left")).toBeNull();
  });

  it("starts on the current tab when there is one", () => {
    const list = [box("tab:a", 0, 0), { ...box("tab:b", 120, 0), tab: true, on: true }, box("row", 0, 100)];
    expect(defaultFocus(list)?.id).toBe("tab:b");
    expect(defaultFocus([box("only", 0, 0)])?.id).toBe("only");
    // No tab is current (a building's own panel): its first row.
    expect(defaultFocus([{ ...box("tab:a", 0, 0), tab: true }, box("row", 0, 100)])?.id).toBe("row");
    expect(defaultFocus([])).toBeNull();
  });
});

describe("a controller in menus", () => {
  it("presses Play on the title screen with A", () => {
    const w = createWorld(seeded(2));
    w.mode = "title";
    w.afterTitle = "select";
    expect(menuButtons(w).map((b) => b.id)).toEqual(["title:play"]);
    tap(w, new FakeControls(), "A");
    expect(w.mode).toBe("select");
  });

  it("walks the pause menu, keeps its own pick in step, and B resumes", () => {
    const w = createWorld(seeded(3));
    enterGate(w, "E");
    w.cutscene = null;
    const c = new FakeControls();
    tap(w, c, "Start");
    expect(w.menu).toBe("pause");
    tap(w, c); // the focus settles on the first action
    expect(w.padFocus.id).toBe("pause:resume");
    tap(w, c, "NavDown");
    expect(w.padFocus.id).toBe("pause:save");
    expect(w.pauseFocus).toBe(1);
    tap(w, c, "NavUp");
    tap(w, c, "A");
    expect(w.menu).toBe("none");
    tap(w, c, "Start");
    tap(w, c, "B");
    expect(w.menu).toBe("none");
  });

  it("moves along the board's sections, changes section with LB/RB and page with LT/RT, and A presses the focused button", () => {
    // The board's top row is its sections now (Adventure, Hunter...); pages sit under them.
    const { w, c } = plaza();
    openBoard(w, "gates");
    tap(w, c);
    const tabs = menuButtons(w).filter((b) => b.tab);
    const on = () => `section:${sectionOf(w.tab)}`;
    expect(w.padFocus.id).toBe("section:adventure");
    // Right moves to the next section; A opens it.
    tap(w, c, "NavRight");
    expect(w.padFocus.id).toBe(tabs[1].id);
    tap(w, c, "A");
    expect(on()).toBe(tabs[1].id);
    // RB turns to the next section and the focus goes with it.
    tap(w, c, "RB");
    expect(on()).toBe(tabs[2].id);
    tap(w, c);
    expect(w.padFocus.id).toBe(tabs[2].id);
    tap(w, c, "LB");
    expect(on()).toBe(tabs[1].id);
    // RT and LT turn the pages inside the section.
    const page = w.tab;
    tap(w, c, "RT");
    expect(w.tab).not.toBe(page);
    expect(on()).toBe(tabs[1].id);
    tap(w, c, "LT");
    expect(w.tab).toBe(page);
    // B puts the board away over the plaza.
    tap(w, c, "B");
    expect(w.town!.boardOpen).toBe(false);
    expect(menuButtons(w)).toEqual([]);
  });

  it("reaches every slot of the paper doll and picks one with A", () => {
    const { w, c } = plaza();
    openBoard(w, "gear");
    tap(w, c);
    const seen = new Set<string>();
    // Walk the screen with the d-pad: from the pages down into the doll, then round its four slots.
    for (const dir of ["NavDown", "NavDown", "NavLeft", "NavDown", "NavRight", "NavUp"] as const) {
      tap(w, c, dir);
      seen.add(w.padFocus.id ?? "");
      if (w.padFocus.id === "doll:armour" && w.dollSlot !== "armour") {
        tap(w, c, "A");
        expect(w.dollSlot).toBe("armour");
      }
    }
    for (const slot of ["weapon", "weapon2", "armour", "accessory"]) expect(seen).toContain(`doll:${slot}`);
    expect(w.dollSlot).toBe("armour");
  });

  it("starts a newly opened screen at its default, not where an old screen left it", () => {
    const { w, c } = plaza();
    openBoard(w, "gates");
    tap(w, c, "NavRight");
    expect(w.padFocus.id).not.toBe("tab:gates");
    tap(w, c, "B");
    openBoard(w, "gates");
    tap(w, c);
    expect(w.padFocus.id).not.toBe("tab:gates");
    // Another screen entirely: the pause menu starts on Resume.
    w.menu = "pause";
    tap(w, c);
    expect(w.padFocus.id).toBe("pause:resume");
  });

  it("lands near the old spot when the focused button goes away", () => {
    const { w, c } = plaza();
    openBoard(w, "gates");
    tap(w, c);
    w.padFocus.id = "gone:button";
    const f = currentFocus(w);
    expect(f).not.toBeNull();
    expect(menuButtons(w).some((b) => b.id === f!.id)).toBe(true);
  });

  it("spends stat points in the status window with A", () => {
    const { w, c } = plaza();
    w.player.prog.points = 2;
    tap(w, c, "Y");
    expect(w.menu).toBe("status");
    tap(w, c);
    expect(w.padFocus.id).toMatch(/^stat:/);
    tap(w, c, "A");
    expect(w.player.prog.points).toBe(1);
    tap(w, c, "B");
    expect(w.menu).toBe("none");
  });
});

describe("a controller in the plaza and in a gate", () => {
  it("opens the board with View and the status window with Y in the plaza", () => {
    const { w, c } = plaza();
    expect(padContext(w)).toBe("town");
    tap(w, c, "Back");
    expect(w.town!.boardOpen).toBe(true);
    expect(padContext(w)).toBe("menu");
  });

  it("dashes with A, attacks while RT is held, pauses with Start and opens status with View", () => {
    const w = createWorld(seeded(4));
    enterGate(w, "E");
    w.cutscene = null;
    w.dialogue = null;
    const c = new FakeControls();
    expect(padContext(w)).toBe("play");
    tap(w, c, "A");
    expect(w.player.dashT).toBeGreaterThan(0);
    c.pad.setHeld("RT", true);
    expect(padControls(w, c).attackHeld).toBe(true);
    c.pad.setHeld("RT", false);
    expect(padControls(w, c).attackHeld).toBe(false);
    tap(w, c, "Back");
    expect(w.menu).toBe("status");
    tap(w, c, "Back");
    expect(w.menu).toBe("none");
    tap(w, c, "Start");
    expect(w.menu).toBe("pause");
  });

  it("returns from a cleared or failed gate with A", () => {
    const w = createWorld(seeded(8));
    enterGate(w, "E");
    w.mode = "cleared";
    expect(padContext(w)).toBe("over");
    tap(w, new FakeControls(), "A");
    expect(w.mode).toBe("select");
  });

  it("skips a cutscene only when B is held, as Esc is", () => {
    const { w, c } = plaza();
    expect(startCutscene(w, "town_intro")).toBe(true);
    c.pad.active = true;
    tap(w, c, "B");
    expect(w.cutscene).not.toBeNull();
    c.pad.setHeld("B", true);
    run(w, c, SKIP_HOLD + 0.1);
    expect(w.cutscene).toBeNull();
  });

  it("leaves the Controls as they are when there is no pad", () => {
    const w = createWorld(seeded(1));
    const bare: Controls = { mouseX: 0, mouseY: 0, aimX: 0, aimY: 0, attackHeld: false, axis: () => ({ x: 0, y: 0 }), consume: () => false };
    expect(padControls(w, bare)).toBe(bare);
    expect(w.padStyle).toBeNull();
  });

  it("maps every context's buttons only to keys the game listens for", () => {
    const known = new Set(["Mouse0", "Mouse2", "Space", "Enter", "Escape", "Tab", "KeyQ", "KeyE", "KeyR", "KeyF", "KeyV", "KeyB", "KeyZ", "KeyX", "KeyT", "KeyG", "KeyH", "KeyY", "KeyJ", "KeyC", "Digit1", "Digit2", "Digit3"]);
    for (const map of Object.values(PAD_MAP)) for (const codes of Object.values(map)) for (const code of codes ?? []) expect(known.has(code)).toBe(true);
  });
});

describe("prompts and aim", () => {
  it("names keys for the keyboard and pad buttons for the pad in use", () => {
    const { w, c } = plaza();
    expect(promptKey(w, "KeyE")).toBe("E");
    expect(promptKey(w, "Mouse0")).toBe("CLICK");
    c.pad.active = true;
    padControls(w, c);
    expect(promptKey(w, "KeyE")).toBe("A");
    enterGate(w, "E");
    expect(promptKey(w, "KeyE")).toBe("Y");
    expect(promptKey(w, "Mouse0")).toBe("RT");
    expect(promptKey(w, "Digit1")).toBe("RB+X");
    expect(promptKey(w, "KeyC")).toBe("VIEW");
    c.pad.style = "ps";
    padControls(w, c);
    expect(promptKey(w, "KeyQ")).toBe("□");
    // The mouse or keyboard takes over again.
    c.pad.active = false;
    padControls(w, c);
    expect(promptKey(w, "KeyQ")).toBe("Q");
  });

  it("aims along the right stick, else at the nearest foe ahead, never one behind", () => {
    const w = createWorld(seeded(6));
    enterGate(w, "E");
    const p = w.player;
    w.enemies = [];
    const up = padAim(w, { x: 0, y: -1 }, { x: 0, y: 0 });
    expect(up.x).toBeCloseTo(p.x);
    expect(up.y).toBeLessThan(p.y);
    p.facing = 0;
    const ahead = padAim(w, { x: 0, y: 0 }, { x: 0, y: 0 });
    expect(ahead.x).toBeGreaterThan(p.x);
    // A foe ahead of the walk is aimed at; the same foe behind is not.
    const e = { ...w.player, x: p.x + 150, y: p.y + 20, hp: 10 } as unknown as World["enemies"][number];
    w.enemies = [e];
    expect(padAim(w, { x: 0, y: 0 }, { x: 1, y: 0 })).toEqual({ x: e.x, y: e.y });
    expect(padAim(w, { x: 0, y: 0 }, { x: -1, y: 0 })).not.toEqual({ x: e.x, y: e.y });
  });
});
