import { describe, expect, it } from "vitest";
import { createSession, type BridgeInput } from "./bridge";
import { createWorld } from "./world";
import { seeded } from "../engine/rng";
import { toSave } from "./save";

// Between gates the hunter is in the plaza: Tab brings up the board.
const idle = (pressed: string[] = []): BridgeInput => ({ move: { x: 0, y: 0 }, aim: { x: 900, y: 450 }, pointer: { x: 640, y: 360 }, attackHeld: false, pressed, held: [] });

/** A scripted minute of play: into a gate, walk, swing, use skills. */
function play(seed: number): string[] {
  const game = createSession(seed);
  const out: string[] = [];
  game.frame(idle(["Enter", "Tab"]), 1 / 60, 100);
  game.frame(idle(["Digit1"]), 1 / 60, 100);
  for (let i = 0; i < 600; i++) {
    const t = i / 60;
    const input: BridgeInput = { ...idle(i % 45 === 0 ? ["KeyQ", "Space"] : []), move: { x: Math.cos(t), y: Math.sin(t * 0.7) }, attackHeld: i % 20 < 10 };
    const shot = game.frame(input, 1 / 60, 100);
    if (i % 60 === 0) out.push(JSON.stringify([shot.mode, shot.player.x.toFixed(2), shot.player.y.toFixed(2), shot.player.hp, shot.enemies.map((e) => `${e.kind}:${e.hp}`).join(",")]));
  }
  return out;
}

describe("the bridge another engine drives the game through", () => {
  it("the same seed and the same inputs always give the same game", () => {
    expect(play(7)).toEqual(play(7));
  });

  it("every snapshot is plain data that survives a trip through JSON", () => {
    const game = createSession(3);
    game.frame(idle(["Enter", "Tab"]), 1 / 60, 100);
    game.frame(idle(["Digit1"]), 1 / 60, 100);
    const shot = game.frame(idle(), 0.5, 100);
    expect(JSON.parse(JSON.stringify(shot))).toEqual(shot);
    expect(shot.mode).toBe("gate");
    expect(shot.gate?.rank).toBe("E");
  });

  it("frames shorter than one step add up instead of being lost", () => {
    const a = createSession(3);
    const b = createSession(3);
    for (const g of [a, b]) {
      g.frame(idle(["Enter", "Tab"]), 1 / 60, 100);
      g.frame(idle(["Digit1"]), 1 / 60, 100);
    }
    const walk = (): BridgeInput => ({ ...idle(), move: { x: 1, y: 0 } });
    const start = a.world.player.x;
    // One game in quarter-steps, the other in whole steps: they end in the same place.
    for (let i = 0; i < 240; i++) a.frame(walk(), 1 / 480, 100);
    for (let i = 0; i < 60; i++) b.frame(walk(), 1 / 120, 100);
    expect(a.world.player.x).toBeCloseTo(b.world.player.x, 5);
    expect(a.world.player.x).toBeGreaterThan(start + 50);
  });

  it("hands over the board's buttons, and a click on one acts as on the web", () => {
    const game = createSession(4);
    let shot = game.frame(idle(["Enter", "Tab"]), 1 / 60, 100);
    shot = game.frame(idle(), 1 / 60, 100);
    // The shop is a page of the Market: open the section first, then its page.
    const market = shot.buttons.find((b) => b.id === "section:market")!;
    shot = game.frame({ ...idle(["Mouse0"]), pointer: { x: market.x + 5, y: market.y + 5 } }, 1 / 60, 100);
    shot = game.frame(idle(), 1 / 60, 100);
    const shop = shot.buttons.find((b) => b.id === "tab:shop");
    expect(shop).toBeDefined();
    shot = game.frame({ ...idle(["Mouse0"]), pointer: { x: shop!.x + 5, y: shop!.y + 5 } }, 1 / 60, 100);
    expect(shot.tab).toBe("shop");
  });

  it("shares saves with the web version", () => {
    const w = createWorld(seeded(5));
    w.profile.gold = 4321;
    w.player.prog.level = 17;
    const game = createSession(1, JSON.stringify(toSave(w)));
    expect(game.world.profile.gold).toBe(4321);
    expect(game.world.player.prog.level).toBe(17);
    expect(JSON.parse(game.save()).profile.gold).toBe(4321);
  });

  it("rubbish input is ignored rather than breaking the game", () => {
    const game = createSession(2, "{not json");
    const bad = { move: { x: NaN, y: Infinity }, aim: { x: "a", y: null }, pointer: { x: undefined, y: 0 }, attackHeld: "yes", pressed: [3, null, "KeyQ"], held: [{}] } as unknown as BridgeInput;
    const shot = game.frame(bad, 0.2, NaN);
    expect(Number.isFinite(shot.player.x)).toBe(true);
  });
});
