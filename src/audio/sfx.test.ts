// @ts-expect-error The project has no Node typings; the test runner provides the module.
import * as fs from "node:fs";
import { describe, expect, it } from "vitest";
import { SKILL_IDS, SKILL_SOUND } from "../game/config";
import { clampLevel, duckLevel, MAX_VOICES, mergeDuck, variation, VoiceLimiter } from "./mixer";
import { FakeContext } from "./fakeAudio";
import { pickVariant, recipeOf, RECIPES, SOUND_IDS, Sfx } from "./sfx";

const GAME = new URL("../game/", import.meta.url);

/** Every sound id the simulation names in its source: `sfx(w, …)` calls and cutscene `sound:` fields. */
function idsInGameSource(): Set<string> {
  const ids = new Set<string>();
  // Sub-folders too (the weekly masters live in game/weekly/).
  const files: string[] = fs.readdirSync(GAME, { recursive: true });
  for (const file of files) {
    if (!file.endsWith(".ts") || file.endsWith(".test.ts")) continue;
    const text: string = fs.readFileSync(new URL(file, GAME), "utf8");
    for (const call of text.matchAll(/sfx\(w,\s*([^;]*?)\);/g)) {
      // Only the strings a call can play: first, or after `?` or `:` (not those it compares against).
      for (const s of call[1].matchAll(/(?:^|[?:])\s*"([a-z]+)"/g)) ids.add(s[1]);
    }
    for (const s of text.matchAll(/sound:\s*"([a-z]+)"/g)) ids.add(s[1]);
  }
  return ids;
}

describe("sound recipes", () => {
  it("cover every sound id the game plays", () => {
    const ids = idsInGameSource();
    // Sanity: the scan found the common ones, so it is not silently empty.
    for (const known of ["hit", "crit", "swing", "dash", "levelup", "bosskill", "buy"]) expect(ids.has(known)).toBe(true);
    for (const id of ids) expect(SOUND_IDS, id).toContain(id);
  });

  it("give every skill a sound, its own or the one it borrows", () => {
    for (const id of SKILL_IDS) {
      const sound = SKILL_SOUND[id] ?? id;
      expect(recipeOf(sound), `${id} -> ${sound}`).not.toBeNull();
    }
  });

  it("do not find built-in object names as sounds", () => {
    for (const id of ["constructor", "toString", "__proto__", "hasOwnProperty"]) expect(recipeOf(id)).toBeNull();
  });

  it("have sane timing, caps and variation", () => {
    for (const [id, r] of Object.entries(RECIPES)) {
      expect(r.dur, id).toBeGreaterThan(0);
      expect(r.dur, id).toBeLessThan(2.5);
      if (r.max !== undefined) expect(r.max, id).toBeGreaterThanOrEqual(1);
      // More than a semitone either way would change what the sound is.
      expect(r.cents ?? 0, id).toBeLessThanOrEqual(150);
      if (r.duck) {
        expect(r.duck[0], id).toBeGreaterThan(0);
        expect(r.duck[0], id).toBeLessThanOrEqual(0.7);
        expect(r.duck[1], id).toBeLessThanOrEqual(2);
      }
    }
  });

  it("keep rewards and fanfares in tune", () => {
    for (const id of ["levelup", "quest", "gateclear", "roomclear", "chime", "buy", "stone", "surge"]) {
      expect(RECIPES[id].cents ?? 0, id).toBe(0);
    }
  });

  it("duck the music under the biggest moments only", () => {
    for (const id of ["bosskill", "phase", "death", "levelup", "gateclear"]) expect(RECIPES[id].duck, id).toBeDefined();
    for (const id of ["hit", "swing", "click", "dash", "block", "crit"]) expect(RECIPES[id].duck, id).toBeUndefined();
  });
});

describe("without Web Audio", () => {
  it("unlocking, playing and setting levels do nothing and never throw", () => {
    const s = new Sfx();
    expect(() => {
      s.unlock();
      s.setLevels(0.5, Number.NaN);
      s.play("hit");
      s.play("no such sound");
      s.setHidden(true);
    }).not.toThrow();
    expect(s.played).toBe(0);
    expect(s.mixer()).toBeNull();
  });

  it("plays nothing before the unlock, even with a context available", () => {
    const s = new Sfx();
    s.play("levelup");
    expect(s.played).toBe(0);
    expect(s.context()).toBeNull();
  });
});

