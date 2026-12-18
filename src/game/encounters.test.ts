import { describe, expect, it } from "vitest";
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { ENCOUNTER, PACT, RANKS, ROOM, STEP } from "./config";
import { encounterAllowed, ENCOUNTER_KINDS, rollEncounter, warePrice, type EncounterKind } from "./encounters";
import { damageEnemy } from "./enemies";
import { PACT_IDS } from "./heat";
import type { World } from "./state";
import { createWorld, enterGate, enterRoom, step } from "./world";

class FakeControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  move = { x: 0, y: 0 };
  private presses = new Set<string>();
  axis() {
    return this.move;
  }
  press(code: string) {
    this.presses.add(code);
  }
  consume(...codes: string[]) {
    let hit = false;
    for (const c of codes) if (this.presses.delete(c)) hit = true;
    return hit;
  }
}

function run(w: World, c: Controls, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    step(w, c, STEP);
    if (w.mode !== "gate") return;
  }
}

/** A Rank E gate with this encounter, the hunter standing in its room. Untouchable unless `hurt`. */
function at(kind: EncounterKind, seed = 5, opts: { mimic?: boolean; offer?: number } = {}): { w: World; c: FakeControls } {
  const w = createWorld(seeded(seed));
  w.profile.tips = false;
  w.player.prog.level = 5;
  enterGate(w, "E", { sealed: false });
  const enc = rollEncounter(w, w.rng, kind)!;
  if (opts.mimic !== undefined) enc.mimic = opts.mimic;
  if (opts.offer !== undefined) enc.offer = opts.offer;
  enterRoom(w, enc.roomId, null);
  return { w, c: new FakeControls() };
}

/** Kill everything in the room (ordinary enemies only), and step once so it counts. */
function clearRoom(w: World, c: Controls): void {
  for (const e of w.enemies) e.hp = 0;
  run(w, c, STEP * 2);
}

describe("when encounters happen", () => {
  it("about one gate in three, never in the first gate or a sealed one", () => {
    let n = 0;
    const runs = 120;
    for (let s = 1; s <= runs; s++) {
      const w = createWorld(seeded(s * 7));
      w.profile.tips = false;
      enterGate(w, "E", { sealed: false });
      if (w.encounter) n += 1;
    }
    expect(n / runs).toBeGreaterThan(0.2);
    expect(n / runs).toBeLessThan(0.47);
    const first = createWorld(seeded(1));
    enterGate(first, "E");
    expect(encounterAllowed(first)).toBe(false);
    const sealed = createWorld(seeded(1));
    sealed.profile.tips = false;
    enterGate(sealed, "E", { sealed: true });
    expect(encounterAllowed(sealed)).toBe(false);
    expect(sealed.encounter).toBeNull();
  });

  it("there are seven, each placed in an ordinary room", () => {
    expect(ENCOUNTER_KINDS.length).toBe(7);
    for (const kind of ENCOUNTER_KINDS) {
      const { w } = at(kind);
      expect(w.dungeon!.rooms[w.encounter!.roomId].kind).toBe("normal");
    }
  });
});

describe("the Ledger Thief", () => {
  it("flees, never strikes, and escapes through a door with its loot if not caught", () => {
    const { w, c } = at("thief");
    const thief = w.enemies.find((e) => e.role === "thief")!;
    expect(thief.dmg).toBe(0);
    // Everything else stands still, so only the thief is in play.
    w.enemies = [thief];
    w.player.iframes = 0;
    const hp = w.player.hp;
    const gold = w.run.gold;
    run(w, c, ENCOUNTER.thief.flee + 12);
    expect(w.enemies.includes(thief)).toBe(false);
    expect(w.encounter!.stage).toBe("done");
    expect(w.run.gold).toBe(gold);
    expect(w.player.hp).toBe(hp);
  });

  it("caught, it pays gold and an item", () => {
    const { w, c } = at("thief");
    const thief = w.enemies.find((e) => e.role === "thief")!;
    w.enemies = [thief];
    thief.hp = 0;
    const items = w.run.items.length;
    run(w, c, STEP * 2);
    expect(w.run.gold).toBeGreaterThanOrEqual(Math.round(ENCOUNTER.thief.gold * RANKS.E.xpMult));
    expect(w.run.items.length).toBe(items + 1);
    expect(w.encounter!.stage).toBe("done");
  });
});

