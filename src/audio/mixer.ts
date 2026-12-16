/**
 * The mix: one bus for effects, one for music, both into a master that is
 * compressed and then limited, so a pile of hits never clips. The music bus
 * can be ducked for a moment under a big sound.
 *
 * The rules (clamping, ducking, voice limits, per-play variation) are plain
 * functions and a small class with no Web Audio in them, so they are tested
 * in Node; `Mixer` only wires them to the audio graph.
 */

/** Effects sit at full level; music under them so hits read clearly. */
export const SFX_MIX = 1;
export const MUSIC_MIX = 0.5;
/** The town's ambience bed, on the effects bus (so the effects slider governs it), well under the hits. */
export const AMBIENCE_MIX = 0.6;
/** How much of each bus goes to the shared room reverb. Small: a sense of space, not a cave. */
export const REVERB_SEND = { sfx: 0.1, music: 0.16 };
/** Length of the generated room reverb, in seconds. */
const REVERB_SECONDS = 1.6;
/** Most effect voices sounding at once; past it, ordinary sounds wait their turn. */
export const MAX_VOICES = 28;

/** A setting from anywhere (a save, a slider) made safe to use as a level: 0 to 1, never NaN. */
export function clampLevel(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * How loud the music should be right now given the active duck: `1` when
 * none, `1 - depth` while one holds. Depth is clamped so music never goes
 * fully silent or louder than normal.
 */
export function duckLevel(now: number, until: number, depth: number): number {
  if (now >= until) return 1;
  return 1 - Math.max(0, Math.min(0.9, depth));
}

/**
 * A new duck merged with the one already running: the later end and the
 * deeper cut win, so two big moments close together do not pump the music.
 */
export function mergeDuck(
  now: number,
  current: { until: number; depth: number },
  depth: number,
  hold: number,
): { until: number; depth: number } {
  const active = now < current.until;
  return {
    until: Math.max(active ? current.until : now, now + Math.max(0, hold)),
    depth: Math.max(active ? current.depth : 0, depth),
  };
}

/**
 * A small random change to each play of a sound, so the hundredth hit does
 * not sound machine-identical to the first. `rand` gives 0 to 1; the audio
 * side passes `Math.random` (never the simulation's dice).
 */
export function variation(rand: () => number, cents: number, gainSpread: number): { pitch: number; gain: number } {
  const c = (rand() * 2 - 1) * Math.max(0, cents);
  const g = 1 + (rand() * 2 - 1) * Math.max(0, Math.min(0.5, gainSpread));
  return { pitch: Math.pow(2, c / 1200), gain: g };
}

/**
 * Decides whether a sound may start. Each id has a minimum gap (the same
 * sound twice in one instant only gets louder) and a cap on copies sounding
 * at once; across all ids there is a cap on voices. A sound marked urgent
 * (a boss falling, the hunter's death) ignores the overall cap, never its own.
 */
export class VoiceLimiter {
  private active = new Map<string, number[]>();
  private last = new Map<string, number>();
  constructor(private readonly maxVoices = MAX_VOICES) {}

  /** Voices still sounding at `now`, across every id. */
  count(now: number): number {
    let n = 0;
    for (const [id, ends] of this.active) {
      const left = ends.filter((e) => e > now);
      if (left.length) this.active.set(id, left);
      else this.active.delete(id);
      n += left.length;
    }
    return n;
  }

  /** Records and allows the sound, or refuses it. `dur` is how long it rings. */
  allow(id: string, now: number, dur: number, opts: { gap: number; max: number; urgent?: boolean }): boolean {
    if (now - (this.last.get(id) ?? -Infinity) < opts.gap) return false;
    const total = this.count(now);
    const mine = this.active.get(id) ?? [];
    if (mine.length >= opts.max) return false;
    if (!opts.urgent && total >= this.maxVoices) return false;
    mine.push(now + dur);
    this.active.set(id, mine);
    this.last.set(id, now);
    return true;
  }
}

/** A second and a half of decaying stereo noise: a cheap, convincing small-hall reverb. */
function makeImpulse(ctx: AudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * REVERB_SECONDS);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Steep early decay, then a long soft tail; no reflection spikes.
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2);
    }
  }
  return buf;
}

/** The live audio graph. Made once, from the first user gesture. */
export class Mixer {
  readonly sfx: GainNode;
  readonly music: GainNode;
  /** Input for the ambience bed: feeds the effects bus at AMBIENCE_MIX. */
  readonly amb: GainNode;
  private readonly duck: GainNode;
  private duckState = { until: 0, depth: 0 };
  private duckTarget = 1;
  sfxLevel = 0;
  musicLevel = 0;

  constructor(readonly ctx: AudioContext) {
    // Glue: a gentle compressor that holds the mix together.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -20;
    glue.knee.value = 12;
    glue.ratio.value = 3;
    glue.attack.value = 0.004;
    glue.release.value = 0.2;
    // Then a hard, fast limiter just under full scale, so nothing ever clips.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
    const master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(glue).connect(limiter).connect(ctx.destination);

    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0;
    this.sfx.connect(master);
    this.amb = ctx.createGain();
    this.amb.gain.value = AMBIENCE_MIX;
    this.amb.connect(this.sfx);
    this.music = ctx.createGain();
    this.music.gain.value = 0;
    this.duck = ctx.createGain();
    this.music.connect(this.duck).connect(master);

    // The reverb is optional polish: without ConvolverNode the dry mix still plays.
    try {
      const verb = ctx.createConvolver();
      verb.buffer = makeImpulse(ctx);
      const ret = ctx.createGain();
      ret.gain.value = 1;
      verb.connect(ret).connect(master);
      const sfxSend = ctx.createGain();
      sfxSend.gain.value = REVERB_SEND.sfx;
      this.sfx.connect(sfxSend).connect(verb);
      const musicSend = ctx.createGain();
      musicSend.gain.value = REVERB_SEND.music;
      this.duck.connect(musicSend).connect(verb);
    } catch {
      // No reverb on this device.
    }
  }

  /** Sets the two volume settings (0 to 1), eased so a slider drag does not click. */
  setLevels(sfx: unknown, music: unknown): void {
    const s = clampLevel(sfx);
    const m = clampLevel(music);
    const now = this.ctx.currentTime;
    if (s !== this.sfxLevel) this.sfx.gain.setTargetAtTime(s * SFX_MIX, now, 0.03);
    if (m !== this.musicLevel) this.music.gain.setTargetAtTime(m * MUSIC_MIX, now, 0.08);
    this.sfxLevel = s;
    this.musicLevel = m;
  }

  /** Pulls the music down by `depth` for `hold` seconds under a big moment. */
  duckMusic(depth: number, hold: number): void {
    this.duckState = mergeDuck(this.ctx.currentTime, this.duckState, depth, hold);
    this.tick();
  }

  /** Call once a frame: moves the duck toward its level, quickly down and slowly back. */
  tick(): void {
    const now = this.ctx.currentTime;
    const want = duckLevel(now, this.duckState.until, this.duckState.depth);
    if (want === this.duckTarget) return;
    const g = this.duck.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(want, now, want < this.duckTarget ? 0.03 : 0.35);
    this.duckTarget = want;
  }
}
