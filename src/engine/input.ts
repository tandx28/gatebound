import { BINDABLE, VIEW_H, VIEW_W } from "../game/config";

/**
 * A controller's buttons by their place on the pad (standard mapping), named
 * as on an Xbox pad. "Nav" ones are menu steps from the d-pad or the left
 * stick, repeating while held. "RB+…" are pressed while RB is held (RB alone
 * then counts only when let go without one).
 */
export type PadButton =
  | "A" | "B" | "X" | "Y" | "LB" | "RB" | "LT" | "RT" | "Back" | "Start" | "L3" | "R3"
  | "Up" | "Down" | "Left" | "Right"
  | "NavUp" | "NavDown" | "NavLeft" | "NavRight"
  | "RB+A" | "RB+X" | "RB+Y" | "RB+B" | "RB+Up";

/** Which glyphs the prompts show: Xbox letters or PlayStation shapes. */
export type PadStyle = "xbox" | "ps";

/** A game controller as the simulation sees it. */
export interface PadInput {
  /** True while the controller, not the keyboard or mouse, was used last. */
  active: boolean;
  /** The layout of the pad used last, for the prompts. */
  style: PadStyle;
  /** The right stick past its dead zone, each part in -1..1; zero when idle or missing. */
  aim: { x: number; y: number };
  /** True once per press, like `Controls.consume`. */
  consume(...buttons: PadButton[]): boolean;
  /** Whether a button is down right now. */
  held(button: PadButton): boolean;
}

/** What the simulation reads from the player. Tests supply a fake. */
export interface Controls {
  /** Cursor in view coordinates, for menus. */
  mouseX: number;
  mouseY: number;
  /** Cursor on the ground, in world coordinates, for aiming. */
  aimX: number;
  aimY: number;
  attackHeld: boolean;
  axis(): { x: number; y: number };
  consume(...codes: string[]): boolean;
  /** Whether a key is down right now. Only a real keyboard needs to answer. */
  held?(code: string): boolean;
  /** A game controller, if the shell has one; the simulation maps its buttons by context (pad.ts). */
  pad?: PadInput;
}

/**
 * Keyboard and mouse state. One-shot actions (dash, restart) are queued on
 * key-down and consumed by the simulation, so a press is never lost between
 * fixed steps.
 */
export class Input implements Controls {
  private keys = new Set<string>();
  private queued = new Set<string>();
  /** Mouse position in view coordinates (0..VIEW_W, 0..VIEW_H). */
  mouseX = VIEW_W / 2;
  mouseY = VIEW_H / 2;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  /** Set to take the very next key press instead of playing it: used to choose a new key. */
  captureNext: ((code: string) => void) | null = null;
  /** Controllers: polled by the shell each frame (gamepad.ts). */
  readonly pad = new PadState();
  /** The key pressed, to the action it now performs. `null`: that key has been given away. */
  private remap = new Map<string, string | null>();

  /** Tell the keyboard which keys the player has moved. */
  setBindings(keys: Record<string, string>): void {
    this.remap.clear();
    // A default key whose action has moved elsewhere does nothing, unless another action took it.
    for (const [action] of BINDABLE) if (keys[action] && keys[action] !== action) this.remap.set(action, null);
    for (const [action] of BINDABLE) if (keys[action]) this.remap.set(keys[action], action);
    this.keys.clear();
  }

  /** The action a physical key stands for, or null if it stands for none. */
  private logical(code: string): string | null {
    return this.remap.has(code) ? this.remap.get(code)! : code;
  }

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      this.pad.active = false;
      if (e.code === "Space" || e.code === "Tab") e.preventDefault();
      if (this.captureNext) {
        const take = this.captureNext;
        this.captureNext = null;
        take(e.code);
        return;
      }
      const code = this.logical(e.code);
      if (!code) return;
      this.keys.add(code);
      this.queued.add(code);
    });
    window.addEventListener("keyup", (e) => {
      const code = this.logical(e.code);
      if (code) this.keys.delete(code);
    });
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.attackHeld = false;
    });
    const track = (e: MouseEvent) => {
      // A real move of the mouse hands the prompts back to the keyboard.
      if (e.movementX !== 0 || e.movementY !== 0 || e.type === "mousedown") this.pad.active = false;
      const r = canvas.getBoundingClientRect();
      this.mouseX = ((e.clientX - r.left) / r.width) * VIEW_W;
      this.mouseY = ((e.clientY - r.top) / r.height) * VIEW_H;
    };
    canvas.addEventListener("mousemove", track);
    canvas.addEventListener("mousedown", (e) => {
      // A press can arrive without a preceding move (touchpads, automation).
      track(e);
      // The right button is the fourth skill slot.
      if (e.button === 2) this.queued.add("Mouse2");
      if (e.button === 0) {
        this.attackHeld = true;
        // Also queue the press, so a click shorter than one frame still swings.
        this.queued.add("Mouse0");
      }
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.attackHeld = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  /** Movement axis from WASD or arrow keys, each component in -1..1. */
  axis(): { x: number; y: number } {
    const k = this.keys;
    const x =
      (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const y =
      (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0) - (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0);
    // The keys win; with none down, the controller's left stick moves.
    if (x === 0 && y === 0) return this.pad.move;
    return { x, y };
  }

  /** True once per key press. */
  consume(...codes: string[]): boolean {
    let hit = false;
    for (const c of codes) if (this.queued.delete(c)) hit = true;
    return hit;
  }

  held(code: string): boolean {
    return this.keys.has(code);
  }

  /** Drop presses that nothing consumed this frame. */
  endFrame(): void {
    this.queued.clear();
    this.pad.endFrame();
  }
}

/**
 * Controller state as the shell keeps it: presses queued until the
 * simulation takes them, buttons held, both sticks past the dead zone.
 * gamepad.ts fills it from the browser's controllers.
 */
export class PadState implements PadInput {
  active = false;
  style: PadStyle = "xbox";
  aim = { x: 0, y: 0 };
  /** The left stick past its dead zone. */
  move = { x: 0, y: 0 };
  /** Whether any controller is plugged in. */
  connected = false;
  private queued = new Set<PadButton>();
  private down = new Set<PadButton>();

  press(b: PadButton): void {
    this.queued.add(b);
  }

  setHeld(b: PadButton, on: boolean): void {
    if (on) this.down.add(b);
    else this.down.delete(b);
  }

  consume(...buttons: PadButton[]): boolean {
    let hit = false;
    for (const b of buttons) if (this.queued.delete(b)) hit = true;
    return hit;
  }

  held(b: PadButton): boolean {
    return this.down.has(b);
  }

  /** Every controller went away: nothing stays held. */
  release(): void {
    this.down.clear();
    this.queued.clear();
    this.aim = { x: 0, y: 0 };
    this.move = { x: 0, y: 0 };
  }

  endFrame(): void {
    this.queued.clear();
  }
}
