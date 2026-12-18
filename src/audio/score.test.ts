import { describe, expect, it } from "vitest";
import { SONG_STEPS, STEPS_PER_BAR, compose, midiToHz, chordNotes } from "./compose";
import type { MusicState } from "./director";
import { FakeContext, FakeGain, FakeNode, FakeSource } from "./fakeAudio";
import type { Mixer } from "./mixer";
import { CALM_AFTER, Music } from "./music";
import { bossPhase, composeExplore, composePiece, composeSection, FORMS, PIECE_THEMES, pieceSeed, roleAt, sectionNotes, tierOf, type Section } from "./score";

const piece = (seed: number, i = 0) => composePiece(pieceSeed(seed, PIECE_THEMES[i % PIECE_THEMES.length], i % 3), PIECE_THEMES[i % PIECE_THEMES.length], i % 3);

describe("gate pieces", () => {
  it("are deterministic for a seed, theme and tier", () => {
    for (const theme of PIECE_THEMES) {
      expect(composePiece(77, theme, 1)).toEqual(composePiece(77, theme, 1));
      expect(composeSection(composePiece(77, theme, 1), 5)).toEqual(composeSection(composePiece(77, theme, 1), 5));
      expect(composeExplore(composePiece(77, theme, 1), 3)).toEqual(composeExplore(composePiece(77, theme, 1), 3));
    }
  });

  it("vary widely: many seeds give many modes, tempos, instruments, grooves and forms", () => {
    const pieces = Array.from({ length: 120 }, (_, i) => piece(i * 31 + 5, i));
    const distinct = (f: (p: (typeof pieces)[number]) => unknown) => new Set(pieces.map((p) => JSON.stringify(f(p)))).size;
    expect(distinct((p) => p.scaleName)).toBeGreaterThanOrEqual(6);
    expect(distinct((p) => p.bpm)).toBeGreaterThanOrEqual(25);
    expect(distinct((p) => p.voice)).toBe(6);
    expect(distinct((p) => p.groove)).toBe(8);
    expect(distinct((p) => p.form)).toBe(FORMS.length);
    expect(distinct((p) => [p.voice, p.groove, p.scaleName, p.bpm, p.form])).toBeGreaterThan(100);
  });

  it("give each theme several compositions, which differ between gates", () => {
    for (const theme of PIECE_THEMES) {
      const songs = new Set(Array.from({ length: 12 }, (_, g) => sectionNotes(composeSection(composePiece(pieceSeed(g + 1, theme, 0), theme, 0), 0))));
      expect(songs.size, theme).toBe(12);
      const voices = new Set(Array.from({ length: 40 }, (_, g) => composePiece(pieceSeed(g + 1, theme, 0), theme, 0).voice));
      expect(voices.size, theme).toBeGreaterThanOrEqual(3);
    }
  });

  it("run faster at higher tiers", () => {
    expect(tierOf("E")).toBe(0);
    expect(tierOf("C")).toBe(1);
    expect(tierOf("S")).toBe(2);
    for (const theme of PIECE_THEMES) {
      const avg = (t: number) => Array.from({ length: 30 }, (_, g) => composePiece(g + 100, theme, t).bpm).reduce((a, b) => a + b) / 30;
      expect(avg(2), theme).toBeGreaterThan(avg(0));
    }
  });

  it("never play the same four bars twice running, nor the same eight", () => {
    for (let n = 0; n < 40; n++) {
      const p = piece(n * 13 + 1, n);
      const fight = Array.from({ length: 30 }, (_, i) => sectionNotes(composeSection(p, i)));
      const calm = Array.from({ length: 12 }, (_, i) => sectionNotes(composeExplore(p, i)));
      for (const run of [fight, calm]) {
        for (let i = 0; i + 1 < run.length; i++) expect(run[i + 1], `piece ${n} section ${i}`).not.toBe(run[i]);
        for (let i = 0; i + 3 < run.length; i++) expect(run[i + 2] + run[i + 3]).not.toBe(run[i] + run[i + 1]);
      }
    }
  });

  it("forms open on A, never repeat a role twice running, and hold builds and breakdowns", () => {
    for (const form of FORMS) {
      expect(form[0]).toBe("A");
      // Including where the form wraps round to its start.
      for (let i = 0; i < form.length; i++) expect(form[(i + 1) % form.length]).not.toBe(form[i]);
      expect(form).toContain("build");
      expect(form).toContain("breakdown");
      expect(form).toContain("B");
    }
    const p = piece(9);
    expect(roleAt(p, 0)).toBe("A");
    expect(roleAt(p, p.form.length)).toBe("A");
  });

  it("sections are whole and in the scale, in an audible range", () => {
    for (let n = 0; n < 30; n++) {
      const p = piece(n * 7 + 3, n);
      const secs: Section[] = [...Array.from({ length: 8 }, (_, i) => composeSection(p, i)), composeExplore(p, 0), composeExplore(p, 1)];
      const allowed = new Set(p.scale.map((x) => (p.root + x) % 12));
      for (const s of secs) {
        expect(s.bass.length).toBe(SONG_STEPS);
        expect(s.lead.length).toBe(SONG_STEPS);
        expect(s.kickBars.length).toBe(4);
        for (const b of [...s.kickBars, ...s.snareBars, ...s.hatBars, ...s.tomBars]) expect(b.length).toBe(STEPS_PER_BAR);
        for (const note of [...s.bass, ...s.arp, ...s.lead, ...[0, 1, 2, 3].flatMap((b) => chordNotes(s, b))]) {
          if (note === null) continue;
          expect(allowed.has(((note % 12) + 12) % 12)).toBe(true);
          expect(midiToHz(note)).toBeGreaterThan(40);
          expect(midiToHz(note)).toBeLessThan(5000);
        }
      }
    }
  });

  it("the calm bed has no drums; breakdowns drop the snare; builds roll", () => {
    const p = piece(21);
    const calm = composeExplore(p, 0);
    expect([...calm.kickBars, ...calm.snareBars, ...calm.hatBars, ...calm.tomBars].flat().some(Boolean)).toBe(false);
    for (let i = 0; i < 12; i++) {
      const s = composeSection(p, i);
      if (s.role === "breakdown") expect(s.snareBars.flat().some(Boolean)).toBe(false);
      if (s.role === "build") expect(s.snareBars[3].every(Boolean)).toBe(true);
    }
  });

  it("boss phases climb and quicken the same song", () => {
    const s = compose(50, "boss");
    expect(bossPhase(s, 1)).toBe(s);
    const two = bossPhase(s, 2);
    const three = bossPhase(s, 3);
    expect(two.bpm).toBeGreaterThan(s.bpm);
    expect(three.bpm).toBeGreaterThan(two.bpm);
    expect(two.root).toBe(s.root + 1);
    expect(three.hat.every(Boolean)).toBe(true);
    expect(two.lead.map((n) => (n === null ? null : n - 1))).toEqual(s.lead);
  });
});

