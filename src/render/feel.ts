import * as THREE from "three";
import { KINDS } from "../game/config";
import type { Theme } from "../game/rooms";
import type { Enemy, FloatText, World } from "../game/state";

/**
 * Game feel: the small reactions that make a blow land. Everything here is
 * drawing only. It reads the world, notices what changed since the last frame
 * (a hit flash starting, a body falling, a level gained) and turns that into
 * camera kick, shake, squash, a moment of slow motion, and damage numbers that
 * pop and arc. It never changes game state, and its randomness is Math.random,
 * so the game's own dice are never touched.
 *
 * The hit-stop itself lives in the simulation (`w.hitstop`): it pauses every
 * step equally, so the bot's balance already accounts for it.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Something worth reacting to, found by comparing this frame with the last. */
export interface Impact {
  kind: "hit" | "crit" | "kill" | "boss" | "hurt" | "levelup" | "clear";
  x: number;
  y: number;
  /** Direction of the blow on the ground, unit length (zero when it has none). */
  dx: number;
  dy: number;
  /** 0 to 1: how hard it should feel. */
  power: number;
  /** The colour of the thing struck or fallen, for sparks. */
  color?: number;
}

/** Tuning of every reaction, in one place. Units are the game's (1 = a pixel of the room). */
export const FEEL = {
  /** How long an enemy stays squashed after a hit, seconds. */
  squashTime: 0.16,
  /** How far it squashes down (fraction of height) at full power. */
  squash: 0.2,
  /** How far it is pushed back by the blow, units. */
  recoil: 6,
  /** Camera kick toward the blow, units, at full power. */
  kick: 9,
  /** How fast the kick settles, per second. */
  kickReturn: 14,
  /** Most the shake moves the camera, units. */
  shake: 16,
  /** How fast trauma drains, per second. */
  traumaDrain: 1.7,
  /** Zoom punch on a crit or a boss falling, as a fraction of the view. */
  punch: 0.035,
  /** Slow motion as the last foe of a room falls: real seconds, and the speed of time. */
  roomSlow: { time: 0.22, scale: 0.4 },
  /** ...and as a gate's boss falls. */
  gateSlow: { time: 0.7, scale: 0.22 },
} as const;

/** True when the player asked for fewer flashes. The UI may add this setting; until then it is off. */
export function reduceFlash(w: World): boolean {
  return (w.settings as { reduceFlash?: boolean }).reduceFlash === true;
}

/**
 * Colour grading per kind of room, passed to the last pass of the picture.
 * `shadow` and `light` are added to the dark and bright parts (split tone),
 * `sat` is how much colour is kept, `vignette` how dark the corners go.
 */
export interface Grade {
  shadow: [number, number, number];
  light: [number, number, number];
  sat: number;
  vignette: number;
}

export const GRADES: Record<Theme | "town", Grade> = {
  // The old grade: blue in the dark, amber in the bright.
  hall: { shadow: [-0.012, 0, 0.03], light: [0.03, 0.012, -0.02], sat: 0.9, vignette: 0.28 },
  gate: { shadow: [-0.02, 0.0, 0.045], light: [0.02, 0.018, 0.0], sat: 0.88, vignette: 0.3 },
  // Crypts run teal: cold in the shadows, a little green in the light.
  crypt: { shadow: [-0.03, 0.014, 0.024], light: [-0.01, 0.022, 0.016], sat: 0.8, vignette: 0.36 },
  armoury: { shadow: [-0.02, 0.0, 0.03], light: [0.012, 0.012, 0.004], sat: 0.76, vignette: 0.3 },
  // Caverns are warm: torchlight on raw rock.
  cavern: { shadow: [0.03, 0.006, -0.03], light: [0.085, 0.035, -0.05], sat: 0.95, vignette: 0.38 },
  // Shrines are gold.
  shrine: { shadow: [-0.006, 0.0, 0.022], light: [0.065, 0.038, -0.035], sat: 0.95, vignette: 0.3 },
  throne: { shadow: [0.03, -0.012, 0.0], light: [0.04, 0.0, -0.012], sat: 0.95, vignette: 0.42 },
  // The city at dusk: violet shadows, a gentle gold in the light, colour a little softened so nothing shouts.
  town: { shadow: [0.008, -0.01, 0.03], light: [0.045, 0.025, -0.022], sat: 0.9, vignette: 0.26 },
};

/** A tint laid over each theme's floor and walls, so rooms differ at a glance. */
export const THEME_STONE: Record<Theme, number> = {
  hall: 0xffffff,
  gate: 0xdce6ff,
  crypt: 0xc4dcd8,
  armoury: 0xd2d8e4,
  cavern: 0xf0c49a,
  shrine: 0xfff0c8,
  throne: 0xf0d0d0,
};