describe("the cursed altar", () => {
  it("appears once the room is clear, and E takes its pact for the rest of the gate", () => {
    const { w, c } = at("altar", 5, { offer: PACT_IDS.indexOf("blood") });
    expect(w.encounter!.stage).toBe("active");
    clearRoom(w, c);
    const enc = w.encounter!;
    expect(enc.stage).toBe("offer");
    w.player.x = enc.x + 30;
    w.player.y = enc.y;
    c.press("KeyE");
    run(w, c, STEP);
    expect(enc.pact).toBe("blood");
    // A blow now lands harder.
    const room = w.dungeon!.rooms.find((r) => r.kind === "normal" && !r.cleared)!;
    enterRoom(w, room.id, null);
    const e = w.enemies[0];
    const before = e.hp;
    e.ward = 0;
    damageEnemy(w, e, 10, false, e.x - 10, e.y, 0);
    expect(before - e.hp).toBe(Math.round(10 * PACT.dealt));
  });

  it("E out of reach does nothing", () => {
    const { w, c } = at("altar");
    clearRoom(w, c);
    w.player.x = 60;
    w.player.y = 60;
    c.press("KeyE");
    run(w, c, STEP);
    expect(w.encounter!.pact).toBeNull();
  });
});

describe("the sealed vault", () => {
  it("waits for its seal to be broken; then shuts the doors, sends waves, and opens for a reward", () => {
    const { w, c } = at("vault");
    w.player.mantleT = 1e6;
    clearRoom(w, c);
    const enc = w.encounter!;
    expect(enc.stage).toBe("offer");
    expect(w.doorsOpen).toBe(true);
    // Left alone, nothing happens.
    run(w, c, 10);
    expect(w.enemies.length).toBe(0);
    w.player.x = enc.x + 40;
    w.player.y = enc.y;
    c.press("KeyE");
    run(w, c, STEP);
    expect(enc.stage).toBe("hold");
    expect(w.doorsOpen).toBe(false);
    run(w, c, 1.7);
    expect(w.enemies.length).toBe(ENCOUNTER.vault.wave);
    // Waves arrive gathering themselves, never mid-blow.
    for (const e of w.enemies) expect(e.state === "recover" || e.t > 0).toBe(true);
    for (let t = 0; t < ENCOUNTER.vault.time + 2; t += 0.5) {
      for (const e of w.enemies) e.hp = 0;
      run(w, c, 0.5);
    }
    clearRoom(w, c);
    expect(enc.stage).toBe("done");
    expect(w.doorsOpen).toBe(true);
    expect(w.run.items.length).toBeGreaterThan(0);
  });
});

describe("the rival", () => {
  it("duels alone, by name, and pays when beaten", () => {
    const { w, c } = at("rival");
    expect(w.enemies.length).toBe(1);
    const rival = w.enemies[0];
    expect(rival.role).toBe("rival");
    expect(rival.label).toBe(w.encounter!.name);
    // Its first move waits: arriving is never a blow.
    expect(rival.t).toBeGreaterThan(1);
    rival.hp = 0;
    const gold = w.run.gold;
    run(w, c, STEP * 2);
    expect(w.run.gold - gold).toBeGreaterThanOrEqual(Math.round(ENCOUNTER.rival.gold * RANKS.E.xpMult));
    expect(w.doorsOpen).toBe(true);
  });
});

describe("the collapsing floor", () => {
  it("cracks a line of tiles well before it falls, and only the fall hurts", () => {
    const { w, c } = at("collapse");
    // Only the floor in play: the pack stands still out of the way.
    for (const e of w.enemies) {
      e.state = "recover";
      e.t = 1e6;
      e.x = 40;
      e.y = 40;
    }
    run(w, c, ENCOUNTER.collapse.grace + 0.05);
    const enc = w.encounter!;
    expect(enc.tiles.length).toBeGreaterThan(0);
    expect(w.zones.length).toBe(enc.tiles.length);
    for (const z of w.zones) expect(z.total).toBe(ENCOUNTER.collapse.warn);
    // Stand on a cracked tile: nothing until its warning has run out.
    const tile = enc.tiles[0];
    w.player.x = tile.x;
    w.player.y = tile.y;
    w.player.iframes = 0;
    const hp = w.player.hp;
    run(w, c, ENCOUNTER.collapse.warn - 0.2);
    expect(w.player.hp).toBe(hp);
    run(w, c, 0.3);
    expect(w.player.hp).toBeLessThan(hp);
  });

  it("holding the room settles the floor and pays", () => {
    const { w, c } = at("collapse");
    clearRoom(w, c);
    expect(w.encounter!.stage).toBe("done");
    expect(w.run.gold).toBeGreaterThanOrEqual(Math.round(ENCOUNTER.collapse.gold * RANKS.E.xpMult));
  });
});

