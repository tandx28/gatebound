import { afterEach, describe, expect, it, vi } from "vitest";
import { PAD } from "../game/config";
import { deadzone, Gamepads, styleOf } from "./gamepad";
import { PadState } from "./input";

/** A stand-in controller: `down` lists pressed button indexes. */
function fakePad(id: string, down: number[] = [], axes: number[] = [0, 0, 0, 0], buttons = 17) {
  return {
    id,
    connected: true,
    axes,
    buttons: Array.from({ length: buttons }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
  };
}

function plug(...pads: (ReturnType<typeof fakePad> | null)[]): void {
  vi.stubGlobal("navigator", { getGamepads: () => pads });
}

afterEach(() => vi.unstubAllGlobals());

describe("reading controllers", () => {
  it("ignores a lean inside the dead zone and rescales past it", () => {
    expect(deadzone(0.1, 0.1)).toEqual({ x: 0, y: 0 });
    expect(deadzone(1, 0).x).toBeCloseTo(1);
    expect(deadzone(NaN, 0)).toEqual({ x: 0, y: 0 });
  });

  it("tells PlayStation pads from the rest", () => {
    expect(styleOf("054c-0ce6-Wireless Controller")).toBe("ps");
    expect(styleOf("DualSense Wireless Controller (STANDARD GAMEPAD)")).toBe("ps");
    expect(styleOf("Xbox 360 Controller (XInput STANDARD GAMEPAD)")).toBe("xbox");
    expect(styleOf("Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)")).toBe("xbox");
  });

  it("queues a press once, holds while down, and wakes the pad", () => {
    const g = new Gamepads();
    const pad = new PadState();
    plug(fakePad("Xbox", [0]));
    g.poll(pad, 0.016);
    expect(pad.active).toBe(true);
    expect(pad.held("A")).toBe(true);
    expect(pad.consume("A")).toBe(true);
    g.poll(pad, 0.016);
    expect(pad.consume("A")).toBe(false);
  });

  it("counts RB alone on release, and RB with a face button as the second layer", () => {
    const g = new Gamepads();
    const pad = new PadState();
    plug(fakePad("x", [5]));
    g.poll(pad, 0.016);
    expect(pad.consume("RB")).toBe(false);
    plug(fakePad("x", []));
    g.poll(pad, 0.016);
    expect(pad.consume("RB")).toBe(true);
    plug(fakePad("x", [5]));
    g.poll(pad, 0.016);
    plug(fakePad("x", [5, 2]));
    g.poll(pad, 0.016);
    expect(pad.consume("RB+X")).toBe(true);
    expect(pad.consume("X")).toBe(false);
    plug(fakePad("x", []));
    g.poll(pad, 0.016);
    expect(pad.consume("RB")).toBe(false);
  });

  it("steps menus once on a lean, then repeats while held", () => {
    const g = new Gamepads();
    const pad = new PadState();
    plug(fakePad("x", [], [0, 0.9, 0, 0]));
    g.poll(pad, 0.016);
    expect(pad.consume("NavDown")).toBe(true);
    g.poll(pad, PAD.navDelay / 2);
    expect(pad.consume("NavDown")).toBe(false);
    g.poll(pad, PAD.navDelay);
    expect(pad.consume("NavDown")).toBe(true);
  });

  it("survives a pad without a right stick, two pads, and pads coming and going", () => {
    const g = new Gamepads();
    const pad = new PadState();
    plug(fakePad("one stick", [7], [0.8, 0], 12));
    g.poll(pad, 0.016);
    expect(pad.aim).toEqual({ x: 0, y: 0 });
    expect(pad.move.x).toBeGreaterThan(0);
    expect(pad.held("RT")).toBe(true);
    // Two pads act as one.
    plug(fakePad("a", [0]), null, fakePad("b", [1]));
    g.poll(pad, 0.016);
    expect(pad.held("A") && pad.held("B")).toBe(true);
    // Unplugged: nothing stays held.
    plug();
    g.poll(pad, 0.016);
    expect(pad.connected).toBe(false);
    expect(pad.held("A")).toBe(false);
    expect(pad.move).toEqual({ x: 0, y: 0 });
    // A browser with no controller support at all.
    vi.stubGlobal("navigator", {});
    expect(() => g.poll(pad, 0.016)).not.toThrow();
  });
});