/** Light in the air of each theme: shafts from above and the dust that drifts in them. */
export const THEME_AIR: Record<Theme, number> = {
  hall: 0xbfd0ff,
  gate: 0x9fc8ff,
  crypt: 0x8ff0e0,
  armoury: 0xd8e0f0,
  cavern: 0xffb070,
  shrine: 0xffd890,
  throne: 0xff8a7a,
};

interface Squash {
  t: number;
  dx: number;
  dy: number;
  power: number;
}

/** The camera's reactions and every figure's squash, worked out once a frame. */
export class Feel {
  /** 0 to 1. Shake grows with its square, so small knocks stay small. */
  trauma = 0;
  /** Where the camera has been knocked, in ground units. */
  kick = { x: 0, y: 0 };
  /** Extra zoom for a moment, as a fraction. */
  punch = 0;
  /** What happened this frame, for the effects to draw. */
  impacts: Impact[] = [];
  private slowT = 0;
  private slowMax = 0;
  private slowScale = 1;
  private flashes = new WeakMap<Enemy, number>();
  private squashes = new WeakMap<Enemy, Squash>();
  private seenCorpses = new WeakSet<object>();
  private seenFx = new WeakSet<object>();
  private lastHurt = 0;
  private lastClear = 0;
  private lastDoors = true;
  private lastRoom = -1;

  /** Look at the world as it stands now and react to what changed. `dt` is real time. */
  update(w: World, dt: number, crits: { x: number; y: number }[]): void {
    this.impacts = [];
    const p = w.player;
    const reduce = reduceFlash(w);
    for (const e of w.enemies) {
      const before = this.flashes.get(e) ?? 0;
      this.flashes.set(e, e.flash);
      if (e.flash <= before || e.flash < 0.05) continue;
      const len = Math.hypot(e.x - p.x, e.y - p.y) || 1;
      const dx = (e.x - p.x) / len;
      const dy = (e.y - p.y) / len;
      const crit = crits.some((c) => Math.hypot(c.x - e.x, c.y - e.y) < 60);
      const power = crit ? 1 : 0.5;
      this.squashes.set(e, { t: FEEL.squashTime, dx, dy, power: e.boss ? power * 0.5 : power });
      this.impacts.push({ kind: crit ? "crit" : "hit", x: e.x, y: e.y, dx, dy, power });
    }
    for (const c of w.corpses) {
      if (this.seenCorpses.has(c)) continue;
      this.seenCorpses.add(c);
      const boss = KINDS[c.kind].boss === true;
      const len = Math.hypot(c.x - p.x, c.y - p.y) || 1;
      this.impacts.push({ kind: boss ? "boss" : "kill", x: c.x, y: c.y, dx: (c.x - p.x) / len, dy: (c.y - p.y) / len, power: boss ? 1 : 0.6 });
    }
    if (p.hurtFlash > this.lastHurt + 0.1) this.impacts.push({ kind: "hurt", x: p.x, y: p.y, dx: -Math.cos(p.facing), dy: -Math.sin(p.facing), power: 0.8 });
    this.lastHurt = p.hurtFlash;
    for (const f of w.fx) {
      if (f.kind !== "column" || this.seenFx.has(f)) continue;
      this.seenFx.add(f);
      this.impacts.push({ kind: "levelup", x: f.x, y: f.y, dx: 0, dy: 0, power: 1 });
    }
    // The gate's last foe: a long moment of slow time. A room's last: a short one.
    if (w.clearT > 0 && this.lastClear <= 0 && w.mode === "gate") {
      this.impacts.push({ kind: "clear", x: p.x, y: p.y, dx: 0, dy: 0, power: 1 });
      this.slow(FEEL.gateSlow.time, FEEL.gateSlow.scale);
    } else if (w.doorsOpen && !this.lastDoors && w.roomId === this.lastRoom && w.mode === "gate" && !w.practice) {
      this.slow(FEEL.roomSlow.time, FEEL.roomSlow.scale);
    }
    this.lastClear = w.clearT;
    this.lastDoors = w.doorsOpen;
    this.lastRoom = w.roomId;

    for (const i of this.impacts) {
      const kick = i.kind === "crit" ? 1 : i.kind === "hit" ? 0.35 : i.kind === "boss" ? 1.2 : i.kind === "hurt" ? 0.9 : i.kind === "kill" ? 0.5 : 0;
      this.kick.x += i.dx * FEEL.kick * kick;
      this.kick.y += i.dy * FEEL.kick * kick;
      if (i.kind === "boss") this.trauma = Math.max(this.trauma, 0.85);
      if (i.kind === "kill") this.trauma = Math.max(this.trauma, 0.3);
      if (!reduce && (i.kind === "crit" || i.kind === "boss")) this.punch = Math.max(this.punch, i.kind === "boss" ? 1 : 0.6);
    }
    // The simulation's own shake (hurt, blasts, crits) feeds the same trauma.
    this.trauma = Math.max(this.trauma, clamp01(w.shake / 14));
    this.trauma = Math.max(0, this.trauma - FEEL.traumaDrain * dt);
    const back = Math.exp(-FEEL.kickReturn * dt);
    this.kick.x *= back;
    this.kick.y *= back;
    this.punch = Math.max(0, this.punch - dt * 6);
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - dt);
  }

  private slow(time: number, scale: number): void {
    this.slowT = time;
    this.slowMax = time;
    this.slowScale = scale;
  }

  /** How fast the simulation should run against real time just now: below 1 in a slow moment. */
  get timeScale(): number {
    if (this.slowT <= 0) return 1;
    // Held slow, then eased back to full speed over the last third.
    const k = clamp01(this.slowT / (this.slowMax / 3));
    return this.slowScale + (1 - this.slowScale) * (1 - k);
  }

  /** Where the camera stands off its steady place this frame, in ground units, and its extra zoom. */
  camera(w: World, clock: number): { x: number; y: number; z: number; zoom: number } {
    if (!w.settings.shake) return { x: 0, y: 0, z: 0, zoom: 1 };
    const amount = FEEL.shake * this.trauma * this.trauma * (reduceFlash(w) ? 0.5 : 1);
    // Smooth noise, not a fresh random number every frame: shake should rattle, not buzz.
    const n = (s: number) => Math.sin(clock * 47 + s) * 0.6 + Math.sin(clock * 83 + s * 2.3) * 0.4;
    return {
      x: this.kick.x + amount * n(1.7),
      y: amount * 0.6 * n(4.1),
      z: this.kick.y + amount * n(7.3),
      zoom: 1 + FEEL.punch * this.punch * this.punch,
    };
  }

  /** How an enemy is squashed by a blow just now: its scale across and up, and how far it is pushed. */
  squashOf(e: Enemy, dt: number): { across: number; up: number; ox: number; oy: number } {
    const s = this.squashes.get(e);
    if (!s || s.t <= 0) return { across: 1, up: 1, ox: 0, oy: 0 };
    s.t -= dt;
    const k = clamp01(s.t / FEEL.squashTime);
    // Squashed hard at once, then springing back with a little overshoot.
    const spring = Math.cos((1 - k) * Math.PI * 1.5) * k;
    return {
      across: 1 + FEEL.squash * 0.7 * spring * s.power,
      up: 1 - FEEL.squash * spring * s.power,
      ox: s.dx * FEEL.recoil * k * s.power,
      oy: s.dy * FEEL.recoil * k * s.power,
    };
  }
}

