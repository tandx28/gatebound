/**
 * The simulation as another engine sees it: plain data in, plain data out.
 *
 * The web version drives `step` directly with a keyboard and mouse. The
 * Unreal version (see docs/UNREAL.md) runs this same code inside Unreal
 * through a JavaScript plugin and talks to it only through this file, so both
 * versions play by exactly the same rules: one simulation, two ways of
 * drawing it. Nothing here touches the DOM, timers or randomness of its own.
 */
import type { Controls } from "../engine/input";
import { seeded } from "../engine/rng";
import { STEP } from "./config";
import { applySave, parseSave, toSave } from "./save";
import type { World } from "./state";
import { hubButtons, pauseButtons } from "./ui";
import { enterTown, townBadges } from "./town";
import { createWorld, step } from "./world";

/** What the player is doing this frame, as the engine read it. */
export interface BridgeInput {
  /** Movement, each component -1 to 1 (W/S is y, A/D is x). */
  move: { x: number; y: number };
  /** Where the cursor points on the floor, in simulation units. */
  aim: { x: number; y: number };
  /** The cursor on the 1280 × 720 board, for menus. */
  pointer: { x: number; y: number };
  /** The attack button is held down. */
  attackHeld: boolean;
  /** Keys pressed since the last frame, by their web key codes (KeyQ, Space, Mouse0...). */
  pressed: string[];
  /** Keys held down now, for the few things that watch a held key. */
  held: string[];
}

/** Everything an engine needs to draw one frame. Copies, never live references. */
export interface Snapshot {
  mode: string;
  menu: string;
  tab: string;
  gate: { kind: string; rank: string; room: number; sealed: boolean } | null;
  player: { x: number; y: number; facing: number; hp: number; maxHp: number; mana: number; maxMana: number; level: number; weapon: string | null; dashing: boolean; attacking: number };
  enemies: { id: number; kind: string; x: number; y: number; facing: number; state: string; hp: number; maxHp: number; boss: boolean; radius: number; flash: number }[];
  allies: { id: number; kind: string; x: number; y: number; facing: number }[];
  shots: { x: number; y: number; radius: number; friendly: boolean; look: string }[];
  zones: { x: number; y: number; radius: number; t: number; total: number }[];
  fx: { kind: string; x: number; y: number; radius: number; t: number; total: number; color: string }[];
  pillars: { x: number; y: number; radius: number; style: number }[];
  traps: { kind: string; x: number; y: number; radius: number }[];
  notices: { title: string; body: string }[];
  texts: { x: number; y: number; text: string; color: string }[];
  /** Sound ids played this frame (keys of the web version's sound recipes). */
  sounds: string[];
  shake: number;
  cutscene: { id: string; beat: number } | null;
  /**
   * The plaza of Veyra between gates (layout in hub.ts), or null anywhere
   * else. `near` is the door or portal in reach, `talk` the person; `badges`
   * the buildings with something new.
   */
  town: {
    boardOpen: boolean;
    near: string | null;
    talk: string | null;
    age: number;
    badges: string[];
    people: { id: number; who: string; x: number; y: number; facing: number; look: number; moving: boolean }[];
  } | null;
  /**
   * The buttons on screen (the board, or the pause menu), laid out on the
   * 1280 × 720 board exactly as the web version draws them. An engine draws
   * them and sends clicks back as a pointer position plus "Mouse0".
   */
  buttons: { id: string; label: string; text: string; sub: string; enabled: boolean; on: boolean; x: number; y: number; w: number; h: number }[];
}

/** A Controls fed from one frame's BridgeInput. */
class FrameControls implements Controls {
  mouseX = 0;
  mouseY = 0;
  aimX = 0;
  aimY = 0;
  attackHeld = false;
  private move = { x: 0, y: 0 };
  private queued = new Set<string>();
  private down = new Set<string>();

  load(input: BridgeInput): void {
    this.move = { x: clampAxis(input.move.x), y: clampAxis(input.move.y) };
    this.aimX = num(input.aim.x);
    this.aimY = num(input.aim.y);
    this.mouseX = num(input.pointer.x);
    this.mouseY = num(input.pointer.y);
    this.attackHeld = input.attackHeld === true;
    const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
    for (const code of list(input.pressed)) if (typeof code === "string") this.queued.add(code);
    this.down = new Set(list(input.held).filter((c): c is string => typeof c === "string"));
  }

  axis(): { x: number; y: number } {
    return this.move;
  }

  consume(...codes: string[]): boolean {
    let hit = false;
    for (const c of codes) if (this.queued.delete(c)) hit = true;
    return hit;
  }

  held(code: string): boolean {
    return this.down.has(code);
  }