/** A stand-in mixer around the fake context. */
function fakeMix(): { ctx: FakeContext; mix: Mixer } {
  const ctx = new FakeContext();
  const music = ctx.createGain();
  return { ctx, mix: { ctx, music, musicLevel: 1 } as unknown as Mixer };
}

/** Each sounding note's own envelope gain, with when it sounds (vibrato depths, which drive pitch, left out). */
function notes(ctx: FakeContext): { peak: number; from: number; to: number }[] {
  const amps = new Map<FakeGain, { peak: number; from: number; to: number }>();
  for (const src of ctx.sources()) {
    let n: FakeNode | undefined = src;
    while (n && !(n instanceof FakeGain)) n = n.outs[0];
    if (!n || !n.outs.every((o) => o instanceof FakeNode)) continue;
    const a = amps.get(n) ?? { peak: n.gain.peak(), from: Infinity, to: -Infinity };
    a.from = Math.min(a.from, (src as FakeSource).started ?? 0);
    a.to = Math.max(a.to, (src as FakeSource).stopped ?? 0);
    amps.set(n, a);
  }
  return [...amps.values()];
}

/** The loudest moment: the sum of every note's peak sounding then, sampled every 20 ms. */
function loudest(ctx: FakeContext, seconds: number): number {
  const all = notes(ctx);
  let max = 0;
  for (let t = 0; t < seconds; t += 0.02) {
    let sum = 0;
    for (const a of all) if (a.from <= t && t < a.to) sum += a.peak;
    max = Math.max(max, sum);
  }
  return max;
}