/** A fallen body burns out: its colours char to dark and its edges glow like embers. `k` runs 0 (fresh) to 1 (gone). */
export function char(root: THREE.Object3D, k: number, ember: number): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || !("emissive" in m) || m.userData.shared) return;
    const base = (m.userData.charFrom as THREE.Color | undefined) ?? (m.userData.charFrom = m.color.clone());
    m.color.copy(base).lerp(CHARRED, clamp01(k * 1.4));
    m.emissive.setHex(ember);
    // A dull glow through the char, never a lit silhouette: strongest a little after it falls.
    m.emissiveIntensity = 0.09 * clamp01((k - 0.08) / 0.3) * Math.sqrt(clamp01(1 - k));
  });
}
const CHARRED = new THREE.Color(0x140c0a);

// ---------------------------------------------------------------------------
// Damage numbers
// ---------------------------------------------------------------------------

/** One number or word on show. Positions are on the ground; height is above it. */
export interface Num {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Height above the ground, and how fast it is rising. */
  h: number;
  vh: number;
  age: number;
  life: number;
  /** The amount, when the text is one; merged hits add to it. */
  value: number | null;
  /** "+" before a heal, "-" before damage to the hunter. */
  sign: string;
  text: string;
  color: string;
  crit: boolean;
  big: boolean;
  /** Time since it last grew (a new hit merged in): it pops again. */
  pop: number;
}

/** How numbers move and merge. */
export const NUMBERS = {
  /** Two hits closer than this, of the same colour, within `window` seconds, read as one number. */
  mergeRange: 48,
  window: 0.45,
  /** Height they start at, units above the ground. */
  start: 46,
  /** Upward speed and the pull back down, units per second. */
  rise: 150,
  gravity: 260,
  /** Most on show at once; the oldest go first. */
  cap: 60,
  /** A word close to a young word already rising starts this much above it, so the two never print over each other. */
  wordGap: 26,
} as const;

/** The size a number is drawn at, before its pop. Bigger hits make bigger numbers; crits larger still. */
export function numberSize(n: Num): number {
  const weight = n.value !== null && n.value > 0 ? Math.min(12, Math.log10(n.value) * 3.2) : 0;
  return (n.crit ? 24 : n.big ? 19 : 13) + weight;
}

