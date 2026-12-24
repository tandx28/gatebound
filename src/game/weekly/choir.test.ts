import { describe, expect, it } from "vitest";
import { STEP, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import type { Enemy, World } from "../state";
import { step } from "../world";
import { chordOf, mirrorsOf, realChoir } from "./choir";
import { arena, botFight, StillHands, watch } from "./duelHarness";

const C = WEEKLY_BOSSES.choir;
const real = (w: World) => realChoir(w) as Enemy;

function stages(w: World, t: number): void {
  const band = t < 40 ? [0.7, 1] : t < 80 ? [0.4, 0.58] : [0.08, 0.28];
  const e = realChoir(w);
  if (e) e.hp = Math.max(e.maxHp * band[0], Math.min(e.maxHp * band[1], e.hp));
  w.player.hp = w.player.d.maxHp;
}

/** Run until the real singer has split and its copies stand on the floor. */
function untilSplit(w: World): void {
  for (let i = 0; i < 600 && mirrorsOf(w).length === 0; i++) step(w, new StillHands(), STEP);
  // One more step brings the copies off the spawn queue onto the floor.
  step(w, new StillHands(), STEP);
}

describe("the Mirror Choir", () => {
  it("sings every song across its stages, each warned, with more singers each stage", () => {
    const w = arena(["choir"], 6, true);
    const songs = new Set<string>();
    const counts = [0, 0, 0];
    const out = botFight(w, 120, (w, t) => {
      stages(w, t);
      const e = realChoir(w);
      if (!e) return;
      if (e.state === "chant" || e.state === "cast") songs.add(String(e.n));
      if (chordOf(e)) songs.add("chord-on");
      counts[e.stage] = Math.max(counts[e.stage], mirrorsOf(w).length + 1);
    });
    expect(out.problems).toEqual([]);
    // split, volley, ring, canon, chord
    for (const s of ["0", "1", "2", "3", "4", "chord-on"]) expect(songs, s).toContain(s);
    expect(counts).toEqual(C.singers);
  });

  it("puts copies on the floor that are not bosses, carry no name and are never hurt", () => {
    const w = arena(["choir"], 3);
    w.allies = [];
    untilSplit(w);
    const copies = mirrorsOf(w);
    expect(copies.length).toBe(C.singers[0] - 1);
    // Only the real singer is a boss, so only it has the boss bar.
    expect(w.enemies.filter((e) => e.boss)).toEqual([real(w)]);
    for (const c of copies) {
      expect(c.label).toBeNull();
      expect(c.xp).toBe(0);
    }
    const e = real(w);
    e.inv = 0;
    const hp = e.hp;
    expect(damageEnemy(w, e, 300, false, e.x, e.y, 0)).toBe(true);
    expect(e.hp).toBeLessThan(hp);
  });

  it("shatters a copy that is struck: no damage, a warned shard ring, a moment's silence", () => {
    const w = arena(["choir"], 4);
    w.allies = [];
    untilSplit(w);
    const e = real(w);
    const copy = mirrorsOf(w)[0];
    const waves = w.shockwaves.length;
    expect(damageEnemy(w, copy, 300, false, copy.x, copy.y, 0)).toBe(false);
    expect(copy.hp).toBe(copy.maxHp);
    expect(w.shockwaves.length).toBe(waves + 1);
    expect(w.shockwaves[w.shockwaves.length - 1].wait).toBeGreaterThanOrEqual(C.shards.wait);
    expect(e.cd).toBeGreaterThanOrEqual(C.silence - 1e-9);
    watch(w, 0.3, new StillHands());
    expect(w.enemies.includes(copy)).toBe(false);
    expect(mirrorsOf(w).length).toBe(C.singers[0] - 2);
  });

  it("never sings first: its copies begin each song before it", () => {
    const w = arena(["choir"], 5);
    w.allies = [];
    w.player.iframes = 1e9;
    untilSplit(w);
    let checked = 0;
    watch(w, 30, new StillHands(), (w) => {
      const e = realChoir(w);
      if (!e || e.state !== "cast") return;
      for (const m of mirrorsOf(w)) if (m.state === "cast") {
        expect(m.t).toBeLessThan(e.t);
        checked += 1;
      }
    });
    expect(checked).toBeGreaterThan(0);
  });

  it("closes the chord with its gap toward the real singer: safe in the gap, hurt outside, once", () => {
    for (const inGap of [true, false]) {
      const w = arena(["choir"], 7);
      w.allies = [];
      untilSplit(w);
      const e = real(w);
      const p = w.player;
      e.hp = Math.round(e.maxHp * 0.25);
      step(w, new StillHands(), STEP);
      w.zones = [];
      w.shockwaves = [];
      w.projectiles = [];
      e.state = "drift";
      e.cd = 100;
      // A chord round the hunter's spot, warned, then closing.
      e.tx = p.x;
      e.ty = p.y;
      e.sx = C.chord.from;
      e.ay = C.chord.warn;
      e.hasHit = false;
      const hands = new StillHands();
      // A fresh hunter would fall to the one blow; give them the health to watch it close.
      p.hp = 100000;
      const before = p.hp;
      let hits = 0;
      let last = p.hp;
      for (let t = 0; t < C.chord.warn + C.chord.from / C.chord.speed + 1; t += STEP) {
        // The hunter stands 150 from the centre, in the gap's direction or opposite it.
        const a = Math.atan2(e.y - e.ty, e.x - e.tx) + (inGap ? 0 : Math.PI);
        p.x = e.tx + Math.cos(a) * 150;
        p.y = e.ty + Math.sin(a) * 150;
        p.iframes = 0;
        step(w, hands, STEP);
        if (p.hp < last) hits += 1;
        last = p.hp;
        if (t < C.chord.warn - 0.05) expect(p.hp).toBe(before);
      }
      expect(hits).toBe(inGap ? 0 : 1);
      expect(chordOf(e)).toBeNull();
    }
  });

  it("dissolves its copies at a new stage and splits again with more", () => {
    const w = arena(["choir"], 8);
    w.allies = [];
    untilSplit(w);
    const e = real(w);
    const p = w.player;
    const before = p.hp;
    w.zones = [];
    w.shockwaves = [];
    w.projectiles = [];
    e.hp = Math.round(e.maxHp * 0.55);
    step(w, new StillHands(), STEP);
    expect(e.stage).toBe(1);
    expect(Math.hypot(p.kx, p.ky)).toBeGreaterThan(500);
    expect(p.hp).toBe(before);
    for (let i = 0; i < 5; i++) step(w, new StillHands(), STEP);
    expect(mirrorsOf(w).length).toBe(0);
    untilSplit(w);
    expect(mirrorsOf(w).length).toBe(C.singers[1] - 1);
  });

  it("falls, takes its copies with it, and ends the round", () => {
    const w = arena(["choir"], 2);
    w.allies = [];
    untilSplit(w);
    const e = real(w);
    e.inv = 0;
    e.hp = 5;
    damageEnemy(w, e, 1000, false, e.x, e.y, 0);
    watch(w, 0.6, new StillHands());
    expect(w.enemies.length).toBe(0);
    expect(w.mode).toBe("cleared");
  });

  it("sings fairly beside another master", () => {
    const w = arena(["choir", "lumen"], 9, true);
    const out = botFight(w, 40, stages);
    expect(out.problems).toEqual([]);
  });
});
