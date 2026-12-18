/**
 * Game controllers in the simulation. The shell hands over a pad's presses
 * as PadButtons (see input.ts); here they become the keys the rest of the
 * game already listens for, chosen by what is on screen: A dashes in a gate,
 * talks in the plaza, presses the focused button in a menu.
 *
 * Nothing else in src/game needs to know a pad exists: `padControls` wraps
 * the Controls so that `consume("Space")` is also true for A in a gate.
 */
import type { Controls, PadButton, PadInput, PadStyle } from "../engine/input";
import { PAD } from "./config";
import { focusPoint } from "./focus";
import { boundKey, keyName } from "./profile";
import type { World } from "./state";

/** What the pad's buttons mean right now. */
export type PadContext = "menu" | "cutscene" | "dialogue" | "town" | "play" | "over" | "practice";

/** Which of those a world is in. Menus over the field come before the field. */
export function padContext(w: World): PadContext {
  if (w.mode === "title") return "menu";
  if (w.cutscene) return "cutscene";
  if (w.menu !== "none") return "menu";
  if (w.mode === "select") {
    if (w.dialogue) return "dialogue";
    if (w.town && !w.town.boardOpen) return "town";
    return "menu";
  }
  if (w.mode === "dead" || w.mode === "cleared") return "over";
  if (w.practice) return "practice";
  return "play";
}

/**
 * Each context's buttons and the keys (or mouse buttons) they stand for.
 * In menus A is a click on the focused button (focus.ts moves the focus).
 * The layout is what the System tab's controls window shows.
 */
export const PAD_MAP: Record<PadContext, Partial<Record<PadButton, string[]>>> = {
  play: {
    RT: ["Mouse0"],
    A: ["Space"],
    X: ["KeyQ"],
    Y: ["KeyE"],
    B: ["KeyR"],
    LT: ["Mouse2"],
    LB: ["KeyF"],
    RB: ["KeyH"],
    "RB+X": ["Digit1"],
    "RB+Y": ["Digit2"],
    "RB+B": ["Digit3"],
    "RB+A": ["KeyJ"],
    "RB+Up": ["KeyT"],
    Up: ["KeyV"],
    Down: ["KeyB"],
    Left: ["KeyZ"],
    Right: ["KeyX"],
    L3: ["KeyG"],
    R3: ["KeyY"],
    Back: ["Tab"],
    Start: ["Escape"],
  },
  town: { A: ["KeyE"], X: ["Space"], Y: ["KeyC"], RB: ["KeyR"], Back: ["Tab"], Start: ["Escape"] },
  menu: { A: ["Mouse0"], B: ["Escape"], Start: ["Escape"], Back: ["Tab"], Y: ["KeyC"], LB: ["KeyQ"], RB: ["KeyE"], LT: ["KeyZ"], RT: ["KeyX"] },
  dialogue: { A: ["Enter"], B: ["Escape"], Start: ["Escape"] },
  cutscene: { A: ["Space"], B: ["Escape"], Start: ["Escape"] },
  over: { A: ["Enter"] },
  practice: { A: ["Space"], B: ["Escape"], Start: ["Escape"] },
};

/** The pad buttons that stand for `code` in a context. */
function padFor(ctx: PadContext, code: string): PadButton[] {
  const out: PadButton[] = [];
  const map = PAD_MAP[ctx];
  for (const b of Object.keys(map) as PadButton[]) if (map[b]?.includes(code)) out.push(b);
  return out;
}

/**
 * The Controls the rest of the game reads, with the pad folded in. Keys and
 * the mouse work as before; a pad button counts as the key its context maps
 * it to, and in a menu the pointer sits on the focused button.
 */
class PadView implements Controls {
  constructor(
    readonly w: World,
    private inner: Controls,
    readonly pad: PadInput,
  ) {}

  /** The focused button's centre while the pad leads in a menu, else the mouse. */
  private point(): { x: number; y: number } | null {
    return this.pad.active && padContext(this.w) === "menu" ? focusPoint(this.w) : null;
  }
  get mouseX(): number {
    return this.point()?.x ?? this.inner.mouseX;
  }
  set mouseX(v: number) {
    this.inner.mouseX = v;
  }
  get mouseY(): number {
    return this.point()?.y ?? this.inner.mouseY;
  }
  set mouseY(v: number) {
    this.inner.mouseY = v;
  }
  get aimX(): number {
    return this.inner.aimX;
  }
  set aimX(v: number) {
    this.inner.aimX = v;
  }
  get aimY(): number {
    return this.inner.aimY;
  }
  set aimY(v: number) {
    this.inner.aimY = v;
  }
  get attackHeld(): boolean {
    const ctx = padContext(this.w);
    return this.inner.attackHeld || (ctx === "play" && this.pad.held("RT"));
  }
  set attackHeld(v: boolean) {
    this.inner.attackHeld = v;
  }

  axis(): { x: number; y: number } {
    return this.inner.axis();
  }

  consume(...codes: string[]): boolean {
    let hit = this.inner.consume(...codes);
    const ctx = padContext(this.w);
    for (const code of codes) if (this.pad.consume(...padFor(ctx, code))) hit = true;
    return hit;
  }

  held(code: string): boolean {
    if (this.inner.held?.(code)) return true;
    return padFor(padContext(this.w), code).some((b) => this.pad.held(b));
  }
}

const views = new WeakMap<Controls, PadView>();

