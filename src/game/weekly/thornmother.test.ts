import { describe, expect, it } from "vitest";
import type { Controls } from "../../engine/input";
import { seeded } from "../../engine/rng";
import { STEP, WEEKLY_BOSSES, type EnemyKind } from "../config";
import { applyLoadout, Bot, squadFor, type Loadout } from "../balance/bot";
import type { Enemy, World } from "../state";
import { createWorld, enterRush, step } from "../world";
import { damageEnemy } from "../enemies";
import { BUD_LABEL, budOf, hedgeGap, SPROUT_LABEL } from "./thornmother";

const T = WEEKLY_BOSSES.thornmother;
const MONDAY = 20808;

class Still implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 700;
  aimY = 450;
  attackHeld = false;
  axis() {
    return { x: 0, y: 0 };
  }
  consume() {
    return false;
  }
}

function run(w: World, seconds: number, c: Controls = new Still(), each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(w, c, STEP);
    each?.();
  }
}

/** A weekly rush arena with just these masters in its one round. */
function arena(kinds: EnemyKind[], seed = 5, load?: Loadout): World {
  const w = createWorld(seeded(seed));
  w.today = MONDAY;
  if (load) applyLoadout(w, load);
  enterRush(w, true);
  w.enemies = [];
  w.spawnQueue = [];
  w.rushPlan = [kinds];
  w.rushIdx = -1;
  w.towerRest = 0.01;
  if (!load) w.allies = [];
  run(w, 0.05);
  return w;
}

const mother = (w: World): Enemy => w.enemies.find((e) => e.kind === "thornmother")!;

