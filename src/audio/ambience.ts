import { BUILDINGS, TOWN_PROPS } from "../game/hub";
import type { World } from "../game/state";

/**
 * The sound of Veyra's plaza under the music: a distant crowd, the fountain,
 * now and then a bird or a far bell, and the smith's hammer when the hunter
 * is near the smithy. Plus the hunter's footsteps on the cobbles.
 *
 * Like the music, the decisions (how loud each part is, when a step falls)
 * are pure functions of the world, tested in Node; `Ambience` only plays
 * them. Nothing here changes the game: the shell reads the world and calls in.
 */

/** How loud each part of the bed should be, 0 to 1. All zero outside the town. */
export interface AmbienceTargets {
  crowd: number;
  fountain: number;
  /** The smith's hammer: by the hunter's distance to the smithy door. */
  forge: number;
  /** Birds and the far bell. */
  birds: number;
}

export const SILENT: AmbienceTargets = { crowd: 0, fountain: 0, forge: 0, birds: 0 };

/** Under the open board the town steps back, so menus stay readable by ear too. */
export const BOARD_DIM = 0.45;
/** The hammer is full within `near` of the smithy door and gone past `far`. */
export const FORGE_RANGE = { near: 140, far: 950 };
/** The fountain is loudest within `near` of it, and never quieter than `floor` anywhere in the plaza. */
export const FOUNTAIN_RANGE = { near: 160, far: 1100, floor: 0.3 };
/** Where the water is heard from when the plaza has no fountain of its own: its centre. */
const PLAZA_CENTRE = { x: 1200, y: 700 };

/** 1 within `near`, 0 past `far`, easing between (squared, so it falls off like a sound does). */
export function proximity(d: number, near: number, far: number): number {
  if (!Number.isFinite(d)) return 0;
  const t = Math.max(0, Math.min(1, (far - d) / (far - near)));
  return t * t;
}

function smithyDoor(): { x: number; y: number } {
  return BUILDINGS.find((b) => b.id === "smithy")?.door ?? { x: 440, y: 480 };
}

/** The nearest fountain to (x, y), or the plaza's centre if none is placed. */
function nearestFountain(x: number, y: number): { x: number; y: number } {
  let best = PLAZA_CENTRE;
  let bestD = Infinity;
  for (const p of TOWN_PROPS) {
    if (p.kind !== "fountain") continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** What the bed should sound like for this world. Silent anywhere but the plaza. */
export function ambienceTargets(w: World): AmbienceTargets {
  if (w.mode !== "select" || !w.town) return SILENT;
  const { x, y } = w.player;
  const door = smithyDoor();
  const fountain = nearestFountain(x, y);
  const dim = w.town.boardOpen ? BOARD_DIM : 1;
  const water = FOUNTAIN_RANGE.floor + (1 - FOUNTAIN_RANGE.floor) * proximity(Math.hypot(fountain.x - x, fountain.y - y), FOUNTAIN_RANGE.near, FOUNTAIN_RANGE.far);
  return {
    crowd: dim,
    fountain: water * dim,
    forge: proximity(Math.hypot(door.x - x, door.y - y), FORGE_RANGE.near, FORGE_RANGE.far) * dim,
    birds: dim,
  };
}

/** Plaza units walked per footstep: at walking pace about two and a half steps a second. */
export const STRIDE = 92;
/** A jump larger than this in one frame is a teleport (arriving, leaving a portal), not walking. */
const TELEPORT = 160;

/**
 * Counts the distance the hunter walks in town and says when a foot lands.
 * Fed the world once a frame by the shell; reads only the player's position.
 */
export class Footsteps {
  private last: { x: number; y: number } | null = null;
  /** Distance since the last step; starts most of a stride in, so the first step comes promptly. */
  private acc = STRIDE * 0.6;

  /** True on the frame a foot lands. */
  update(w: World): boolean {
    if (w.mode !== "select" || !w.town || w.town.boardOpen) {
      this.last = null;
      this.acc = STRIDE * 0.6;
      return false;
    }
    const { x, y } = w.player;
    const prev = this.last;
    this.last = { x, y };
    if (!prev) return false;
    const d = Math.hypot(x - prev.x, y - prev.y);
    if (d > TELEPORT) return false;
    if (d < 0.01) {
      // Standing still: the next walk starts with a prompt step.
      this.acc = STRIDE * 0.6;
      return false;
    }
    this.acc += d;
    if (this.acc < STRIDE) return false;
    this.acc %= STRIDE;
    return true;
  }
}

/** The parts of the mixer the bed plays into: its context and its input. */
export interface AmbienceOut {
  ctx: BaseAudioContext;
  amb: AudioNode;
}

/** Seconds a part takes to swell or fade when the hunter moves or leaves. */
const FADE = 0.6;
/** Once everything has been silent this long, the bed's nodes are let go. */
const IDLE_FREE = 3;

/** A noise buffer: white, or brown (each sample a small step from the last), looped. */
function makeNoise(ctx: BaseAudioContext, seconds: number, brown: boolean): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = brown ? (last + 0.02 * white) / 1.02 : white;
    data[i] = last;
    peak = Math.max(peak, Math.abs(last));
  }
  // Brown noise is quiet by nature: bring it up to full scale.
  if (peak > 0) for (let i = 0; i < len; i++) data[i] /= peak;
  // Fade the loop's ends into each other so it does not click once a lap.
  const edge = Math.min(len >> 1, Math.floor(ctx.sampleRate * 0.05));
  for (let i = 0; i < edge; i++) {
    const k = i / edge;
    data[i] *= k;
    data[len - 1 - i] *= k;
  }
  return buf;
}