/** The Controls with the pad folded in; the same object when there is no pad. */
export function padControls(w: World, input: Controls): Controls {
  const pad = input.pad;
  if (!pad) return input;
  let view = views.get(input);
  if (!view || view.w !== w) {
    view = new PadView(w, input, pad);
    views.set(input, view);
  }
  // The prompts follow whichever device was used last.
  w.padStyle = pad.active ? pad.style : null;
  return view;
}

/** A button's name on the pad in use: letters on an Xbox pad, shapes on a PlayStation one. */
export const GLYPHS: Record<PadStyle, Record<PadButton, string>> = {
  xbox: {
    A: "A", B: "B", X: "X", Y: "Y", LB: "LB", RB: "RB", LT: "LT", RT: "RT", Back: "VIEW", Start: "MENU", L3: "L3", R3: "R3",
    Up: "D↑", Down: "D↓", Left: "D←", Right: "D→", NavUp: "↑", NavDown: "↓", NavLeft: "←", NavRight: "→",
    "RB+A": "RB+A", "RB+X": "RB+X", "RB+Y": "RB+Y", "RB+B": "RB+B", "RB+Up": "RB+D↑",
  },
  ps: {
    A: "✕", B: "○", X: "□", Y: "△", LB: "L1", RB: "R1", LT: "L2", RT: "R2", Back: "SHARE", Start: "OPTIONS", L3: "L3", R3: "R3",
    Up: "D↑", Down: "D↓", Left: "D←", Right: "D→", NavUp: "↑", NavDown: "↓", NavLeft: "←", NavRight: "→",
    "RB+A": "R1+✕", "RB+X": "R1+□", "RB+Y": "R1+△", "RB+B": "R1+○", "RB+Up": "R1+D↑",
  },
};

/** The glyph for a button on the pad in use, or null with no pad leading. */
export function glyph(w: World, b: PadButton): string | null {
  return w.padStyle ? GLYPHS[w.padStyle][b] : null;
}

/**
 * The name to show for an action's key: the player's own key, or with a pad
 * leading, the pad button that does it here (a gate's layout in a gate, the
 * plaza's in the plaza).
 */
export function promptKey(w: World, action: string): string {
  if (w.padStyle) {
    let ctx = padContext(w);
    if (ctx !== "play" && ctx !== "town") ctx = w.mode === "select" && w.town ? "town" : "play";
    // Status sits on C for the keyboard and on View (Tab) for a pad in a gate.
    const b = padFor(ctx, action)[0] ?? (action === "KeyC" ? padFor(ctx, "Tab")[0] : undefined) ?? (action === "Mouse0" ? "RT" : null);
    if (b) return GLYPHS[w.padStyle][b];
  }
  if (action === "Mouse0") return "CLICK";
  if (action === "Mouse2") return "RMB";
  return keyName(boundKey(w, action));
}

/** What the controls window lists for a pad: the gate's layout, then the plaza's and the menus'. */
export const PAD_LAYOUT: [PadButton | "LS" | "RS", string][] = [
  ["LS", "Move"],
  ["RS", "Aim (idle: nearest foe ahead)"],
  ["RT", "Attack"],
  ["A", "Dash"],
  ["X", "Skill 1"],
  ["Y", "Skill 2 / use"],
  ["B", "Skill 3"],
  ["LT", "Skill 4"],
  ["LB", "Potion"],
  ["RB", "Class power"],
  ["RB+X", "Skill 5 (New Game+)"],
  ["RB+Y", "Skill 6 (New Game+)"],
  ["RB+B", "Skill 7 (New Game+)"],
  ["RB+A", "Army orders"],
  ["RB+Up", "Return Stone"],
  ["Up", "Mana draught"],
  ["Down", "Belt item"],
  ["Left", "Next belt item"],
  ["Right", "Swap weapon"],
  ["L3", "Bind a remnant"],
  ["R3", "Mythic ultimate"],
  ["Back", "Status / board"],
  ["Start", "Pause"],
];

/** The same for menus and the plaza, one line each. */
export const PAD_MENU_HELP = ["MENUS: d-pad or stick moves, A picks, B backs out, LB/RB change section, LT/RT change page", "PLAZA: A talk or enter, X dash, Y status, RB last gate again"];

/** The stick's own name in a style (the move and aim sticks are not buttons). */
export function stickName(style: PadStyle, which: "LS" | "RS"): string {
  return style === "ps" ? (which === "LS" ? "L-STICK" : "R-STICK") : which;
}

/**
 * Where a controller aims, in world coordinates. The right stick points the
 * way; idle, the nearest foe ahead of the hunter (ahead of where it walks,
 * or failing that where it faces) is aimed at; with none, straight ahead.
 */
export function padAim(w: World, aim: { x: number; y: number }, move: { x: number; y: number }): { x: number; y: number } {
  const p = w.player;
  const reach = PAD.aimReach;
  if (aim.x !== 0 || aim.y !== 0) {
    const a = Math.atan2(aim.y, aim.x);
    return { x: p.x + Math.cos(a) * reach, y: p.y + Math.sin(a) * reach };
  }
  const ahead = move.x !== 0 || move.y !== 0 ? Math.atan2(move.y, move.x) : p.facing;
  let best: { x: number; y: number } | null = null;
  let bestD = PAD.assistRange;
  for (const e of w.enemies) {
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d >= bestD) continue;
    let off = Math.abs(Math.atan2(e.y - p.y, e.x - p.x) - ahead) % (Math.PI * 2);
    if (off > Math.PI) off = Math.PI * 2 - off;
    if (off > PAD.assistCone) continue;
    best = e;
    bestD = d;
  }
  if (best) return { x: best.x, y: best.y };
  return { x: p.x + Math.cos(ahead) * reach, y: p.y + Math.sin(ahead) * reach };
}