describe("the Thornmother", () => {
  it("uses every move over a long fight, and stays on the floor", () => {
    const w = arena(["thornmother"]);
    w.player.iframes = 1e9;
    const e = mother(w);
    const seen = new Set<string>();
    let lashes = 0;
    for (let i = 0; i < Math.round(120 / STEP); i++) {
      const before = w.zones.length;
      step(w, new Still(), STEP);
      if (w.thorns.seeds.length) seen.add("seeds");
      if (w.zones.length - before >= 5) lashes += 1;
      if (e.state === "windup") seen.add("burst");
      if (w.enemies.some((o) => o.label === SPROUT_LABEL)) seen.add("sprout");
      if (budOf(w)) seen.add("bloom");
      // Walk her down through her stages.
      if (i % 120 === 0) e.hp = Math.max(e.maxHp * 0.2, e.hp - e.maxHp * 0.02);
      w.player.x = 700 + Math.cos(i / 300) * 140;
      w.player.y = 450 + Math.sin(i / 300) * 100;
      expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
    }
    if (lashes > 0) seen.add("lash");
    expect([...seen].sort()).toEqual(["bloom", "burst", "lash", "seeds", "sprout"]);
    expect(e.stage).toBe(2);
    expect(w.thorns.hedge).toBeGreaterThan(0);
  });

  it("warns before anything hurts: no blow lands on the step it appears", () => {
    const w = arena(["thornmother"], 9);
    const e = mother(w);
    e.hp = e.maxHp * 0.25;
    // Every zone she makes must still be counting down on the step it is made.
    for (let i = 0; i < Math.round(60 / STEP); i++) {
      const old = new Set(w.zones);
      const shocks = new Set(w.shockwaves);
      w.player.hp = w.player.d.maxHp;
      step(w, new Still(), STEP);
      for (const z of w.zones) if (!old.has(z)) expect(z.t).toBeGreaterThan(0.4);
      for (const s of w.shockwaves) if (!shocks.has(s)) expect(s.wait).toBeGreaterThan(0.4);
    }
  });

  it("a seed lies still, then shows its circle, then leaves thorns that slow", () => {
    const w = arena(["thornmother"]);
    w.player.iframes = 1e9;
    const e = mother(w);
    e.cd = 99;
    w.thorns.seeds.push({ x: 400, y: 450, lie: 0.5, radius: 72, damage: 50, warn: T.seeds.warn });
    run(w, 0.3);
    expect(w.zones.some((z) => z.x === 400)).toBe(false);
    run(w, 0.3);
    expect(w.zones.some((z) => z.x === 400 && z.owner === e)).toBe(true);
    expect(w.thorns.patches.length).toBe(1);
    run(w, T.seeds.warn + 0.1);
    w.player.iframes = 0;
    w.player.x = 400;
    w.player.y = 450;
    const hp = w.player.hp;
    run(w, 0.05);
    expect(w.player.hp).toBeLessThan(hp);
    expect(w.player.ail.slowT).toBeGreaterThan(0);
  });

  it("a stage change throws the hunter clear without hurting them", () => {
    const w = arena(["thornmother"]);
    const e = mother(w);
    run(w, 1);
    w.player.x = e.x + 60;
    w.player.y = e.y;
    w.player.iframes = 0;
    w.zones = [];
    w.thorns.seeds = [];
    e.cd = 99;
    e.hp = e.maxHp * 0.55;
    const hp = w.player.hp;
    run(w, STEP);
    expect(e.stage).toBe(1);
    expect(w.player.kx).toBeGreaterThan(300);
    expect(w.player.hp).toBe(hp);
    expect(w.zones.filter((z) => z.owner === e).length).toBe(0);
  });

  it("the bud mends her if left, and wilts her if broken in time", () => {
    const left = arena(["thornmother"]);
    left.player.iframes = 1e9;
    let e = mother(left);
    e.hp = e.maxHp * 0.5;
    run(left, 2);
    e.extraCd = 99;
    e.state = "idle";
    e.cd = 0;
    // Force the bloom by leaving only it open: far from the hunter, sproutlings full.
    left.player.x = 60;
    left.player.y = 60;
    let tries = 0;
    while (!budOf(left) && tries++ < 2000) {
      run(left, STEP);
      if (e.state === "idle" && e.cd > 0.2) e.cd = 0;
    }
    expect(budOf(left)).not.toBeNull();
    const hp = e.hp;
    run(left, T.bloom.time + 0.2);
    expect(budOf(left)).toBeNull();
    expect(e.hp).toBeGreaterThan(hp);
    expect(left.shockwaves.length).toBeGreaterThan(0);

    const broke = arena(["thornmother"]);
    broke.player.iframes = 1e9;
    e = mother(broke);
    e.hp = e.maxHp * 0.5;
    run(broke, 2);
    e.extraCd = 99;
    tries = 0;
    while (!budOf(broke) && tries++ < 2000) {
      run(broke, STEP);
      if (e.state === "idle" && e.cd > 0.2) e.cd = 0;
    }
    const bud = budOf(broke)!;
    expect(bud.label).toBe(BUD_LABEL);
    bud.hp = 0;
    run(broke, 0.05);
    expect(e.state).toBe("wilt");
  });

  it("in her last stage the hedge grows in, hurts and shoves, and wilts when she is low", () => {
    const w = arena(["thornmother"]);
    const e = mother(w);
    w.player.iframes = 1e9;
    e.hp = e.maxHp * 0.25;
    run(w, 0.1);
    expect(w.thorns.hedgeTo).toBe(T.hedge.inset);
    run(w, 4);
    expect(w.thorns.hedge).toBeGreaterThan(40);
    w.player.iframes = 0;
    // A fresh hunter's health would not survive the hedge's blow: give plenty, to measure it.
    w.player.hp = 1e5;
    w.player.x = 10;
    w.player.y = 450;
    const hp = w.player.hp;
    run(w, STEP);
    expect(w.player.hp).toBeLessThan(hp);
    expect(w.player.kx).toBeGreaterThan(0);
    expect(hedgeGap(700, 450, w.thorns.hedge)).toBeGreaterThan(100);
    w.player.iframes = 1e9;
    e.hp = e.maxHp * (T.hedge.wilt - 0.01);
    run(w, 3);
    expect(w.thorns.hedge).toBe(0);
  });

  it("can be killed, and takes her sproutlings, bud and thorns with her", () => {
    const w = arena(["thornmother"]);
    w.player.iframes = 1e9;
    const e = mother(w);
    e.hp = e.maxHp * 0.25;
    run(w, 20);
    e.hp = 0;
    run(w, 1);
    expect(w.enemies.some((o) => o.label === SPROUT_LABEL || o.label === BUD_LABEL)).toBe(false);
    expect(w.thorns.seeds.length).toBe(0);
    expect(w.thorns.patches.length).toBe(0);
    expect(w.mode).toBe("cleared");
  });

  it("shares a room fairly with two other masters", () => {
    const w = arena(["thornmother", "forgeheart", "herald"]);
    w.player.iframes = 1e9;
    run(w, 40, new Still(), () => {
      for (const e of w.enemies) expect(Number.isFinite(e.x) && Number.isFinite(e.y)).toBe(true);
    });
    const e = mother(w);
    e.hp = e.maxHp * 0.25;
    run(w, 1);
    // A smaller hedge when others are up.
    expect(w.thorns.hedgeTo).toBe(T.hedge.shared);
  });
  it("is not cut short by the generic boss roar at half health: a bloom in hand survives a hit to 45%", () => {
    const w = arena(["thornmother"]);
    const e = mother(w);
    e.hp = e.maxHp * 0.58;
    run(w, 1.6);
    e.state = "idle";
    e.cd = 0;
    e.extraCd = 99;
    w.player.iframes = 1e9;
    for (let i = 0; i < Math.round(30 / STEP) && e.state !== "bloom"; i++) {
      step(w, new Still(), STEP);
      e.extraCd = 99;
    }
    expect(e.state).toBe("bloom");
    w.notices = [];
    damageEnemy(w, e, e.hp - e.maxHp * 0.45, false, w.player.x, w.player.y, 0);
    expect(e.state).toBe("bloom");
    expect(e.phase).toBe(1);
    expect(w.notices.some((n) => n.body.includes("hold back"))).toBe(false);
  });
});