function play(states: (t: number) => MusicState, seconds: number): { ctx: FakeContext; music: Music } {
  const { ctx, mix } = fakeMix();
  const music = new Music();
  for (let t = 0; t < seconds; t += 0.05) {
    ctx.currentTime = t;
    music.update(mix, states(t));
  }
  return { ctx, music };
}

describe("playing gate pieces", () => {
  const fight = (seed: number, theme: MusicState["theme"], room = 1): MusicState => ({ scene: "gate", intensity: 1, seed, kind: "gate", theme, tier: 1, room });

  it("writes no NaN or infinity into any parameter", () => {
    for (const theme of PIECE_THEMES) {
      const { ctx } = play((t) => (t < 10 ? fight(300, theme) : { ...fight(300, theme), scene: "explore", intensity: 0 }), 20);
      for (const v of ctx.allValues()) expect(Number.isFinite(v), theme).toBe(true);
    }
  });

  it("stays as loud as the old gate song, not louder: no clipping into the limiter", () => {
    const old = Math.max(...[11, 12, 13].map((seed) => loudest(play(() => ({ scene: "gate", intensity: 1, seed, kind: "gate" }), 12).ctx, 12)));
    for (const theme of PIECE_THEMES) {
      for (const seed of [11, 12, 13]) {
        const peak = loudest(play(() => fight(seed, theme), 12).ctx, 12);
        expect(peak, `${theme} ${seed}`).toBeLessThan(old * 1.35);
        expect(peak, `${theme} ${seed}`).toBeGreaterThan(old * 0.3);
      }
    }
  });

  it("moves to a new section in a new room, and to the calm bed once a room stays clear", () => {
    let room = 1;
    let scene: MusicState["scene"] = "gate";
    const { ctx, mix } = fakeMix();
    const music = new Music();
    const at = (t: number) => {
      ctx.currentTime = t;
      music.update(mix, { ...fight(500, "crypt", room), scene, intensity: scene === "gate" ? 1 : 0 });
    };
    for (let t = 0; t < 2; t += 0.05) at(t);
    const first = music.stats.section;
    room = 2;
    for (let t = 2; t < 6; t += 0.05) at(t);
    expect(music.stats.section).not.toBe(first);
    expect(music.log.some((l) => l.includes("room 2"))).toBe(true);
    scene = "explore";
    for (let t = 6; t < 6 + CALM_AFTER + 4; t += 0.05) at(t);
    expect(music.stats.role).toBe("explore");
    scene = "gate";
    for (let t = 13; t < 17; t += 0.05) at(t);
    expect(music.stats.role).not.toBe("explore");
  });

  it("a room of another theme brings another piece, cross-faded", () => {
    let theme: MusicState["theme"] = "cavern";
    const { ctx, mix } = fakeMix();
    const music = new Music();
    for (let t = 0; t < 8; t += 0.05) {
      if (t > 4) theme = "hall";
      ctx.currentTime = t;
      music.update(mix, fight(600, theme));
      if (t > 4.2 && t < 5) expect(music.stats.decks).toBe(2);
    }
    expect(music.stats.theme).toBe("hall");
    expect(music.log.filter((l) => l.includes("piece")).length).toBe(2);
  });

  it("a long fight runs through many different sections", () => {
    const { music } = play(() => fight(700, "armoury"), 120);
    const sections = music.log.filter((l) => l.includes("section"));
    expect(sections.length).toBeGreaterThan(8);
    const roles = new Set(sections.map((l) => l.split(" ")[3]));
    expect(roles.size).toBeGreaterThanOrEqual(3);
  });

  it("a boss's phase change brings its tightened song", () => {
    let phase = 1;
    const { ctx, mix } = fakeMix();
    const music = new Music();
    for (let t = 0; t < 6; t += 0.05) {
      if (t > 3) phase = 2;
      ctx.currentTime = t;
      music.update(mix, { scene: "boss", intensity: 1, seed: 999, kind: "boss", phase });
    }
    expect(music.stats.key).toBe("boss:999:2");
    expect(music.stats.bpm).toBe(bossPhase(compose(999, "boss"), 2).bpm);
  });
});
