/**
 * Menu focus for game controllers: which button on screen the pad is on,
 * and moving it by direction to the nearest button that way.
 *
 * It works over whatever buttons the screen shows (`menuButtons`), so a tab
 * that gains or loses buttons needs nothing here. Pressing A clicks the
 * focused button (pad.ts puts the pointer on it), so every screen that
 * answers a click answers the pad too.
 */
import type { PadInput } from "../engine/input";
import { STAT_KEYS } from "./stats";
import { sfx, type World } from "./state";
import { hubButtons, keysButtons, pauseButtons, statButton, titleButton, type Button, type Rect } from "./ui";
import { VIEW_H, VIEW_W } from "./config";

/** A button the focus can rest on: its id and where it is. */
export interface Focusable {
  id: string;
  rect: Rect;
  /** The current tab, which the focus starts on when a board opens. */
  on?: boolean;
  tab?: boolean;
}

export type FocusDir = "up" | "down" | "left" | "right";

const onScreen = (r: Rect) => r.w > 0 && r.h > 0 && r.x + r.w > 0 && r.y + r.h > 0 && r.x < VIEW_W && r.y < VIEW_H;

const fromButton = (b: Button): Focusable => ({ id: b.id, rect: b.rect, on: b.on, tab: b.kind === "tab" });

/**
 * The buttons on screen now, in the order they are drawn: the title's Play,
 * the pause menu, the controls window, the status window, or the board
 * (whatever tab and panel it shows). Empty where nothing is clicked.
 */
export function menuButtons(w: World): Focusable[] {
  if (w.mode === "title") return [{ id: "title:play", rect: titleButton() }];
  if (w.cutscene) return [];
  if (w.menu === "pause") return pauseButtons(w).map(fromButton);
  // Keyboard keys cannot be chosen from a pad: the window shows the pad's layout and Done.
  if (w.menu === "keys") return keysButtons(w).filter((b) => b.id === "keys:close").map(fromButton);
  if (w.menu === "status") return STAT_KEYS.map((k, i) => ({ id: `stat:${k}`, rect: statButton(i) }));
  if (w.mode !== "select" || w.dialogue) return [];
  if (w.town && !w.town.boardOpen) return [];
  return hubButtons(w).filter((b) => onScreen(b.rect)).map(fromButton);
}

const centre = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** How far apart two spans are on one axis; 0 when they overlap. */
function gap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, b0 - a1, a0 - b1);
}

/**
 * The button to move to from `from` in a direction: the nearest one whose
 * centre lies that way, favouring those in line (same row or column) over
 * those off to the side. With none that way, the focus wraps to the far end
 * of its own row or column; with none in line either, it stays (null).
 */
export function nextFocus(buttons: Focusable[], from: Rect, dir: FocusDir): Focusable | null {
  const c = centre(from);
  const horizontal = dir === "left" || dir === "right";
  const sign = dir === "right" || dir === "down" ? 1 : -1;
  const inBeam = (b: Focusable) =>
    horizontal ? gap(from.y, from.y + from.h, b.rect.y, b.rect.y + b.rect.h) === 0 : gap(from.x, from.x + from.w, b.rect.x, b.rect.x + b.rect.w) === 0;
  const ahead = buttons.filter((b) => {
    const bc = centre(b.rect);
    return (horizontal ? bc.x - c.x : bc.y - c.y) * sign > 2;
  });
  // Sideways, a button in the same row wins over any off it: rows are read left to right.
  const beam = horizontal ? ahead.filter(inBeam) : [];
  const pool = beam.length > 0 ? beam : ahead;
  let best: Focusable | null = null;
  let bestScore = Infinity;
  for (const b of pool) {
    const bc = centre(b.rect);
    // The gap between facing edges, so a big card just below beats a small button far below...
    const major = Math.max(0, horizontal ? (sign > 0 ? b.rect.x - (from.x + from.w) : from.x - (b.rect.x + b.rect.w)) : sign > 0 ? b.rect.y - (from.y + from.h) : from.y - (b.rect.y + b.rect.h));
    // ...and how far off the line it sits counts, but less.
    const minor = horizontal ? bc.y - c.y : bc.x - c.x;
    const score = 13 * major * major + minor * minor;
    if (score < bestScore) {
      best = b;
      bestScore = score;
    }
  }
  if (best) return best;
  // Wrap within the row (or column): the one farthest the other way that shares it.
  let wrap: Focusable | null = null;
  let far = 0;
  for (const b of buttons) {
    const inLine = horizontal ? gap(from.y, from.y + from.h, b.rect.y, b.rect.y + b.rect.h) === 0 : gap(from.x, from.x + from.w, b.rect.x, b.rect.x + b.rect.w) === 0;
    if (!inLine) continue;
    const bc = centre(b.rect);
    const back = (horizontal ? c.x - bc.x : c.y - bc.y) * sign;
    if (back > far) {
      wrap = b;
      far = back;
    }
  }
  return wrap;
}

