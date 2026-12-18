import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { KINDS, type EnemyKind } from "../game/config";
import { makeEnemy } from "../game/enemies";
import { createWorld, enterArena } from "../game/world";
import { RECIPES } from "./sfx";
import { CombatVoices, FAMILY, GROWLS_PER_FRAME } from "./voices";

function arena() {
  const w = createWorld(seeded(4));
  enterArena(w);
  return w;
}
const corpse = (kind: EnemyKind) => ({ kind, x: 0, y: 0, radius: 10, facing: 0, t: 1.6 });

describe("enemy voices", () => {
  it("every kind has a family, and every family's death has a recipe", () => {
    for (const kind of Object.keys(KINDS) as EnemyKind[]) {
      expect(FAMILY[kind], kind).toBeDefined();
      expect(RECIPES[`kill_${FAMILY[kind]}`], kind).toBeDefined();
    }
  });

  it("swaps each queued kill for its kind's death, one for one, in order", () => {
    const w = arena();
    const v = new CombatVoices();
    expect(v.sounds(w, [])).toEqual([]);
    w.corpses.push(corpse("brute"), corpse("swarmer"));
    expect(v.sounds(w, ["hit", "kill", "kill", "crit"])).toEqual(["hit", "kill_brute", "kill_beast", "crit"]);
    // The same corpses next frame are not new.
    expect(v.sounds(w, ["kill"])).toEqual(["kill"]);
  });

  it("leaves a boss's fall to its own sound", () => {
    const w = arena();
    const v = new CombatVoices();
    w.corpses.push(corpse("commander"));
    expect(v.sounds(w, ["bosskill"])).toEqual(["bosskill"]);
  });

  it("growls as an enemy starts its wind-up, once, and caps a crowd", () => {
    const w = arena();
    const v = new CombatVoices();
    const crowd = Array.from({ length: 6 }, () => makeEnemy("swarmer", 100, 100, "E"));
    w.enemies.push(...crowd);
    for (const e of crowd) e.state = "chase";
    expect(v.sounds(w, [])).toEqual([]);
    for (const e of crowd) e.state = "windup";
    const out = v.sounds(w, []);
    expect(out.length).toBe(GROWLS_PER_FRAME);
    expect(out.every((id) => id === "growl_beast")).toBe(true);
    // Still winding up: no second growl.
    expect(v.sounds(w, [])).toEqual([]);
  });

  it("is silent during a cutscene and for an enemy first seen mid-wind-up", () => {
    const w = arena();
    const v = new CombatVoices();
    const e = makeEnemy("brute", 100, 100, "E");
    e.state = "windup";
    w.enemies.push(e);
    expect(v.sounds(w, [])).toEqual([]);
  });
});
