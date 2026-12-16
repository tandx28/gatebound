import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { BUILDINGS } from "../game/hub";
import { createWorld, enterGate, type World } from "../game/world";
import { Ambience, ambienceTargets, BOARD_DIM, Footsteps, proximity, SILENT, STRIDE, type AmbienceOut } from "./ambience";
import { FakeContext, FakeSource } from "./fakeAudio";

function inTown(x = 1200, y = 980, boardOpen = false): World {
  const w = createWorld(seeded(3));
  w.town = { boardOpen, near: null, people: [], age: 0, talk: null, at: null, target: null, goal: null, inPortal: null, talks: { mara: 0, dov: 0 } };
  w.player.x = x;
  w.player.y = y;
  return w;
}

const door = BUILDINGS.find((b) => b.id === "smithy")!.door;

describe("ambience targets", () => {
  it("are silent on the board without a town, and in a gate", () => {
    expect(ambienceTargets(createWorld(seeded(1)))).toEqual(SILENT);
    const g = createWorld(seeded(2));
    g.hiddenChance = 0;
    enterGate(g, "E", { sealed: false });
    expect(ambienceTargets(g)).toEqual(SILENT);
    // Even if a town state were left behind, a gate is silent.
    g.town = { boardOpen: false, near: null, people: [], age: 0, talk: null, at: null, target: null, goal: null, inPortal: null, talks: { mara: 0, dov: 0 } };
    expect(ambienceTargets(g)).toEqual(SILENT);
  });

  it("fill the plaza: crowd, water and birds everywhere in it", () => {
    const t = ambienceTargets(inTown());
    expect(t.crowd).toBe(1);
    expect(t.birds).toBe(1);
    expect(t.fountain).toBeGreaterThan(0.25);
  });

  it("the forge is loud at the smithy door and fades with distance to nothing", () => {
    const at = ambienceTargets(inTown(door.x, door.y)).forge;
    const mid = ambienceTargets(inTown(door.x + 400, door.y)).forge;
    const far = ambienceTargets(inTown(2000, 1200)).forge;
    expect(at).toBe(1);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(at);
    expect(far).toBe(0);
  });

  it("step back under the open board", () => {
    const open = ambienceTargets(inTown(door.x, door.y, true));
    expect(open.crowd).toBeCloseTo(BOARD_DIM);
    expect(open.forge).toBeCloseTo(BOARD_DIM);
  });

  it("proximity is bounded and safe with junk", () => {
    expect(proximity(0, 10, 100)).toBe(1);
    expect(proximity(1000, 10, 100)).toBe(0);
    expect(proximity(Number.NaN, 10, 100)).toBe(0);
  });
});

describe("footsteps", () => {
  /** Walks the hunter right at `speed` units a second for `seconds`, at 60 frames a second. */
  function walk(f: Footsteps, w: World, speed: number, seconds: number): number {
    let steps = 0;
    for (let i = 0; i < seconds * 60; i++) {
      w.player.x += speed / 60;
      if (f.update(w)) steps += 1;
    }
    return steps;
  }

  it("fall at a walking cadence, about two and a half a second", () => {
    const w = inTown(400, 980);
    const f = new Footsteps();
    const steps = walk(f, w, 230, 4);
    expect(steps).toBeGreaterThanOrEqual(Math.floor((230 * 4) / STRIDE) - 1);
    expect(steps).toBeLessThanOrEqual(Math.ceil((230 * 4) / STRIDE) + 1);
  });

  it("are silent standing still, with the board open, outside town, and across a teleport", () => {
    const f = new Footsteps();
    const w = inTown();
    for (let i = 0; i < 120; i++) expect(f.update(w)).toBe(false);
    w.town!.boardOpen = true;
    expect(walk(f, w, 230, 2)).toBe(0);
    w.town = null;
    expect(walk(f, w, 230, 2)).toBe(0);
    const back = inTown();
    expect(f.update(back)).toBe(false);
    back.player.x += 600;
    expect(f.update(back)).toBe(false);
  });

  it("the first step of a walk comes promptly", () => {
    const f = new Footsteps();
    const w = inTown();
    f.update(w);
    let frames = 0;
    while (!f.update((w.player.x += 230 / 60, w)) && frames < 120) frames += 1;
    expect(frames / 60).toBeLessThan(0.25);
  });
});

describe("the ambience bed", () => {
  function mixer(): { ctx: FakeContext; out: AmbienceOut } {
    const ctx = new FakeContext();
    const amb = ctx.createGain();
    return { ctx, out: { ctx: ctx as unknown as BaseAudioContext, amb: amb as unknown as AudioNode } };
  }

  it("builds nothing until the town, plays its sparse sounds there, and frees its loops after leaving", () => {
    const { ctx, out } = mixer();
    const a = new Ambience();
    a.update(out, SILENT);
    expect(ctx.nodes.length).toBe(1);

    const town = ambienceTargets(inTown(door.x, door.y));
    for (let t = 0; t < 40; t += 1 / 30) {
      ctx.currentTime = t;
      a.update(out, town);
    }
    expect(a.stats.live).toBe(true);
    expect(a.stats.birds).toBeGreaterThan(0);
    expect(a.stats.strikes).toBeGreaterThan(4);
    expect(a.stats.drops).toBeGreaterThan(20);
    const loops = ctx.sources().filter((s: FakeSource) => s.loop);
    expect(loops.length).toBe(3);
    for (const v of ctx.allValues()) expect(Number.isFinite(v)).toBe(true);
    // Every one-shot it started is scheduled to stop.
    for (const s of ctx.sources()) if (!s.loop) expect(s.stopped).toBeGreaterThan(s.started!);

    for (let t = 40; t < 45; t += 1 / 30) {
      ctx.currentTime = t;
      a.update(out, SILENT);
    }
    expect(a.stats.live).toBe(false);
    for (const s of loops) expect(s.stopped).not.toBeNull();
    // The bed's output is cut from the mixer, taking every node behind it.
    const input = ctx.nodes[0];
    const outs = ctx.gains().filter((g) => g.outs.includes(input));
    expect(outs.length).toBe(1);
    expect(outs[0].disconnected).toBe(true);
  });

  it("no hammer is heard far from the smithy", () => {
    const { ctx, out } = mixer();
    const a = new Ambience();
    const far = ambienceTargets(inTown(2000, 1200));
    for (let t = 0; t < 20; t += 1 / 30) {
      ctx.currentTime = t;
      a.update(out, far);
    }
    expect(a.stats.strikes).toBe(0);
  });

  it("keeps the bed quiet: each part's level is a small share of full scale", () => {
    const { ctx, out } = mixer();
    const a = new Ambience();
    const loud = { crowd: 1, fountain: 1, forge: 1, birds: 1 };
    for (let t = 0; t < 30; t += 1 / 30) {
      ctx.currentTime = t;
      a.update(out, loud);
    }
    // The steady parts (crowd and water) are set by setTargetAtTime on their gains.
    const steady = ctx.gains().filter((g) => g.gain.written.length > 0 && g.gain.written.every((v) => v <= 0.2));
    expect(steady.length).toBeGreaterThan(0);
    // No single one-shot voice is louder than a quiet menu click.
    for (const g of ctx.gains()) {
      if (g.gain.written.length === 0) continue;
      const p = g.gain.peak();
      if (g.gain.written.includes(0.0001)) expect(p).toBeLessThanOrEqual(0.16);
    }
  });
});
