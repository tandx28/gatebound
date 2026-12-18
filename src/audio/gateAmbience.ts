import { roomTheme, type Theme } from "../game/rooms";
import type { World } from "../game/state";
import type { AmbienceOut } from "./ambience";

/**
 * The sound of a gate's rooms under the music: a quiet bed for each room
 * theme (a cave's low rumble, a hall's wind, a shrine's hum) and sparse
 * events at random times (water dripping, far chains, a door, a chime).
 * Silent in town, which has its own bed in ambience.ts.
 *
 * What plays and when is decided by pure functions (tested in Node); the
 * class only plays them. Randomness here is the audio's own (Math.random
 * by default), never the simulation's dice.
 */

/** One-off sounds a theme can make. */
export type GateEvent = "drip" | "chains" | "groan" | "wind" | "door" | "chime" | "clink" | "rubble" | "shimmer";

export interface GateBed {
  /** Low rumble or room tone: brown noise under a lowpass, Hz. */
  rumble: number;
  /** Wind: band-passed noise whose band wanders, 0 to 1 level. */
  wind: number;
  /** A held low hum (two sines a hair apart), 0 to 1 level. */
  hum: number;
  /** The one-off events and how often, in seconds between [min, max]. */
  events: { id: GateEvent; every: [number, number] }[];
}

/** Each theme's bed. Levels are shares of BED_LEVEL; nothing here is loud. */
export const BEDS: Record<Theme, GateBed> = {
  cavern: { rumble: 0.9, wind: 0.15, hum: 0, events: [{ id: "drip", every: [0.7, 3.2] }, { id: "rubble", every: [14, 30] }] },
  crypt: { rumble: 0.6, wind: 0.35, hum: 0.2, events: [{ id: "chains", every: [7, 16] }, { id: "groan", every: [18, 40] }, { id: "drip", every: [6, 14] }] },
  hall: { rumble: 0.35, wind: 0.85, hum: 0, events: [{ id: "wind", every: [6, 13] }, { id: "door", every: [16, 34] }] },
  shrine: { rumble: 0.2, wind: 0.2, hum: 0.9, events: [{ id: "chime", every: [8, 18] }, { id: "shimmer", every: [12, 26] }] },
  armoury: { rumble: 0.5, wind: 0.3, hum: 0.1, events: [{ id: "clink", every: [4, 11] }, { id: "door", every: [20, 40] }] },
  throne: { rumble: 0.8, wind: 0.4, hum: 0.5, events: [{ id: "groan", every: [14, 28] }, { id: "chains", every: [12, 24] }] },
  gate: { rumble: 0.4, wind: 0.5, hum: 0.4, events: [{ id: "shimmer", every: [6, 14] }, { id: "wind", every: [10, 20] }] },
};

/** The bed's overall level into the ambience input: a backdrop, well under the music. */
export const BED_LEVEL = 0.06;
/** Events sit a little over the bed so they read, still quiet. */
export const EVENT_LEVEL = 0.05;
/** While a boss is in the room the bed steps back further. */
export const BOSS_DIM = 0.5;

export interface GateAmbienceTargets {
  theme: Theme | null;
  /** 0 to 1. */
  level: number;
}

/** What the gate bed should be for this world: the room's theme, or silence outside a gate. */
export function gateAmbienceTargets(w: World): GateAmbienceTargets {
  if (w.mode !== "gate" || w.town || !w.dungeon || w.gateKind === "practice") return { theme: null, level: 0 };
  const node = w.dungeon.rooms.find((r) => r.id === w.roomId) ?? null;
  const theme = roomTheme(w.rank, w.gateKind === "normal" || w.gateKind === "key" ? node : null);
  const boss = w.enemies.some((e) => e.boss);
  return { theme, level: boss ? BOSS_DIM : 1 };
}

/** Seconds until a theme's next event of a kind: uniform in its range. */
export function nextEventIn(id: GateEvent, theme: Theme, rand: () => number): number {
  const ev = BEDS[theme].events.find((e) => e.id === id);
  if (!ev) return Infinity;
  const [lo, hi] = ev.every;
  return lo + rand() * (hi - lo);
}

/** The live bed nodes. */
interface Live {
  theme: Theme;
  out: GainNode;
  wind: GainNode;
  windBand: BiquadFilterNode;
  sources: (AudioScheduledSourceNode & { stop(when?: number): void })[];
  next: Partial<Record<GateEvent, number>>;
}

/** Seconds a bed takes to fade in or out (a room change cross-fades between themes). */
const FADE = 0.8;

/** Plays the gate bed. Call `update` once a frame with the mixer (or null) and the targets. */
export class GateAmbience {
  private live: Live | null = null;
  private old: { live: Live; until: number }[] = [];
  private white: AudioBuffer | null = null;
  private brown: AudioBuffer | null = null;
  private windNext = 0;
  /** Events played since load, by id, for checks. */
  stats: Record<string, number> = {};
  constructor(private readonly rand: () => number = Math.random) {}

