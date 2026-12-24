import { describe, expect, it } from "vitest";
import { STEP, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import type { Enemy, World } from "../state";
import { step } from "../world";
import { coneOf, windCone } from "./duel";
import { arena, botFight, StillHands, watch } from "./duelHarness";

const V = WEEKLY_BOSSES.ashduelist;

const vesk = (w: World) => w.enemies.find((e) => e.kind === "ashduelist") as Enemy;

/** Hold a master's health inside a band for each part of a fight, so every stage is fought for a while. */
function stages(kinds: string[], w: World, t: number): void {
  const band = t < 40 ? [0.7, 1] : t < 80 ? [0.4, 0.58] : [0.08, 0.28];
  for (const e of w.enemies) {
    if (!kinds.includes(e.kind) || !e.boss) continue;
    e.hp = Math.max(e.maxHp * band[0], Math.min(e.maxHp * band[1], e.hp));
  }
  w.player.hp = w.player.d.maxHp;
}

function clearFloor(w: World): void {
  w.zones = [];
  w.bars = [];
  w.shockwaves = [];
  w.projectiles = [];
}

describe("Vesk, the Ashen Duelist", () => {
  it("uses every move across his three stages, and every blow is warned first", () => {
    const w = arena(["ashduelist"], 5, true);
    const moves = new Set<string>();
    let ash = false;
    const out = botFight(w, 120, (w, t) => {
      stages(["ashduelist"], w, t);
      const e = vesk(w);
      if (!e) return;
      moves.add(e.state === "windup" ? `windup:${e.sx}` : e.state);
      if (e.stage === 2 && w.bars.length > 0) ash = true;
    });
    expect(out.problems).toEqual([]);
    for (const m of ["windup:1", "windup:2", "hop", "dwind", "lunge", "guard", "leap"]) expect(moves, m).toContain(m);
    expect(ash, "ash lines in the last stage").toBe(true);
    expect(vesk(w).stage).toBe(2);
  });

  it("holds the cut for a different time each swing, and the cone is full only when it falls", () => {
    const w = arena(["ashduelist"], 9);
    const e = vesk(w);
    const holds = new Set<number>();
    for (let i = 0; i < 12; i++) {
      // Seen as a player sees it: the cone's fill reaches 1 on the very step the blade falls.
      windCone(e, 0, V.cut.half, V.cut.reach, V.cut.min + w.rng() * (V.cut.max - V.cut.min));
      holds.add(Math.round(e.extraCd * 10));
      expect(coneOf(e)!.k).toBeCloseTo(0, 5);
    }
    expect(holds.size).toBeGreaterThan(4);
    expect(Math.min(...holds) / 10).toBeGreaterThanOrEqual(V.cut.min - 0.05);
  });

  it("turns a blow in his guard and answers with a warned riposte", () => {
    const w = arena(["ashduelist"], 3);
    w.allies = [];
    const e = vesk(w);
    const p = w.player;
    e.x = p.x + 80;
    e.y = p.y;
    e.state = "guard";
    e.t = 1;
    const hp = e.hp;
    expect(damageEnemy(w, e, 500, false, p.x, p.y, 100)).toBe(false);
    expect(e.hp).toBe(hp);
    expect(e.state).toBe("windup");
    expect(e.sx).toBe(3);
    const before = p.hp;
    // No harm while the riposte is still being warned...
    const hands = new StillHands();
    for (let t = 0; t < V.guard.wind - 0.05; t += STEP) step(w, hands, STEP);
    expect(p.hp).toBe(before);
    // ...then it lands on a hunter who stayed.
    for (let t = 0; t < 0.1; t += STEP) step(w, hands, STEP);
    expect(p.hp).toBeLessThan(before);
    // Out of his guard, blows land as usual.
    e.state = "stalk";
    e.inv = 0;
    expect(damageEnemy(w, e, 500, false, p.x, p.y, 100)).toBe(true);
    expect(e.hp).toBeLessThan(hp);
  });

  it("throws the hunter clear, harmlessly, as each stage begins", () => {
    const w = arena(["ashduelist"], 4);
    w.allies = [];
    const e = vesk(w);
    const p = w.player;
    for (const [share, stage] of [[0.58, 1], [0.28, 2]] as const) {
      clearFloor(w);
      e.x = p.x + 40;
      e.y = p.y;
      e.state = "stalk";
      e.cd = 0;
      e.hp = Math.round(e.maxHp * share);
      const before = p.hp;
      step(w, new StillHands(), STEP);
      expect(e.stage).toBe(stage);
      expect(Math.hypot(p.kx, p.ky)).toBeGreaterThan(500);
      expect(p.kx).toBeLessThan(0);
      const out = watch(w, 1.3, new StillHands());
      expect(out.problems).toEqual([]);
      expect(p.hp).toBe(before);
    }
  });

  it("can be killed, and his round ends", () => {
    const w = arena(["ashduelist"], 2);
    const e = vesk(w);
    e.state = "stalk";
    e.inv = 0;
    e.hp = 10;
    damageEnemy(w, e, 1000, false, w.player.x, w.player.y, 0);
    expect(e.hp).toBe(0);
    watch(w, 0.5, new StillHands());
    expect(w.mode).toBe("cleared");
  });

  it("fights fairly beside other masters: they take turns with their big moves", () => {
    for (const kinds of [["ashduelist", "choir"], ["ashduelist", "lumen", "choir"]] as const) {
      const w = arena([...kinds], 8, true);
      let lull = false;
      const out = botFight(w, 40, (w, t) => {
        stages(["ashduelist", "lumen", "umbra", "choir"], w, t);
        if (w.bossLull > 0) lull = true;
      });
      expect(out.problems).toEqual([]);
      expect(lull).toBe(true);
      expect(w.enemies.some((e) => e.kind === "ashduelist")).toBe(true);
    }
  });
});