/** The live nodes of the bed, made on entering town and freed after leaving it. */
interface Bed {
  out: GainNode;
  crowd: GainNode;
  fountain: GainNode;
  forge: GainNode;
  birds: GainNode;
  /** Slow random swells on the two crowd bands, and the water's flicker. */
  swellLow: GainNode;
  swellHigh: GainNode;
  ripple: GainNode;
  sources: AudioBufferSourceNode[];
}

/** Plays the bed. Call `update` once a frame with the mixer (or null) and the targets. */
export class Ambience {
  private bed: Bed | null = null;
  private white: AudioBuffer | null = null;
  private brown: AudioBuffer | null = null;
  private silentSince = 0;
  private next = { swell: 0, ripple: 0, drop: 0, bird: 0, bell: 0, forge: 0 };
  private targets: AmbienceTargets = SILENT;
  /** Events played since load, for checks: birds, bells, hammer strikes, drops. */
  stats = { birds: 0, bells: 0, strikes: 0, drops: 0, live: false };

  update(mix: AmbienceOut | null, targets: AmbienceTargets): void {
    if (!mix) return;
    const ctx = mix.ctx;
    if (ctx.state !== "running" && !(typeof OfflineAudioContext !== "undefined" && ctx instanceof OfflineAudioContext)) return;
    const now = ctx.currentTime;
    this.targets = targets;
    const loud = targets.crowd + targets.fountain + targets.forge + targets.birds > 0;
    if (loud && !this.bed) this.bed = this.build(mix, now);
    const bed = this.bed;
    if (!bed) return;

    bed.crowd.gain.setTargetAtTime(targets.crowd * 0.08, now, FADE);
    bed.fountain.gain.setTargetAtTime(targets.fountain * 0.035, now, FADE);
    bed.forge.gain.setTargetAtTime(targets.forge, now, 0.3);
    bed.birds.gain.setTargetAtTime(targets.birds, now, FADE);

    if (!loud) {
      if (!this.silentSince) this.silentSince = now;
      if (now - this.silentSince > IDLE_FREE) this.free();
      return;
    }
    this.silentSince = 0;
    this.events(ctx, bed, now);
  }

