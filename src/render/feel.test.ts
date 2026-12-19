import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { makeEnemy } from "../game/enemies";
import type { FloatText } from "../game/state";
import { createWorld, enterGate } from "../game/world";
import { Feel, FEEL, numberSize, Numbers, NUMBERS, popScale } from "./feel";

const text = (x: number, y: number, t: string, color = "#ffffff", big = false): FloatText => ({ x, y, text: t, life: 0.6, color, big });

describe("damage numbers", () => {
  it("merges hits that stack on one target into one growing number", () => {
    const n = new Numbers();
    n.take([text(100, 100, "12")]);
    n.step(0.1);
    n.take([text(110, 104, "8")]);
    expect(n.items).toHaveLength(1);
    expect(n.items[0].text).toBe("20");
    // It pops again when the new hit joins it.
    expect(n.items[0].pop).toBe(0);
  });

  it("keeps apart hits on different targets, heals and late hits", () => {
    const n = new Numbers();
    n.take([text(100, 100, "12"), text(400, 100, "9"), text(100, 100, "+5", "#6dff9c", true)]);
    expect(n.items).toHaveLength(3);
    n.step(0.6);
    n.take([text(100, 100, "3")]);
    expect(n.items.map((i) => i.text)).toContain("3");
  });

  it("stacks two words at one spot one above the other instead of printing them over each other", () => {
    const n = new Numbers();
    n.take([text(100, 100, "0  BLOCKED (84)", "#7fd8ff", true), text(104, 100, "0  BLOCKED (524)", "#7fd8ff", true)]);
    expect(n.items).toHaveLength(2);
    expect(n.items[1].h - n.items[0].h).toBeGreaterThanOrEqual(NUMBERS.wordGap);
    // A word far off starts at the usual height.
    n.take([text(600, 100, "DODGED")]);
    expect(n.items[2].h).toBe(NUMBERS.start);
  });

  it("reports crits, draws them larger, and makes them pop harder", () => {
    const n = new Numbers();
    const crits = n.take([text(50, 60, "40", "#ffd84a", true), text(300, 60, "40")]);
    expect(crits).toEqual([{ x: 50, y: 60 }]);
    const [crit, plain] = n.items;
    expect(crit.crit).toBe(true);
    expect(numberSize(crit)).toBeGreaterThan(numberSize(plain));
    crit.pop = plain.pop = 0.05;
    expect(popScale(crit)).toBeGreaterThan(popScale(plain));
  });

  it("arcs up, falls back and is gone at the end of its life", () => {
    const n = new Numbers();
    n.take([text(0, 0, "7")], seeded(3));
    const heights: number[] = [];
    for (let i = 0; i < 8; i++) {
      n.step(0.1);
      if (n.items[0]) heights.push(n.items[0].h);
    }
    const top = Math.max(...heights);
    expect(top).toBeGreaterThan(heights[0]);
    expect(heights[heights.length - 1]).toBeLessThan(top);
    n.step(1);
    expect(n.items).toHaveLength(0);
  });

  it("never sees the same text twice", () => {
    const n = new Numbers();
    const t = text(0, 0, "5");
    n.take([t]);
    n.take([t]);
    expect(n.items).toHaveLength(1);
    expect(n.items[0].text).toBe("5");
  });
});

describe("feel", () => {
  it("squashes a struck enemy and lets it spring back", () => {
    const w = createWorld(seeded(1));
    enterGate(w, "E");
    const e = makeEnemy("swarmer", w.player.x + 60, w.player.y, "E");
    w.enemies = [e];
    const feel = new Feel();
    feel.update(w, 1 / 60, []);
    e.flash = 0.1;
    feel.update(w, 1 / 60, []);
    expect(feel.impacts.map((i) => i.kind)).toEqual(["hit"]);
    const hit = feel.squashOf(e, 0.02);
    expect(hit.up).toBeLessThan(1);
    // Pushed away from the hunter, who stands to its left.
    expect(hit.ox).toBeGreaterThan(0);
    const later = feel.squashOf(e, FEEL.squashTime);
    expect(later).toEqual({ across: 1, up: 1, ox: 0, oy: 0 });
  });

  it("slows time for a moment when a gate is cleared, and only then", () => {
    const w = createWorld(seeded(2));
    enterGate(w, "E");
    const feel = new Feel();
    feel.update(w, 1 / 60, []);
    expect(feel.timeScale).toBe(1);
    w.clearT = 2;
    feel.update(w, 1 / 60, []);
    expect(feel.timeScale).toBeLessThan(0.5);
    for (let i = 0; i < 60; i++) feel.update(w, 1 / 60, []);
    expect(feel.timeScale).toBe(1);
  });

  it("does not move the camera when shake is turned off", () => {
    const w = createWorld(seeded(4));
    enterGate(w, "E");
    w.settings.shake = false;
    const feel = new Feel();
    w.shake = 10;
    feel.update(w, 1 / 60, []);
    expect(feel.camera(w, 1.23)).toEqual({ x: 0, y: 0, z: 0, zoom: 1 });
  });
});
