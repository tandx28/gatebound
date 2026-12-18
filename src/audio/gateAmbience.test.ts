import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { makeEnemy } from "../game/enemies";
import { THEMES } from "../game/rooms";
import { createWorld, enterGate, enterRoom } from "../game/world";
import type { AmbienceOut } from "./ambience";
import { FakeContext } from "./fakeAudio";
import { BEDS, BOSS_DIM, GateAmbience, gateAmbienceTargets, nextEventIn } from "./gateAmbience";

function inGate() {
  const w = createWorld(seeded(8));
  w.hiddenChance = 0;
  enterGate(w, "E", { sealed: false });
  return w;
}

describe("gate ambience targets", () => {
  it("are silent on the board and in town", () => {
    const w = createWorld(seeded(1));
    expect(gateAmbienceTargets(w).level).toBe(0);
    w.town = { boardOpen: false, near: null, people: [], age: 0, talk: null, at: null, target: null, goal: null, inPortal: null, talks: { mara: 0, dov: 0 } };
    expect(gateAmbienceTargets(w).theme).toBeNull();
  });

  it("follow the room's theme in a gate, and step back under a boss", () => {
    const w = inGate();
    expect(gateAmbienceTargets(w)).toEqual({ theme: "gate", level: 1 });
    const room = w.dungeon!.rooms.find((r) => r.kind === "normal")!;
    enterRoom(w, room.id, null);
    expect(THEMES).toContain(gateAmbienceTargets(w).theme);
    w.enemies.push({ ...makeEnemy("brute", 100, 100, "E"), boss: true });
    expect(gateAmbienceTargets(w).level).toBe(BOSS_DIM);
  });
});

describe("gate ambience beds", () => {
  it("every theme has a bed with events, all quiet", () => {
    for (const [theme, bed] of Object.entries(BEDS)) {
      expect(bed.events.length, theme).toBeGreaterThan(0);
      for (const l of [bed.rumble, bed.wind, bed.hum]) expect(l).toBeLessThanOrEqual(1);
    }
    expect(BEDS.cavern.events.map((e) => e.id)).toContain("drip");
    expect(BEDS.crypt.events.map((e) => e.id)).toContain("chains");
    expect(BEDS.hall.wind).toBeGreaterThan(0.5);
    expect(BEDS.shrine.hum).toBeGreaterThan(0.5);
  });

  it("schedules events inside each theme's range", () => {
    let s = 1;
    const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (const [theme, bed] of Object.entries(BEDS) as [keyof typeof BEDS, (typeof BEDS)["hall"]][]) {
      for (const ev of bed.events) {
        for (let i = 0; i < 50; i++) {
          const dt = nextEventIn(ev.id, theme, r);
          expect(dt).toBeGreaterThanOrEqual(ev.every[0]);
          expect(dt).toBeLessThanOrEqual(ev.every[1]);
        }
      }
    }
    expect(nextEventIn("drip", "hall", r)).toBe(Infinity);
  });

  it("plays its events, writes only finite values, and lets the nodes go when leaving", () => {
    for (const theme of Object.keys(BEDS) as (keyof typeof BEDS)[]) {
      const ctx = new FakeContext();
      const mix = { ctx, amb: ctx.createGain() } as unknown as AmbienceOut;
      let s = 7;
      const amb = new GateAmbience(() => (s = (s * 16807) % 2147483647) / 2147483647);
      for (let t = 0; t < 90; t += 0.1) {
        ctx.currentTime = t;
        amb.update(mix, { theme, level: 1 });
      }
      const played = Object.values(amb.stats).reduce((a, b) => a + b, 0);
      expect(played, theme).toBeGreaterThan(2);
      for (const v of ctx.allValues()) expect(Number.isFinite(v), theme).toBe(true);
      // Every gain stays small: a bed, not a sound effect.
      for (const g of ctx.gains()) if (g !== (mix.amb as unknown)) expect(g.gain.peak(), theme).toBeLessThanOrEqual(1);
      for (let t = 90; t < 95; t += 0.1) {
        ctx.currentTime = t;
        amb.update(mix, { theme: null, level: 0 });
      }
      expect(amb.liveCount(), theme).toBe(0);
      for (const src of ctx.sources()) expect(src.stopped, theme).not.toBeNull();
    }
  });

  it("a new room's theme fades the old bed while the new one rises", () => {
    const ctx = new FakeContext();
    const mix = { ctx, amb: ctx.createGain() } as unknown as AmbienceOut;
    const amb = new GateAmbience(() => 0.5);
    amb.update(mix, { theme: "cavern", level: 1 });
    ctx.currentTime = 1;
    amb.update(mix, { theme: "crypt", level: 1 });
    expect(amb.liveCount()).toBe(2);
    ctx.currentTime = 4;
    amb.update(mix, { theme: "crypt", level: 1 });
    expect(amb.liveCount()).toBe(1);
  });
});
