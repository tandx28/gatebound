import { describe, expect, it } from "vitest";
import { STEP, WEEKLY_BOSSES } from "../config";
import { damageEnemy } from "../enemies";
import type { Enemy, World } from "../state";
import { step } from "../world";
import { arena, botFight, StillHands, watch } from "./duelHarness";
import { twinStage } from "./twins";

const T = WEEKLY_BOSSES.twins;
const lumen = (w: World) => w.enemies.find((e) => e.kind === "lumen") as Enemy;
const umbra = (w: World) => w.enemies.find((e) => e.kind === "umbra") as Enemy;

function stages(w: World, t: number): void {
  const band = t < 40 ? [0.7, 1] : t < 80 ? [0.45, 0.58] : [0.12, 0.28];
  for (const e of w.enemies) if (e.boss) e.hp = Math.max(e.maxHp * band[0], Math.min(e.maxHp * band[1], e.hp));
  w.player.hp = w.player.d.maxHp;
}

function calm(w: World): void {
  w.zones = [];
  w.bars = [];
  w.shockwaves = [];
  w.projectiles = [];
  w.allies = [];
  for (const e of w.enemies) {
    e.state = "idle";
    e.cd = 5;
    e.cd2 = 5;
    e.inv = 0;
  }
}

describe("the Eclipse Twins", () => {
  it("come as a pair, and every move of both fires across the stages, warned", () => {
    const w = arena(["lumen"], 6, true);
    expect(w.enemies.map((e) => e.kind).sort()).toEqual(["lumen", "umbra"]);
    const out = botFight(w, 120, stages);
    expect(out.problems).toEqual([]);
    for (const m of ["lumen:windup", "lumen:dwind", "lumen:lunge", "lumen:cast", "lumen:swapwind", "umbra:boltwind", "umbra:vanish", "umbra:ringwind", "umbra:swapwind"]) expect(out.seen, m).toContain(m);
  });

  it("share one stage, turn together, push the hunter clear harmlessly, and say so once", () => {
    const w = arena(["lumen"], 3);
    calm(w);
    const l = lumen(w);
    const u = umbra(w);
    const p = w.player;
    l.x = p.x + 50;
    l.y = p.y;
    // Lumen untouched, Umbra badly hurt: together just under the first line.
    l.hp = l.maxHp;
    u.hp = Math.round(u.maxHp * 0.15);
    expect(twinStage(w, l)).toBe(1);
    expect(twinStage(w, u)).toBe(1);
    const notices = w.notices.length;
    const before = p.hp;
    step(w, new StillHands(), STEP);
    expect(l.stage).toBe(1);
    expect(u.stage).toBe(1);
    expect(w.notices.length).toBe(notices + 1);
    // Each sister throws the hunter away from herself; either way, clear.
    expect(Math.hypot(p.kx, p.ky)).toBeGreaterThan(500);
    watch(w, 1.2, new StillHands());
    expect(p.hp).toBe(before);
  });

  it("swap the hurt sister out of reach (cover), once a stage", () => {
    const w = arena(["lumen"], 4);
    calm(w);
    const l = lumen(w);
    const u = umbra(w);
    const p = w.player;
    u.x = p.x + 60;
    u.y = p.y;
    l.x = p.x + 500;
    l.y = p.y;
    l.cd2 = 0;
    u.hp = Math.round(u.maxHp * 0.3);
    l.hp = l.maxHp;
    step(w, new StillHands(), STEP);
    expect(l.state).toBe("swapwind");
    expect(u.state).toBe("swapwind");
    expect(u.inv).toBeGreaterThan(0.5);
    watch(w, T.swap.wind + 0.05, new StillHands());
    // Umbra now stands where Lumen was, far off; Lumen comes at the hunter from Umbra's old place.
    expect(Math.hypot(u.x - p.x, u.y - p.y)).toBeGreaterThan(300);
    expect(l.state).toBe("dwind");
    // Spent for this stage: the same plight does not bring a second cover.
    calm(w);
    l.cd2 = 0;
    u.x = p.x + 60;
    l.x = p.x + 500;
    step(w, new StillHands(), STEP);
    expect(l.state).not.toBe("swapwind");
  });

  it("leave the last twin enraged when one falls: last stage, a harmless push, and her sister's moves", () => {
    const w = arena(["lumen"], 5);
    calm(w);
    const l = lumen(w);
    const u = umbra(w);
    u.hp = 5;
    damageEnemy(w, u, 1000, false, w.player.x, w.player.y, 0);
    const before = w.player.hp;
    l.x = w.player.x + 50;
    l.y = w.player.y;
    // The blow's hit-stop holds the world a few steps first.
    for (let i = 0; i < 12 && l.sy !== 100; i++) step(w, new StillHands(), STEP);
    expect(w.enemies.map((e) => e.kind)).toEqual(["lumen"]);
    expect(l.stage).toBe(2);
    expect(l.sy).toBe(100);
    expect(w.player.kx).toBeLessThan(-500);
    expect(w.player.hp).toBe(before);
    // Alone, she still fights: and dashes twice running at times.
    // A fresh hunter here would fall at once: let the blows pass to watch her moves.
    w.player.iframes = 1e9;
    const out = watch(w, 30, new StillHands());
    expect(out.problems).toEqual([]);
    expect(out.seen).toContain("lumen:lunge");
  });

  it("end the round only when both have fallen", () => {
    const w = arena(["lumen"], 2);
    calm(w);
    const l = lumen(w);
    const u = umbra(w);
    l.hp = 5;
    damageEnemy(w, l, 1000, false, w.player.x, w.player.y, 0);
    watch(w, 0.5, new StillHands());
    expect(w.mode).toBe("gate");
    u.inv = 0;
    u.state = "idle";
    u.hp = 5;
    damageEnemy(w, u, 1000, false, w.player.x, w.player.y, 0);
    watch(w, 0.5, new StillHands());
    expect(w.mode).toBe("cleared");
  });

  it("fight fairly in a trio", () => {
    const w = arena(["lumen", "ashduelist", "choir"], 9, true);
    const out = botFight(w, 40, stages);
    expect(out.problems).toEqual([]);
  });
});