  private build(mix: AmbienceOut, now: number): Bed {
    const ctx = mix.ctx;
    this.white ??= makeNoise(ctx, 3, false);
    this.brown ??= makeNoise(ctx, 4, true);
    const gain = (v: number, to: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode): BiquadFilterNode => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.connect(to);
      return b;
    };
    const loop = (buf: AudioBuffer, to: AudioNode): AudioBufferSourceNode => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(to);
      src.start(now, Math.random() * buf.duration * 0.9);
      return src;
    };

    const out = gain(1, mix.amb);
    const crowd = gain(0, out);
    const fountain = gain(0, out);
    const forge = gain(0, out);
    const birds = gain(0, out);

    // The crowd: two bands of noise where voices sit, each swelling on its own,
    // so it reads as many people talking far off rather than as hiss.
    const swellLow = gain(0.7, crowd);
    const swellHigh = gain(0.35, crowd);
    const low = loop(this.brown, filter("bandpass", 420, 0.8, filter("lowpass", 1400, 0.5, swellLow)));
    const high = loop(this.white, filter("bandpass", 1050, 1.6, filter("lowpass", 2200, 0.5, swellHigh)));

    // The fountain: bright noise whose level flickers quickly, like falling water.
    const ripple = gain(0.8, fountain);
    const water = loop(this.white, filter("bandpass", 3200, 0.45, filter("highpass", 900, 0.5, ripple)));

    this.next = { swell: now, ripple: now, drop: now + 0.3, bird: now + 2 + Math.random() * 5, bell: now + 12 + Math.random() * 20, forge: now + 0.8 };
    this.stats.live = true;
    return { out, crowd, fountain, forge, birds, swellLow, swellHigh, ripple, sources: [low, high, water] };
  }

  /** Stops the loops and lets the nodes go: nothing of the bed lingers in a gate. */
  private free(): void {
    const bed = this.bed;
    if (!bed) return;
    for (const s of bed.sources) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    bed.out.disconnect();
    this.bed = null;
    this.silentSince = 0;
    this.stats.live = false;
  }

  /** Starts the sparse sounds whose time has come, and moves the slow swells along. */
  private events(ctx: BaseAudioContext, bed: Bed, now: number): void {
    const n = this.next;
    // After a hidden tab, start fresh from now rather than play a backlog.
    const late = (t: number, gap: number) => (t < now - 1 ? now + gap * Math.random() : t);
    n.bird = late(n.bird, 6);
    n.bell = late(n.bell, 20);
    n.forge = late(n.forge, 2);

    if (now >= n.swell) {
      bed.swellLow.gain.setTargetAtTime(0.45 + Math.random() * 0.55, now, 0.7);
      bed.swellHigh.gain.setTargetAtTime(0.15 + Math.random() * 0.45, now, 0.4);
      n.swell = now + 0.6 + Math.random() * 1.4;
    }
    if (now >= n.ripple) {
      bed.ripple.gain.setTargetAtTime(0.6 + Math.random() * 0.4, now, 0.03);
      n.ripple = now + 0.05 + Math.random() * 0.08;
    }
    const t = now + 0.03;
    if (now >= n.drop) {
      if (this.targets.fountain > 0.02) this.drop(ctx, bed.fountain, t);
      n.drop = now + 0.12 + Math.random() * 0.45;
    }
    if (now >= n.bird) {
      if (this.targets.birds > 0.02) this.bird(ctx, bed.birds, t);
      n.bird = now + 6 + Math.random() * 10;
    }
    if (now >= n.bell) {
      if (this.targets.birds > 0.02) this.bell(ctx, bed.birds, t);
      n.bell = now + 35 + Math.random() * 30;
    }
    if (now >= n.forge) {
      // Two or three blows, then the smith turns the work.
      const blows = 2 + Math.floor(Math.random() * 2);
      if (this.targets.forge > 0.01) for (let i = 0; i < blows; i++) this.strike(ctx, bed.forge, t + i * 0.42, i === blows - 1);
      n.forge = now + blows * 0.42 + 1.4 + Math.random() * 1.6;
    }
  }

  /** One enveloped sine, with an optional glide. */
  private chirp(ctx: BaseAudioContext, to: AudioNode, from: number, end: number, t: number, dur: number, gain: number, attack = 0.004): void {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.frequency.setValueAtTime(from, t);
    if (end !== from) osc.frequency.exponentialRampToValueAtTime(end, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(to);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** A single drop into the basin: a tiny rising plink. */
  private drop(ctx: BaseAudioContext, to: AudioNode, t: number): void {
    const f = 700 + Math.random() * 900;
    this.chirp(ctx, to, f, f * 1.9, t, 0.05, 0.12, 0.002);
    this.stats.drops += 1;
  }

  /** A small bird: two to five quick upward chirps from somewhere above the roofs. */
  private bird(ctx: BaseAudioContext, to: AudioNode, t: number): void {
    const base = 2600 + Math.random() * 1400;
    const count = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < count; i++) {
      const f = base * (1 + (Math.random() - 0.5) * 0.12);
      this.chirp(ctx, to, f, f * 1.35, t + i * (0.09 + Math.random() * 0.05), 0.06, 0.018, 0.003);
    }
    this.stats.birds += 1;
  }

  /** A far bell, twice: soft inharmonic partials, the high ones gone first, muffled by distance. */
  private bell(ctx: BaseAudioContext, to: AudioNode, t: number): void {
    const far = ctx.createBiquadFilter();
    far.type = "lowpass";
    far.frequency.value = 1800;
    far.connect(to);
    const base = 290 + Math.random() * 40;
    for (const at of [0, 1.6]) {
      for (const [ratio, level] of [
        [1, 1],
        [2, 0.5],
        [2.76, 0.35],
        [5.4, 0.15],
      ]) {
        this.chirp(ctx, far, base * ratio, base * ratio * 0.998, t + at, 3.2 / Math.sqrt(ratio), 0.022 * level, 0.004);
      }
    }
    // The filter goes once the second toll has rung out.
    setTimeout(() => far.disconnect(), 6000);
    this.stats.bells += 1;
  }

  /** A hammer on the anvil: a bright click, a short ring, a dull knock under it. Louder on the last blow. */
  private strike(ctx: BaseAudioContext, to: AudioNode, t: number, last: boolean): void {
    const g = last ? 0.075 : 0.055;
    const base = 1150 + Math.random() * 60;
    for (const [ratio, level, dur] of [
      [1, 1, 0.5],
      [2.76, 0.55, 0.3],
      [5.4, 0.3, 0.18],
    ]) {
      this.chirp(ctx, to, base * ratio, base * ratio * 0.997, t, dur, g * level, 0.001);
    }
    this.chirp(ctx, to, 180, 90, t, 0.08, g * 1.2, 0.002);
    this.stats.strikes += 1;
  }
}