  update(mix: AmbienceOut | null, target: GateAmbienceTargets): void {
    if (!mix) return;
    const ctx = mix.ctx;
    if (ctx.state !== "running" && !(typeof OfflineAudioContext !== "undefined" && ctx instanceof OfflineAudioContext)) return;
    const now = ctx.currentTime;

    // A new theme (or silence) fades the old bed out and lets its nodes go once silent.
    if (this.live && (this.live.theme !== target.theme || target.level <= 0)) {
      this.live.out.gain.setTargetAtTime(0, now, FADE / 3);
      this.old.push({ live: this.live, until: now + FADE * 2 });
      this.live = null;
    }
    this.old = this.old.filter((o) => {
      if (now < o.until) return true;
      this.free(o.live);
      return false;
    });
    if (!target.theme || target.level <= 0) return;
    if (!this.live) this.live = this.build(mix, target.theme, now);
    const live = this.live;
    live.out.gain.setTargetAtTime(target.level, now, FADE / 3);
    this.events(ctx, live, now);
  }

  /** Bed nodes alive, for checks: the current one and any still fading. */
  liveCount(): number {
    return (this.live ? 1 : 0) + this.old.length;
  }

  private noise(ctx: BaseAudioContext, brown: boolean): AudioBuffer {
    const cached = brown ? this.brown : this.white;
    if (cached) return cached;
    const len = Math.floor(ctx.sampleRate * 4);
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
    if (peak > 0) for (let i = 0; i < len; i++) data[i] /= peak;
    // Fade the loop's ends into each other so it does not click once a lap.
    const edge = Math.min(len >> 1, Math.floor(ctx.sampleRate * 0.05));
    for (let i = 0; i < edge; i++) {
      const k = i / edge;
      data[i] *= k;
      data[len - 1 - i] *= k;
    }
    if (brown) this.brown = buf;
    else this.white = buf;
    return buf;
  }