  /** Presses nothing used this frame are dropped, as the web version does. */
  endFrame(): void {
    this.queued.clear();
  }
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const clampAxis = (v: unknown): number => Math.max(-1, Math.min(1, num(v)));

/** One running game, driven a frame at a time. */
export interface Session {
  /** Advance by `seconds` of real time (run in fixed steps), then describe the result. */
  frame(input: BridgeInput, seconds: number, day: number): Snapshot;
  /** The save, as the JSON text the web version keeps: the two versions share saves. */
  save(): string;
  /** The live world, for tests and debugging only. */
  readonly world: World;
}

/**
 * Start a game. `seed` fixes every roll (the same seed and the same inputs
 * always give the same game); `saveText` continues a saved game, from either
 * version.
 */
export function createSession(seed: number, saveText?: string): Session {
  const world = createWorld(seeded(seed));
  world.specialScenes = true;
  if (saveText) {
    try {
      const data = parseSave(JSON.parse(saveText));
      if (data) applySave(world, data);
    } catch {
      // A save that cannot be read leaves a new game, as on the web.
    }
  }
  // No title screen here: between gates the hunter starts in the plaza.
  if (world.mode === "select") enterTown(world);
  const controls = new FrameControls();
  let carry = 0;
  return {
    world,
    frame(input, seconds, day) {
      world.today = Math.floor(num(day));
      controls.load(input);
      // Fixed steps, as the web version's loop runs them; at most a quarter second per frame.
      carry = Math.min(carry + Math.max(0, num(seconds)), 0.25);
      let stepped = false;
      while (carry >= STEP) {
        step(world, controls, STEP);
        carry -= STEP;
        stepped = true;
      }
      // Presses wait for a step to see them, as on the web: an engine running
      // faster than 120 frames a second must not lose its dashes and clicks.
      if (stepped) controls.endFrame();
      const shot = snapshot(world);
      world.sounds = [];
      return shot;
    },
    save() {
      return JSON.stringify(toSave(world));
    },
  };
}

/** Ids for things that move, stable for as long as each lives, so an engine can keep one actor per thing. */
const ids = new WeakMap<object, number>();
let nextId = 1;
const idOf = (o: object): number => {
  let id = ids.get(o);
  if (id === undefined) {
    id = nextId++;
    ids.set(o, id);
  }
  return id;
};

export function snapshot(w: World): Snapshot {
  const p = w.player;
  return {
    mode: w.mode,
    menu: w.menu,
    tab: w.tab,
    gate: w.mode === "gate" ? { kind: w.gateKind, rank: w.rank, room: w.roomId, sealed: w.sealed } : null,
    player: {
      x: p.x,
      y: p.y,
      facing: p.facing,
      hp: p.hp,
      maxHp: p.d.maxHp,
      mana: p.mana,
      maxMana: p.d.maxMana,
      level: p.prog.level,
      weapon: p.weapon,
      dashing: p.dashT > 0,
      attacking: p.attackT,
    },
    enemies: w.enemies.map((e) => ({ id: idOf(e), kind: e.kind, x: e.x, y: e.y, facing: e.facing, state: e.state, hp: e.hp, maxHp: e.maxHp, boss: e.boss, radius: e.radius, flash: e.flash })),
    allies: w.allies.map((a) => ({ id: idOf(a), kind: a.kind, x: a.x, y: a.y, facing: a.facing })),
    shots: [
      ...w.projectiles.map((s) => ({ x: s.x, y: s.y, radius: s.radius, friendly: false, look: s.look ?? "bolt" })),
      ...w.allyShots.map((s) => ({ x: s.x, y: s.y, radius: s.radius, friendly: true, look: s.look ?? "arrow" })),
    ],
    zones: w.zones.map((z) => ({ x: z.x, y: z.y, radius: z.radius, t: z.t, total: z.total })),
    fx: w.fx.map((f) => ({ kind: f.kind, x: f.x, y: f.y, radius: f.radius, t: f.t, total: f.total, color: f.color })),
    pillars: w.pillars.map((pl) => ({ x: pl.x, y: pl.y, radius: pl.radius, style: pl.style ?? 0 })),
    traps: w.traps.map((t) => ({ kind: t.kind, x: t.x, y: t.y, radius: t.radius })),
    notices: w.notices.map((n) => ({ title: n.title, body: n.body })),
    texts: w.texts.map((t) => ({ x: t.x, y: t.y, text: t.text, color: t.color })),
    sounds: [...w.sounds],
    shake: w.shake,
    cutscene: w.cutscene ? { id: w.cutscene.id, beat: w.cutscene.beat } : null,
    town: w.town
      ? {
          boardOpen: w.town.boardOpen,
          near: w.town.near,
          talk: w.town.talk,
          age: w.town.age,
          badges: townBadges(w),
          people: w.town.people.map((f) => ({ id: idOf(f), who: f.who, x: f.x, y: f.y, facing: f.facing, look: f.look, moving: f.moving })),
        }
      : null,
    buttons: (w.mode === "select" && !w.dialogue && (!w.town || w.town.boardOpen) ? hubButtons(w) : w.menu === "pause" ? pauseButtons(w) : []).map((b) => ({
      id: b.id,
      label: b.label,
      text: b.text ?? "",
      sub: b.sub ?? "",
      enabled: b.enabled,
      on: b.on === true,
      x: b.rect.x,
      y: b.rect.y,
      w: b.rect.w,
      h: b.rect.h,
    })),
  };
}