describe("mixer rules", () => {
  it("clamps levels into 0 to 1 and treats junk as silence", () => {
    expect(clampLevel(0.4)).toBe(0.4);
    expect(clampLevel(-1)).toBe(0);
    expect(clampLevel(7)).toBe(1);
    expect(clampLevel(Number.NaN)).toBe(0);
    expect(clampLevel(Infinity)).toBe(0);
    expect(clampLevel("0.5")).toBe(0);
  });

  it("ducks while held, then returns to full", () => {
    expect(duckLevel(1, 2, 0.5)).toBeCloseTo(0.5);
    expect(duckLevel(2, 2, 0.5)).toBe(1);
    // Never silent, never louder than normal.
    expect(duckLevel(0, 1, 5)).toBeCloseTo(0.1);
    expect(duckLevel(0, 1, -1)).toBe(1);
  });

  it("merges overlapping ducks by the later end and the deeper cut", () => {
    let d = mergeDuck(0, { until: 0, depth: 0 }, 0.4, 1);
    expect(d).toEqual({ until: 1, depth: 0.4 });
    d = mergeDuck(0.5, d, 0.6, 0.2);
    expect(d.until).toBe(1);
    expect(d.depth).toBe(0.6);
    // Once the first has ended, a new one stands alone.
    d = mergeDuck(3, d, 0.3, 0.5);
    expect(d).toEqual({ until: 3.5, depth: 0.3 });
  });

  it("varies pitch and level within the bounds asked for", () => {
    let i = 0;
    const seq = [0, 1, 0.5, 0.5];
    const rand = () => seq[i++ % seq.length];
    const low = variation(rand, 100, 0.1);
    expect(low.pitch).toBeCloseTo(Math.pow(2, -100 / 1200));
    expect(low.gain).toBeCloseTo(1.1);
    const mid = variation(rand, 100, 0.1);
    expect(mid.pitch).toBeCloseTo(1);
    expect(mid.gain).toBeCloseTo(1);
    // No spread asked for: exactly as written.
    expect(variation(Math.random, 0, 0)).toEqual({ pitch: 1, gain: 1 });
  });
});

describe("voice limiting", () => {
  const opts = { gap: 0.045, max: 3 };

  it("lets the same sound through once per instant", () => {
    const v = new VoiceLimiter();
    expect(v.allow("hit", 0, 0.1, opts)).toBe(true);
    expect(v.allow("hit", 0, 0.1, opts)).toBe(false);
    expect(v.allow("hit", 0.02, 0.1, opts)).toBe(false);
    expect(v.allow("hit", 0.05, 0.1, opts)).toBe(true);
  });

  it("caps copies of one sound while they ring, then frees them", () => {
    const v = new VoiceLimiter();
    expect(v.allow("kill", 0, 1, opts)).toBe(true);
    expect(v.allow("kill", 0.1, 1, opts)).toBe(true);
    expect(v.allow("kill", 0.2, 1, opts)).toBe(true);
    expect(v.allow("kill", 0.3, 1, opts)).toBe(false);
    expect(v.allow("kill", 1.05, 1, opts)).toBe(true);
  });

  it("caps all voices, but an urgent sound still plays", () => {
    const v = new VoiceLimiter(4);
    for (let i = 0; i < 4; i++) expect(v.allow(`s${i}`, 0, 1, opts)).toBe(true);
    expect(v.count(0.5)).toBe(4);
    expect(v.allow("other", 0.5, 1, opts)).toBe(false);
    expect(v.allow("bosskill", 0.5, 1, { ...opts, urgent: true })).toBe(true);
    expect(v.count(2)).toBe(0);
  });

  it("a frame with fifty hits starts only one", () => {
    const v = new VoiceLimiter();
    let started = 0;
    for (let i = 0; i < 50; i++) if (v.allow("hit", 1, 0.14, { gap: 0.03, max: 5 })) started += 1;
    expect(started).toBe(1);
    expect(MAX_VOICES).toBeGreaterThan(8);
  });
});

describe("the town's sounds, rendered into a recording stand-in", () => {
  const HUB = ["portal", "bounty", "marks", "hint", "heat", "talk", "step_town"];

  /** Plays a recipe into the fake context; returns it and the sum of every voice's peak level. */
  function render(id: string): { ctx: FakeContext; level: number } {
    const ctx = new FakeContext();
    const out = ctx.createGain();
    RECIPES[id].play({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode, t: 0, noise: { duration: 1.5 } as AudioBuffer, p: 1 });
    const level = ctx.gains().filter((g) => g !== out).reduce((s, g) => s + g.gain.peak(), 0);
    return { ctx, level };
  }

  it("every recipe writes only finite values, and every source it starts also stops", () => {
    for (const id of SOUND_IDS) {
      const { ctx } = render(id);
      for (const v of ctx.allValues()) expect(Number.isFinite(v), id).toBe(true);
      for (const s of ctx.sources()) {
        expect(s.started, id).not.toBeNull();
        expect(s.stopped, id).toBeGreaterThan(s.started!);
        // The town's sounds ring no longer than the voice limiter counts them for, give or take a tail.
        if (HUB.includes(id)) expect(s.stopped!, id).toBeLessThanOrEqual(RECIPES[id].dur + 0.1);
      }
    }
  });

  it("sit at the level of the menu sounds, well under the combat sounds", () => {
    const hit = render("hit").level;
    for (const id of HUB) {
      const { level } = render(id);
      expect(level, id).toBeGreaterThan(0.05);
      expect(level, id).toBeLessThan(0.6);
      expect(level, id).toBeLessThan(hit);
    }
    // Footsteps repeat a few times a second: quieter than a menu click.
    expect(render("step_town").level).toBeLessThanOrEqual(render("click").level);
  });

  it("rewards stay in tune; footsteps and speech vary; none of them ducks the music", () => {
    for (const id of ["portal", "bounty", "marks", "hint"]) expect(RECIPES[id].cents ?? 0, id).toBe(0);
    for (const id of ["step_town", "talk"]) {
      expect(RECIPES[id].cents ?? 0, id).toBeGreaterThan(0);
      expect(RECIPES[id].max ?? 4, id).toBeLessThanOrEqual(2);
    }
    for (const id of HUB) expect(RECIPES[id].duck, id).toBeUndefined();
  });

  it("a run of footsteps faster than a walk is thinned by the limiter", () => {
    const r = RECIPES.step_town;
    const v = new VoiceLimiter();
    let started = 0;
    for (let i = 0; i < 20; i++) if (v.allow("step_town", i * 0.05, r.dur, { gap: r.gap!, max: r.max! })) started += 1;
    expect(started).toBeLessThanOrEqual(7);
    expect(started).toBeGreaterThanOrEqual(5);
  });
});