  private build(mix: AmbienceOut, theme: Theme, now: number): Live {
    const ctx = mix.ctx;
    const bed = BEDS[theme];
    const out = ctx.createGain();
    out.gain.value = 0.0001;
    out.connect(mix.amb);
    const sources: Live["sources"] = [];
    const loop = (buf: AudioBuffer, to: AudioNode) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(to);
      src.start(now, this.rand() * buf.duration * 0.9);
      sources.push(src);
    };
    const gain = (v: number, to: AudioNode) => {
      const g = ctx.createGain();
      g.gain.value = v;
      g.connect(to);
      return g;
    };
    const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.connect(to);
      return b;
    };

    // The rumble: brown noise, deep.
    if (bed.rumble > 0) loop(this.noise(ctx, true), filter("lowpass", 180, 0.6, gain(BED_LEVEL * bed.rumble * 1.6, out)));
    // The wind: white noise through a band that wanders (moved in events()).
    const wind = gain(BED_LEVEL * bed.wind * 0.5, out);
    const windBand = filter("bandpass", 600, 1.4, wind);
    if (bed.wind > 0) loop(this.noise(ctx, false), windBand);
    // The hum: two low sines a fraction of a hertz apart, so it beats slowly.
    if (bed.hum > 0) {
      const humOut = gain(BED_LEVEL * bed.hum * 0.35, out);
      for (const f of [55, 55.4, 110.2]) {
        const osc = ctx.createOscillator();
        osc.frequency.value = f;
        osc.connect(humOut);
        osc.start(now);
        sources.push(osc);
      }
    }
    const next: Live["next"] = {};
    // The first event comes soon, so a room announces itself.
    for (const ev of bed.events) next[ev.id] = now + 0.5 + this.rand() * ev.every[0];
    this.windNext = now;
    return { theme, out, wind, windBand, sources, next };
  }

  private free(live: Live): void {
    for (const s of live.sources) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
    }
    live.out.disconnect();
  }

  private events(ctx: BaseAudioContext, live: Live, now: number): void {
    if (now >= this.windNext) {
      // The wind's band wanders and its level breathes.
      live.windBand.frequency.setTargetAtTime(350 + this.rand() * 900, now, 1.2);
      live.wind.gain.setTargetAtTime(BED_LEVEL * BEDS[live.theme].wind * (0.25 + this.rand() * 0.6), now, 1.5);
      this.windNext = now + 1.5 + this.rand() * 2.5;
    }
    for (const ev of BEDS[live.theme].events) {
      let at = live.next[ev.id] ?? now;
      // After a hidden tab, start fresh rather than play a backlog.
      if (at < now - 1) at = now + this.rand() * ev.every[0];
      if (now >= at) {
        this.play(ctx, live.out, ev.id, now + 0.03);
        at = now + nextEventIn(ev.id, live.theme, this.rand);
      }
      live.next[ev.id] = at;
    }
  }

  /** One enveloped sine, with an optional glide. */
  private chirp(ctx: BaseAudioContext, to: AudioNode, from: number, end: number, t: number, dur: number, gain: number, attack = 0.004, wave: OscillatorType = "sine"): void {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(from, t);
    if (end !== from) osc.frequency.exponentialRampToValueAtTime(end, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(to);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /** A burst of filtered noise. */
  private puff(ctx: BaseAudioContext, to: AudioNode, type: BiquadFilterType, from: number, end: number, t: number, dur: number, gain: number, attack = 0.01): void {
    const src = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    src.buffer = this.noise(ctx, false);
    f.type = type;
    f.frequency.setValueAtTime(from, t);
    if (end !== from) f.frequency.exponentialRampToValueAtTime(end, t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(amp).connect(to);
    src.start(t, this.rand() * 3);
    src.stop(t + dur + 0.02);
  }

  private play(ctx: BaseAudioContext, to: AudioNode, id: GateEvent, t: number): void {
    const r = this.rand;
    const g = EVENT_LEVEL;
    switch (id) {
      case "drip": {
        // A drop into a pool: a quick rising plink, sometimes with its echo off the rock.
        const f = 900 + r() * 1300;
        this.chirp(ctx, to, f, f * 2.2, t, 0.06, g * 0.9, 0.002);
        if (r() < 0.5) this.chirp(ctx, to, f, f * 2.2, t + 0.22 + r() * 0.1, 0.06, g * 0.3, 0.002);
        break;
      }
      case "chains": {
        // Far chains: a rattle of small metallic rings, uneven, muffled.
        const links = 4 + Math.floor(r() * 5);
        for (let i = 0; i < links; i++) {
          const f = 1700 + r() * 1600;
          const at = t + i * (0.05 + r() * 0.07);
          this.chirp(ctx, to, f, f * 0.99, at, 0.12, g * 0.35 * (1 - i / (links + 2)), 0.001, "triangle");
          this.chirp(ctx, to, f * 2.76, f * 2.7, at, 0.06, g * 0.12, 0.001);
        }
        break;
      }
      case "groan": {
        // Old stone settling, or something far off breathing out: a slow low slide.
        const f = 70 + r() * 40;
        this.chirp(ctx, to, f, f * 0.7, t, 1.8, g * 0.5, 0.4, "triangle");
        this.puff(ctx, to, "lowpass", 300, 120, t, 1.6, g * 0.35, 0.5);
        break;
      }
      case "wind":
        // A gust through the doorway: a band of noise rising and falling.
        this.puff(ctx, to, "bandpass", 300 + r() * 200, 900 + r() * 600, t, 2.4, g * 0.6, 1);
        break;
      case "door":
        // A far door or a dropped beam: a dull knock and its tail.
        this.chirp(ctx, to, 90, 50, t, 0.4, g * 0.9, 0.004);
        this.puff(ctx, to, "lowpass", 600, 150, t, 0.5, g * 0.4, 0.004);
        break;
      case "chime": {
        // A small temple bell stirred by a draught: soft partials, long tail.
        const f = 600 + r() * 500;
        for (const [ratio, level] of [
          [1, 1],
          [2.76, 0.4],
          [5.4, 0.15],
        ]) {
          this.chirp(ctx, to, f * ratio, f * ratio * 0.998, t, 3 / Math.sqrt(ratio), g * 0.35 * level, 0.004);
        }
        break;
      }
      case "clink":
        // Metal on metal somewhere in the racks: one or two small rings.
        for (let i = 0; i < 1 + Math.floor(r() * 2); i++) {
          const f = 2200 + r() * 1400;
          this.chirp(ctx, to, f, f * 0.995, t + i * 0.18, 0.25, g * 0.3, 0.001);
          this.chirp(ctx, to, f * 2.4, f * 2.39, t + i * 0.18, 0.12, g * 0.1, 0.001);
        }
        break;
      case "rubble":
        // A few pebbles falling somewhere: short ticks, then a soft slide.
        for (let i = 0; i < 4; i++) this.puff(ctx, to, "bandpass", 1500 + r() * 2000, 1200, t + i * (0.06 + r() * 0.1), 0.03, g * 0.35, 0.002);
        this.puff(ctx, to, "lowpass", 900, 200, t + 0.3, 0.8, g * 0.25, 0.1);
        break;
      case "shimmer":
        // The Ledger's light: a high glassy swell, there and gone.
        this.chirp(ctx, to, 1568 + r() * 400, 1568 + r() * 400, t, 2, g * 0.12, 0.8);
        this.chirp(ctx, to, 2349 + r() * 300, 2349 + r() * 300, t + 0.2, 1.8, g * 0.07, 0.8);
        break;
    }
    this.stats[id] = (this.stats[id] ?? 0) + 1;
  }
}