/** The pop: in fast and large, then settling. Each merged hit pops it again. */
export function popScale(n: Num): number {
  const t = n.pop;
  const peak = n.crit ? 1.7 : 1.35;
  if (t < 0.05) return 0.6 + (peak - 0.6) * (t / 0.05);
  return 1 + (peak - 1) * Math.exp(-(t - 0.05) * 18);
}

/** Damage and heal numbers: they pop, arc and fade, and hits that stack merge into one. */
export class Numbers {
  items: Num[] = [];
  private seen = new WeakSet<FloatText>();

  /** Take the texts the game has added since last time. Returns where crits landed. */
  take(texts: FloatText[], rnd: () => number = Math.random): { x: number; y: number }[] {
    const crits: { x: number; y: number }[] = [];
    for (const t of texts) {
      if (this.seen.has(t)) continue;
      this.seen.add(t);
      const m = /^([+-]?)(\d+)$/.exec(t.text);
      const value = m ? Number(m[2]) : null;
      const sign = m ? m[1] : "";
      const crit = value !== null && t.big && sign === "" && t.color.toLowerCase() === "#ffd84a";
      if (crit) crits.push({ x: t.x, y: t.y });
      if (value !== null && this.merge(t, value, sign, crit)) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      this.items.push({
        x: t.x,
        y: t.y,
        vx: value === null ? 0 : side * (18 + rnd() * 38),
        vy: value === null ? 0 : -(4 + rnd() * 10),
        h: value === null ? this.wordStart(t) : NUMBERS.start,
        vh: value === null ? 40 : NUMBERS.rise * (crit ? 1.15 : 1) * (0.85 + rnd() * 0.3),
        age: 0,
        life: value === null ? Math.max(1, t.life + 0.3) : crit ? 1.05 : 0.85,
        value,
        sign,
        text: t.text,
        color: t.color,
        crit,
        big: t.big,
        pop: 0,
      });
    }
    if (this.items.length > NUMBERS.cap) this.items.splice(0, this.items.length - NUMBERS.cap);
    return crits;
  }

  /** Where a new word starts: above any young word near it that has not risen clear yet. */
  private wordStart(t: FloatText): number {
    let h = NUMBERS.start;
    for (const n of this.items) {
      if (n.value !== null || Math.hypot(n.x - t.x, n.y - t.y) > NUMBERS.mergeRange) continue;
      if (n.h + NUMBERS.wordGap > h) h = n.h + NUMBERS.wordGap;
    }
    return h;
  }

  /** Add a hit to a young number of the same kind close by. */
  private merge(t: FloatText, value: number, sign: string, crit: boolean): boolean {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const n = this.items[i];
      if (n.value === null || n.sign !== sign || n.color !== t.color || n.age > NUMBERS.window) continue;
      if (Math.hypot(n.x - t.x, n.y - t.y) > NUMBERS.mergeRange) continue;
      n.value += value;
      n.text = `${sign}${n.value}`;
      n.crit = n.crit || crit;
      n.pop = 0;
      // A stacked number holds on screen a little longer.
      n.life = Math.min(n.life + 0.15, n.age + 0.9);
      return true;
    }
    return false;
  }

  step(dt: number): void {
    let kept = 0;
    for (const n of this.items) {
      n.age += dt;
      n.pop += dt;
      if (n.age >= n.life) continue;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      n.h += n.vh * dt;
      // Words drift up; numbers arc over and fall a little.
      if (n.value !== null) n.vh -= NUMBERS.gravity * dt;
      n.h = Math.max(NUMBERS.start - 18, n.h);
      this.items[kept++] = n;
    }
    this.items.length = kept;
  }

  /** Draw every number on the overlay, through the camera's projection. */
  draw(ctx: CanvasRenderingContext2D, project: (x: number, y: number, h: number) => { x: number; y: number }, font: string): void {
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    for (const n of this.items) {
      const s = project(n.x, n.y, n.h);
      ctx.globalAlpha = clamp01((n.life - n.age) / 0.25) * clamp01(n.age / 0.03 + 0.4);
      const size = Math.round(numberSize(n) * popScale(n));
      ctx.font = `bold ${size}px ${font}`;
      ctx.lineWidth = n.crit ? 4 : 3;
      ctx.strokeStyle = n.crit ? "rgba(40,20,0,0.85)" : "rgba(4,6,11,0.8)";
      ctx.strokeText(n.text, s.x, s.y);
      ctx.fillStyle = n.color;
      ctx.fillText(n.text, s.x, s.y);
    }
    ctx.globalAlpha = 1;
  }
}

/** The numbers on show, shared by the 3D view (which steps them) and the overlay (which draws them). */
export const numbers = new Numbers();