/** Bot fights, for the balance report: THORN=1 npx vitest run src/game/weekly/thornmother.test.ts */
const env: Record<string, string | undefined> = (globalThis as { process?: { env: Record<string, string> } }).process?.env ?? {};
describe.runIf(!!env.THORN)("the Thornmother, fought by the bot", () => {
  it("reports a win rate and fight time at level 58 Rank S", () => {
    const rows: string[] = [];
    for (const [level, kind] of [[58, env.KIND ?? "thornmother"], [60, env.KIND ?? "thornmother"]] as [number, EnemyKind][]) {
      let wins = 0;
      let secs = 0;
      let pots = 0;
      const lows: number[] = [];
      const src2: Record<string, number> = {};
      const runs = Number(env.RUNS ?? 16);
      for (let seed = 1; seed <= runs; seed++) {
        const w = arena([kind], seed * 7, { level, build: { str: 0.45, vit: 0.35, agi: 0.2 }, gear: ["nightglass", "bastion_plate"], potions: 3, echoes: squadFor("S", level) });
        const bot = new Bot(0.08);
        let t = 0;
        let low = 1;
        while (w.mode === "gate" && t < 300) {
          low = Math.min(low, w.player.hp / w.player.d.maxHp);
          const hp0 = w.player.hp;
          const zs = w.zones.filter((z) => z.t <= STEP * 1.5 && Math.hypot(z.x - w.player.x, z.y - w.player.y) < z.radius + 20).map((z) => z.radius);
          bot.update(w, STEP);
          step(w, bot, STEP);
          if (w.player.hp < hp0) {
            const p = w.player;
            const src = zs.length ? `zone${zs[0]}` : w.thorns.patches.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.radius) ? "patch" : w.thorns.hedge > 0 && hedgeGap(p.x, p.y, w.thorns.hedge) < 20 ? "hedge" : w.shockwaves.length ? "ring" : "other";
            src2[src] = (src2[src] ?? 0) + hp0 - w.player.hp;
          }
          t += STEP;
          w.sounds.length = 0;
          w.notices.length = 0;
        }
        lows.push(Math.round(low * 100));
        pots += 3 - w.profile.potions;
        if (w.mode === "cleared") {
          wins += 1;
          secs += t;
        }
      }
      rows.push(`${kind} level ${level}: ${wins}/${runs} wins, ${wins ? (secs / wins).toFixed(0) : "-"} s a win, potions ${pots}, lowest hp % ${lows.join(" ")} ${JSON.stringify(src2)}`);
    }
    console.log(rows.join("\n"));
  }, 600000);
});

