import { PAD } from "../game/config";
import type { PadButton, PadState, PadStyle } from "./input";

/** Buttons of the standard mapping, by index. Index 16 (the guide button) is left to the system. */
const BUTTONS: [number, PadButton][] = [
  [0, "A"],
  [1, "B"],
  [2, "X"],
  [3, "Y"],
  [4, "LB"],
  [5, "RB"],
  [6, "LT"],
  [7, "RT"],
  [8, "Back"],
  [9, "Start"],
  [10, "L3"],
  [11, "R3"],
  [12, "Up"],
  [13, "Down"],
  [14, "Left"],
  [15, "Right"],
];

/** Buttons that, pressed while RB is held, become a second layer (see PadButton). */
const SHIFTED: Partial<Record<PadButton, PadButton>> = { A: "RB+A", X: "RB+X", Y: "RB+Y", B: "RB+B", Up: "RB+Up" };

type Dir = "Up" | "Down" | "Left" | "Right";
const DIRS: Dir[] = ["Up", "Down", "Left", "Right"];

/** Sony pads name themselves by vendor id or by name; anything else gets Xbox letters. */
export function styleOf(id: string): PadStyle {
  // Microsoft's own pads also call themselves "Wireless Controller": they are checked first.
  if (/xbox|xinput|045e/i.test(id)) return "xbox";
  return /054c|playstation|dualshock|dualsense|wireless controller/i.test(id) ? "ps" : "xbox";
}

/** A stick's two axes past a round dead zone, rescaled so the edge of the zone reads as zero. */
export function deadzone(x: number, y: number, zone = PAD.deadzone): { x: number; y: number } {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
  const len = Math.hypot(x, y);
  if (len <= zone) return { x: 0, y: 0 };
  const k = Math.min(1, (len - zone) / (1 - zone)) / len;
  return { x: x * k, y: y * k };
}

/** The browser's controllers, or none where the browser has no such thing. */
function connected(): Gamepad[] {
  try {
    const list = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    return Array.from(list).filter((g): g is Gamepad => !!g && g.connected !== false);
  } catch {
    // Some browsers throw when the page may not use controllers (a policy, an iframe).
    return [];
  }
}

/**
 * Reads every plugged-in controller once a frame into a PadState: presses
 * as edges, menu steps repeating while a direction is held, RB as a shift.
 * Several pads act as one; a pad with fewer sticks or buttons simply lacks them.
 */
export class Gamepads {
  private was = new Set<PadButton>();
  private navHeld: Record<Dir, number> = { Up: -1, Down: -1, Left: -1, Right: -1 };
  /** RB is down and nothing has been pressed with it yet. */
  private rbAlone = false;

  poll(pad: PadState, dt: number): void {
    const pads = connected();
    pad.connected = pads.length > 0;
    if (pads.length === 0) {
      if (this.was.size > 0 || pad.held("RT")) pad.release();
      this.was.clear();
      return;
    }
    const now = new Set<PadButton>();
    let lx = 0;
    let ly = 0;
    let rx = 0;
    let ry = 0;
    let woke: Gamepad | null = null;
    for (const g of pads) {
      for (const [i, name] of BUTTONS) {
        const b = g.buttons[i];
        if (!b) continue;
        const on = name === "LT" || name === "RT" ? b.value > PAD.trigger || (b.pressed && b.value === 0) : b.pressed;
        if (on) now.add(name);
      }
      const ax = (i: number) => (typeof g.axes[i] === "number" ? g.axes[i] : 0);
      const l = deadzone(ax(0), ax(1));
      const r = g.axes.length >= 4 ? deadzone(ax(2), ax(3)) : { x: 0, y: 0 };
      // The strongest lean of all the pads wins.
      if (Math.hypot(l.x, l.y) > Math.hypot(lx, ly)) [lx, ly] = [l.x, l.y];
      if (Math.hypot(r.x, r.y) > Math.hypot(rx, ry)) [rx, ry] = [r.x, r.y];
      const leaned = Math.max(Math.hypot(ax(0), ax(1)), g.axes.length >= 4 ? Math.hypot(ax(2), ax(3)) : 0) > PAD.wake;
      if (leaned || g.buttons.some((b, i) => i < 16 && b.pressed)) woke = woke ?? g;
    }
    if (woke) {
      // Any real use of a pad makes it the device the prompts are drawn for.
      pad.active = true;
      pad.style = styleOf(woke.id);
    }
    pad.move = { x: lx, y: ly };
    pad.aim = { x: rx, y: ry };

    for (const name of now) {
      if (this.was.has(name)) continue;
      this.pressed(pad, name, now);
    }
    if (this.was.has("RB") && !now.has("RB") && this.rbAlone) pad.press("RB");
    if (!now.has("RB")) this.rbAlone = false;
    for (const [, name] of BUTTONS) pad.setHeld(name, now.has(name));
    this.was = now;
    this.stepNav(pad, dt, now, lx, ly);
  }

  private pressed(pad: PadState, name: PadButton, now: Set<PadButton>): void {
    if (name === "RB") {
      this.rbAlone = true;
      return;
    }
    const shifted = SHIFTED[name];
    if (shifted && now.has("RB") && this.was.has("RB")) {
      this.rbAlone = false;
      pad.press(shifted);
      return;
    }
    pad.press(name);
  }

  /** Menu steps: once on the lean or press, then again while held. */
  private stepNav(pad: PadState, dt: number, now: Set<PadButton>, lx: number, ly: number): void {
    const lean: Record<Dir, boolean> = {
      Up: now.has("Up") || ly < -PAD.wake,
      Down: now.has("Down") || ly > PAD.wake,
      Left: now.has("Left") || lx < -PAD.wake,
      Right: now.has("Right") || lx > PAD.wake,
    };
    for (const d of DIRS) {
      if (!lean[d]) {
        this.navHeld[d] = -1;
        continue;
      }
      const before = this.navHeld[d];
      const t = before < 0 ? 0 : before + dt;
      this.navHeld[d] = t;
      if (before < 0) pad.press(`Nav${d}`);
      else if (t >= PAD.navDelay && (before < PAD.navDelay || Math.floor((t - PAD.navDelay) / PAD.navRepeat) !== Math.floor((before - PAD.navDelay) / PAD.navRepeat))) pad.press(`Nav${d}`);
    }
  }
}