describe("the peddler's cart", () => {
  it("sells its ware for banked gold, and refuses a hunter who cannot pay", () => {
    const { w, c } = at("cart", 5, { offer: 2 });
    clearRoom(w, c);
    const enc = w.encounter!;
    w.player.x = enc.x + 40;
    w.player.y = enc.y;
    w.profile.gold = 0;
    c.press("KeyE");
    run(w, c, STEP);
    expect(enc.stage).toBe("offer");
    w.profile.gold = 10000;
    c.press("KeyE");
    run(w, c, STEP);
    expect(enc.stage).toBe("done");
    expect(w.profile.gold).toBe(10000 - warePrice(w, 2));
    expect(w.run.keys).toBe(1);
  });

  it("moves on if nobody buys", () => {
    const { w, c } = at("cart");
    clearRoom(w, c);
    run(w, c, ENCOUNTER.cart.stay + 1);
    expect(w.encounter!.stage).toBe("done");
  });
});

describe("the chest", () => {
  it("a true chest pays", () => {
    const { w, c } = at("chest", 5, { mimic: false });
    clearRoom(w, c);
    const enc = w.encounter!;
    w.player.x = enc.x + 30;
    w.player.y = enc.y;
    c.press("KeyE");
    run(w, c, STEP);
    expect(enc.stage).toBe("done");
    expect(w.run.items.length).toBeGreaterThan(0);
  });

  it("a mimic stirs first, then wakes in its own time; it cannot hurt before then", () => {
    const { w, c } = at("chest", 5, { mimic: true });
    clearRoom(w, c);
    const enc = w.encounter!;
    w.player.x = enc.x + 30;
    w.player.y = enc.y;
    w.player.iframes = 0;
    const hp = w.player.hp;
    c.press("KeyE");
    run(w, c, STEP);
    expect(enc.stage).toBe("waking");
    expect(w.enemies.length).toBe(0);
    expect(w.fx.some((f) => f.kind === "ring")).toBe(true);
    run(w, c, ENCOUNTER.chest.wake + 0.3);
    const mimic = w.enemies.find((e) => e.role === "mimic")!;
    expect(mimic).toBeDefined();
    expect(w.player.hp).toBe(hp);
    mimic.hp = 0;
    const items = w.run.items.length;
    run(w, c, STEP * 2);
    // Its own prize, and perhaps the ordinary drop any kill may leave.
    expect(w.run.items.length).toBeGreaterThan(items);
    expect(enc.stage).toBe("done");
  });
});

describe("encounters stay inside the room", () => {
  it("objects stand inside the walls", () => {
    for (const kind of ["altar", "cart", "chest", "vault"] as EncounterKind[]) {
      const { w } = at(kind, 9);
      const enc = w.encounter!;
      expect(enc.x).toBeGreaterThan(0);
      expect(enc.x).toBeLessThan(ROOM.w);
      expect(enc.y).toBeGreaterThan(0);
      expect(enc.y).toBeLessThan(ROOM.h);
    }
  });
});

describe("an encounter across a reload", () => {
  it("comes back with the saved gate; a pact stays, a run in a cleared room is over", async () => {
    const { parseSave, toSave } = await import("./save");
    const { resumeGate } = await import("./world");
    const { w } = at("altar", 7);
    const enc = w.encounter!;
    enc.pact = PACT_IDS[0];
    enc.stage = "offer";
    const data = parseSave(JSON.parse(JSON.stringify(toSave(w))))!;
    expect(data.gate).toBeTruthy();
    const back = createWorld(seeded(9));
    resumeGate(back, data.gate!);
    expect(back.encounter?.kind).toBe("altar");
    expect(back.encounter?.pact).toBe(PACT_IDS[0]);
    expect(back.encounter?.stage).toBe("offer");

    // A vault mid-waves in a room not yet cleared waits to be met again.
    const v = at("vault", 11).w;
    v.encounter!.stage = "hold";
    const room = v.dungeon!.rooms.find((r) => r.id === v.encounter!.roomId)!;
    room.cleared = false;
    const vd = parseSave(JSON.parse(JSON.stringify(toSave(v))))!;
    expect(vd.gate?.encounter && (vd.gate.encounter as { stage: string }).stage).toBe("waiting");

    // Saved in the very step its room was cleared, before the altar offered itself:
    // the offer still comes after the reload instead of the altar vanishing.
    const a = at("altar", 13).w;
    a.encounter!.stage = "active";
    a.dungeon!.rooms.find((r) => r.id === a.encounter!.roomId)!.cleared = true;
    const ad = parseSave(JSON.parse(JSON.stringify(toSave(a))))!;
    const again = createWorld(seeded(9));
    resumeGate(again, { ...ad.gate!, roomId: a.encounter!.roomId });
    step(again, new FakeControls(), STEP);
    expect(again.encounter?.stage).toBe("offer");

    // Junk never gets in.
    expect(parseSave({ ...JSON.parse(JSON.stringify(toSave(w))), gate: { ...JSON.parse(JSON.stringify(toSave(w))).gate, encounter: { kind: "__proto__" } } })?.gate?.encounter).toBeNull();
  });
});