describe("takes: several builds of each combat sound, played in turn", () => {
  type Take = (v: Parameters<(typeof RECIPES)["hit"]["play"]>[0]) => void;
  function renderTake(take: Take): { ctx: FakeContext; level: number; shape: string } {
    const ctx = new FakeContext();
    const out = ctx.createGain();
    take({ ctx: ctx as unknown as AudioContext, out: out as unknown as AudioNode, t: 0, noise: { duration: 1.5 } as AudioBuffer, p: 1 });
    const level = ctx.gains().filter((g) => g !== out).reduce((s, g) => s + g.gain.peak(), 0);
    // What the take is made of: its sources and their starting frequencies, not their random offsets.
    const shape = ctx.nodes
      .map((n) => {
        const f = (n as unknown as { frequency?: { written: number[]; value: number } }).frequency;
        return f ? `${n.kind}:${Math.round(f.written[0] ?? f.value)}` : n.kind;
      })
      .join(",");
    return { ctx, level, shape };
  }

  it("never picks the same take twice running, and reaches every take", () => {
    let rand = 0;
    const r = () => (rand = (rand * 9301 + 49297) % 233280) / 233280;
    for (const n of [2, 3, 4]) {
      let last = -1;
      const seen = new Set<number>();
      for (let i = 0; i < 200; i++) {
        const k = pickVariant(n, last, r);
        expect(k).not.toBe(last);
        expect(k).toBeGreaterThanOrEqual(0);
        expect(k).toBeLessThan(n);
        seen.add(k);
        last = k;
      }
      expect(seen.size).toBe(n);
    }
    expect(pickVariant(1, 0, r)).toBe(0);
  });

  it("the busiest combat sounds and every enemy death have more than one take, each built differently", () => {
    for (const id of ["swing", "hit", "crit", "kill", "block", "hurt", "dash", "shot", "kill_beast", "kill_brute", "kill_caster", "kill_brood"]) {
      const takes = [RECIPES[id].play, ...(RECIPES[id].variants ?? [])];
      expect(takes.length, id).toBeGreaterThanOrEqual(2);
      const shapes = new Set(takes.map((t) => renderTake(t).shape));
      expect(shapes.size, id).toBe(takes.length);
    }
  });

  it("every take writes finite values, stops what it starts, and sits near its sound's first take", () => {
    for (const id of SOUND_IDS) {
      const first = renderTake(RECIPES[id].play).level;
      for (const t of RECIPES[id].variants ?? []) {
        const { ctx, level } = renderTake(t);
        for (const v of ctx.allValues()) expect(Number.isFinite(v), id).toBe(true);
        for (const s of ctx.sources()) expect(s.stopped!, id).toBeLessThanOrEqual(RECIPES[id].dur + 0.1);
        // Within a factor of two of the first take, so no take jumps out of the mix.
        expect(level, id).toBeLessThan(first * 2);
        expect(level, id).toBeGreaterThan(first * 0.5);
      }
    }
  });

  it("kind voices never duck the music, are capped, and growls sit well under a hit", () => {
    const hit = renderTake(RECIPES.hit.play).level;
    for (const id of SOUND_IDS.filter((x) => x.startsWith("kill_") || x.startsWith("growl_"))) {
      expect(RECIPES[id].duck, id).toBeUndefined();
      expect(RECIPES[id].max ?? 4, id).toBeLessThanOrEqual(3);
      if (id.startsWith("growl_")) expect(renderTake(RECIPES[id].play).level, id).toBeLessThan(hit * 0.5);
    }
  });
});