/**
 * Where the focus starts on a screen: the current tab; on a panel the tab
 * row does not name (a building's own), its first row; else the first button.
 */
export function defaultFocus(buttons: Focusable[]): Focusable | null {
  const onTab = buttons.find((b) => b.tab && b.on);
  if (onTab) return onTab;
  // Reading order: the top band of rows first, then the leftmost in it.
  const band = (b: Focusable) => Math.floor(b.rect.y / 40);
  const rows = buttons.filter((b) => !b.tab).sort((a, b) => band(a) - band(b) || a.rect.x - b.rect.x);
  return rows[0] ?? buttons[0] ?? null;
}

/** The button nearest a point, for when the focused one went away (bought, used, paged). */
function nearest(buttons: Focusable[], x: number, y: number): Focusable | null {
  let best: Focusable | null = null;
  let bestD = Infinity;
  for (const b of buttons) {
    const c = centre(b.rect);
    const d = Math.hypot(c.x - x, c.y - y);
    if (d < bestD) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

/** The focused button on screen now, choosing one when the old one has gone. */
export function currentFocus(w: World, buttons = menuButtons(w)): Focusable | null {
  if (buttons.length === 0) return null;
  const f = w.padFocus;
  const same = f.id ? buttons.find((b) => b.id === f.id) : undefined;
  // The board changed tab under the focus (LB/RB): it moves onto the new tab.
  const onTab = buttons.find((b) => b.tab && b.on);
  if (same?.tab && f.tab !== "" && f.tab !== w.tab && onTab) return onTab;
  // A different screen (another menu, a building's own panel) starts at its default.
  if (f.screen !== screenOf(w)) return defaultFocus(buttons);
  if (same) return same;
  if (f.id) return nearest(buttons, f.x, f.y) ?? defaultFocus(buttons);
  return defaultFocus(buttons);
}

/** Which screen the buttons belong to, so a new screen starts at its default. */
function screenOf(w: World): string {
  if (w.mode === "title") return "title";
  if (w.menu !== "none") return w.menu;
  return `board:${w.tab}`;
}

function remember(w: World, b: Focusable | null): void {
  const f = w.padFocus;
  f.id = b?.id ?? null;
  if (b) {
    const c = centre(b.rect);
    f.x = c.x;
    f.y = c.y;
  }
  f.tab = w.tab;
  f.screen = screenOf(w);
}

/** The pad's menu steps, by the direction they move the focus. */
const STEPS: [FocusDir, "NavUp" | "NavDown" | "NavLeft" | "NavRight"][] = [
  ["up", "NavUp"],
  ["down", "NavDown"],
  ["left", "NavLeft"],
  ["right", "NavRight"],
];

/**
 * Keep the focus on a button of the screen shown and move it with the d-pad
 * or the left stick. Called each step before the screen reads its input.
 */
export function stepFocus(w: World, pad: PadInput): void {
  const buttons = menuButtons(w);
  if (buttons.length === 0) {
    pad.consume("NavUp", "NavDown", "NavLeft", "NavRight");
    return;
  }
  let at = currentFocus(w, buttons);
  for (const [dir, nav] of STEPS) {
    if (!pad.consume(nav) || !at) continue;
    const next = nextFocus(buttons, at.rect, dir);
    if (next && next.id !== at.id) {
      at = next;
      sfx(w, "tick");
    }
  }
  remember(w, at);
  // The pause menu lights its own pick; keep it on the pad's.
  // On a setting, it lights none of its actions (-1), so only one thing reads as picked.
  if (w.menu === "pause" && at) w.pauseFocus = buttons.filter((b) => b.id.startsWith("pause:")).findIndex((b) => b.id === at!.id);
}

/** The focused button's rectangle, while a pad leads and a menu is up. */
export function focusRect(w: World): Rect | null {
  if (!w.padStyle) return null;
  const buttons = menuButtons(w);
  const f = w.padFocus.id ? buttons.find((b) => b.id === w.padFocus.id) : null;
  return f ? f.rect : null;
}

/** The centre of the focused button, where a pad's A clicks. */
export function focusPoint(w: World): { x: number; y: number } | null {
  const buttons = menuButtons(w);
  const f = currentFocus(w, buttons);
  return f ? centre(f.rect) : null;
}
