import { clampLevel, Mixer, variation, VoiceLimiter } from "./mixer";

/**
 * Sound effects, synthesised with Web Audio. No audio files: every sound is
 * a few oscillators and bursts of filtered noise with short envelopes,
 * layered the way a sampled effect would be: a sharp transient on top, a
 * body in the middle, and sometimes a low tail underneath.
 */

type Wave = OscillatorType;

interface Voice {
  ctx: AudioContext;
  out: AudioNode;
  /** Start time of the sound, in context time. */
  t: number;
  noise: AudioBuffer;
  /** Pitch multiplier for this play (variation), applied to every frequency. */
  p: number;
}

/** A pitched blip: optional glide to `to`, fast attack, exponential decay. */
function tone(v: Voice, wave: Wave, from: number, to: number, dur: number, gain: number, delay = 0, attack = 0.006): void {
  const t = v.t + delay;
  const osc = v.ctx.createOscillator();
  const amp = v.ctx.createGain();
  osc.type = wave;
  osc.frequency.setValueAtTime(from * v.p, t);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to * v.p), t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(v.out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/** A burst of noise through a filter whose cutoff can sweep. */
function noise(
  v: Voice,
  type: BiquadFilterType,
  from: number,
  to: number,
  dur: number,
  gain: number,
  delay = 0,
  attack = 0.005,
  q = type === "bandpass" ? 1.4 : 0.7,
): void {
  const t = v.t + delay;
  const src = v.ctx.createBufferSource();
  const filter = v.ctx.createBiquadFilter();
  const amp = v.ctx.createGain();
  src.buffer = v.noise;
  // Start somewhere different in the noise each time, so bursts never repeat exactly.
  const offset = Math.random() * Math.max(0, v.noise.duration - dur - 0.05);
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from * v.p, t);
  if (to !== from) filter.frequency.exponentialRampToValueAtTime(Math.max(20, to * v.p), t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(amp).connect(v.out);
  src.start(t, offset);
  src.stop(t + dur + 0.02);
}

/** A run of notes, `gap` seconds apart. */
function notes(v: Voice, wave: Wave, freqs: number[], gap: number, dur: number, gain: number, delay = 0): void {
  freqs.forEach((f, i) => tone(v, wave, f, f, dur, gain, delay + i * gap));
}

/** Struck metal: sine partials at inharmonic ratios, the high ones dying first. */
function ring(v: Voice, base: number, dur: number, gain: number, delay = 0): void {
  const partials: [number, number][] = [
    [1, 1],
    [2.76, 0.6],
    [5.4, 0.35],
    [8.93, 0.2],
  ];
  for (const [ratio, level] of partials) tone(v, "sine", base * ratio, base * ratio * 0.995, dur / Math.sqrt(ratio), gain * level, delay, 0.002);
}

/** A low body blow: a sine that drops in pitch, felt more than heard. */
function thump(v: Voice, from: number, to: number, dur: number, gain: number, delay = 0): void {
  tone(v, "sine", from, to, dur, gain, delay, 0.003);
}

/** How a sound behaves in the mix, beside how it is made. */
interface Recipe {
  /** How long it rings, in seconds: counts its voice until then. */
  dur: number;
  play: (v: Voice) => void;
  /** Least time between two starts of this sound. */
  gap?: number;
  /** Most copies of this sound at once. */
  max?: number;
  /** Random pitch spread per play, in cents either way. Zero for musical cues that must stay in tune. */
  cents?: number;
  /** Random level spread per play, as a share either way. */
  spread?: number;
  /** Pull the music down by this much for this long: only for the biggest moments. */
  duck?: [depth: number, hold: number];
  /** Plays even when the voice budget is full. */
  urgent?: boolean;
  /**
   * Other takes of the same sound, built differently (another transient,
   * another body), played in turn with `play` so a fight never hits the
   * same sound twice running. Pitch and level variation apply on top.
   */
  variants?: ((v: Voice) => void)[];
}

/**
 * Which take of a sound to play next, out of `n`: any but the one played
 * last, so the same take never sounds twice in a row. `rand` gives 0 to 1.
 */
export function pickVariant(n: number, last: number, rand: () => number): number {
  if (n <= 1) return 0;
  if (last < 0 || last >= n) return Math.min(n - 1, Math.floor(rand() * n));
  const k = Math.min(n - 2, Math.floor(rand() * (n - 1)));
  return k >= last ? k + 1 : k;
}

/** Defaults: busy combat sounds vary; anything with a tune stays in tune. */
const DEFAULT = { gap: 0.045, max: 4, cents: 0, spread: 0.08 };

export const RECIPES: Record<string, Recipe> = {
  // ---- The sounds of every fight: varied per play, capped so a crowd does not roar.
  swing: {
    dur: 0.16,
    cents: 120,
    max: 3,
    play: (v) => {
      // A whoosh that rises then falls, as a blade passes the ear.
      noise(v, "bandpass", 700, 2600, 0.07, 0.13, 0, 0.02, 2);
      noise(v, "bandpass", 2600, 900, 0.09, 0.1, 0.06, 0.005, 2);
    },
    variants: [
      // A heavier cut: lower band, a breath of weight behind it.
      (v) => {
        noise(v, "bandpass", 500, 1900, 0.08, 0.14, 0, 0.025, 1.6);
        noise(v, "bandpass", 1900, 600, 0.1, 0.09, 0.07, 0.005, 1.6);
        thump(v, 80, 55, 0.06, 0.04, 0.04);
      },
      // A thin, quick flick: high and short.
      (v) => {
        noise(v, "bandpass", 1500, 4200, 0.05, 0.12, 0, 0.012, 2.6);
        noise(v, "highpass", 3500, 2200, 0.07, 0.06, 0.045, 0.004);
      },
      // A falling arc: starts high and drops through the swing.
      (v) => {
        noise(v, "bandpass", 3200, 800, 0.13, 0.13, 0, 0.015, 1.8);
        noise(v, "lowpass", 1200, 500, 0.08, 0.05, 0.05);
      },
    ],
  },
  hit: {
    dur: 0.14,
    cents: 150,
    max: 5,
    gap: 0.03,
    play: (v) => {
      noise(v, "highpass", 4000, 4000, 0.015, 0.22, 0, 0.001);
      thump(v, 190, 70, 0.11, 0.3);
      noise(v, "bandpass", 1200, 500, 0.07, 0.16);
      tone(v, "square", 240, 110, 0.06, 0.06);
    },
    variants: [
      // Into flesh: a softer transient, a wetter body.
      (v) => {
        noise(v, "highpass", 3000, 3000, 0.012, 0.16, 0, 0.001);
        thump(v, 160, 60, 0.12, 0.32);
        noise(v, "lowpass", 1400, 300, 0.09, 0.2);
        tone(v, "triangle", 200, 90, 0.07, 0.05);
      },
      // Into armour: a sharp click and a short metallic ring.
      (v) => {
        noise(v, "highpass", 5000, 5000, 0.012, 0.2, 0, 0.001);
        thump(v, 210, 85, 0.09, 0.26);
        tone(v, "square", 640, 380, 0.05, 0.05);
        ring(v, 1200 + Math.random() * 300, 0.12, 0.05);
      },
      // A blunt knock: more low end, less snap.
      (v) => {
        noise(v, "bandpass", 2400, 2400, 0.015, 0.14, 0, 0.001, 1);
        thump(v, 140, 55, 0.13, 0.36);
        noise(v, "bandpass", 700, 350, 0.08, 0.14);
      },
    ],
  },
  crit: {
    dur: 0.32,
    cents: 80,
    max: 3,
    play: (v) => {
      noise(v, "highpass", 5000, 5000, 0.02, 0.26, 0, 0.001);
      thump(v, 220, 50, 0.2, 0.38);
      noise(v, "bandpass", 1600, 400, 0.12, 0.2);
      tone(v, "triangle", 880, 1480, 0.16, 0.14, 0.015);
      tone(v, "sine", 1760, 2960, 0.28, 0.06, 0.03);
    },
    variants: [
      // A ringing crit: the strike, then a bright bell overtone.
      (v) => {
        noise(v, "highpass", 4500, 4500, 0.02, 0.24, 0, 0.001);
        thump(v, 240, 55, 0.2, 0.36);
        noise(v, "bandpass", 1300, 500, 0.12, 0.18);
        ring(v, 1320, 0.3, 0.07, 0.01);
      },
      // A crushing crit: a deeper body and a sliding whine.
      (v) => {
        noise(v, "highpass", 5000, 5000, 0.02, 0.24, 0, 0.001);
        thump(v, 180, 40, 0.24, 0.4);
        noise(v, "lowpass", 2000, 300, 0.16, 0.2);
        tone(v, "sawtooth", 660, 1320, 0.14, 0.06, 0.01);
      },
    ],
  },
  block: {
    dur: 0.45,
    cents: 60,
    max: 3,
    play: (v) => {
      noise(v, "highpass", 3000, 3000, 0.02, 0.18, 0, 0.001);
      ring(v, 820, 0.45, 0.13);
      thump(v, 160, 90, 0.06, 0.14);
    },
    variants: [
      // A glancing parry: higher ring, shorter.
      (v) => {
        noise(v, "highpass", 3800, 3800, 0.015, 0.16, 0, 0.001);
        ring(v, 1050, 0.35, 0.12);
        thump(v, 180, 100, 0.05, 0.1);
      },
      // A dead block: more thud, a duller ring.
      (v) => {
        noise(v, "bandpass", 2200, 2200, 0.02, 0.16, 0, 0.001, 1);
        ring(v, 640, 0.4, 0.1);
        thump(v, 140, 80, 0.08, 0.18);
      },
    ],
  },
  kill: {
    dur: 0.35,
    cents: 100,
    max: 3,
    play: (v) => {
      thump(v, 140, 40, 0.25, 0.34);
      noise(v, "lowpass", 1800, 200, 0.28, 0.2);
      noise(v, "bandpass", 3000, 800, 0.12, 0.08, 0.04);
      tone(v, "sine", 320, 60, 0.2, 0.12);
    },
    variants: [
      // A collapse: a heavier fall and dust.
      (v) => {
        thump(v, 120, 35, 0.3, 0.36);
        noise(v, "lowpass", 1200, 150, 0.32, 0.22);
        noise(v, "bandpass", 2200, 700, 0.1, 0.06, 0.08);
      },
      // A burst: a quick bright crack and a short sigh.
      (v) => {
        noise(v, "highpass", 3000, 3000, 0.02, 0.16, 0, 0.001);
        thump(v, 160, 45, 0.22, 0.3);
        noise(v, "lowpass", 2200, 250, 0.24, 0.18);
        tone(v, "triangle", 420, 90, 0.22, 0.08, 0.02);
      },
    ],
  },
  hurt: {
    dur: 0.3,
    cents: 60,
    max: 2,
    play: (v) => {
      noise(v, "highpass", 2500, 2500, 0.02, 0.18, 0, 0.001);
      thump(v, 120, 45, 0.2, 0.34);
      tone(v, "sawtooth", 170, 70, 0.22, 0.16);
      noise(v, "lowpass", 900, 300, 0.16, 0.2);
    },
    variants: [
      // A winded blow: lower, with a breath.
      (v) => {
        noise(v, "highpass", 2000, 2000, 0.02, 0.16, 0, 0.001);
        thump(v, 105, 40, 0.22, 0.36);
        tone(v, "triangle", 150, 65, 0.24, 0.16);
        noise(v, "bandpass", 900, 500, 0.18, 0.12, 0.03, 0.02);
      },
    ],
  },
  dash: {
    dur: 0.26,
    cents: 90,
    max: 2,
    play: (v) => {
      noise(v, "bandpass", 400, 3800, 0.1, 0.16, 0, 0.02, 1.1);
      noise(v, "bandpass", 3800, 1200, 0.16, 0.09, 0.08, 0.005, 1.1);
      thump(v, 90, 60, 0.08, 0.08);
    },
    variants: [
      // A shorter, airier dash.
      (v) => {
        noise(v, "bandpass", 700, 4400, 0.08, 0.14, 0, 0.015, 1.4);
        noise(v, "highpass", 3000, 1500, 0.13, 0.07, 0.06, 0.005);
        thump(v, 80, 55, 0.06, 0.06);
      },
    ],
  },
  shot: {
    dur: 0.12,
    cents: 110,
    max: 4,
    play: (v) => {
      tone(v, "square", 920, 480, 0.08, 0.06);
      noise(v, "bandpass", 2400, 1200, 0.06, 0.08, 0, 0.002, 3);
    },
    variants: [
      (v) => {
        tone(v, "triangle", 1100, 520, 0.09, 0.08);
        noise(v, "bandpass", 3000, 1400, 0.05, 0.07, 0, 0.002, 2.5);
      },
    ],
  },
  pierce: {
    dur: 0.24,
    cents: 60,
    max: 2,
    play: (v) => {
      noise(v, "highpass", 3500, 3500, 0.015, 0.16, 0, 0.001);
      tone(v, "sawtooth", 320, 1300, 0.14, 0.11);
      noise(v, "bandpass", 900, 4000, 0.18, 0.16);
    },
  },
  whirl: {
    dur: 0.32,
    cents: 50,
    max: 2,
    play: (v) => {
      noise(v, "bandpass", 500, 2600, 0.13, 0.2, 0, 0.02);
      noise(v, "bandpass", 2600, 500, 0.16, 0.18, 0.12);
      thump(v, 110, 70, 0.14, 0.12, 0.05);
    },
  },
  blast: {
    dur: 0.6,
    cents: 70,
    max: 3,
    play: (v) => {
      noise(v, "highpass", 2000, 2000, 0.03, 0.2, 0, 0.001);
      thump(v, 110, 32, 0.5, 0.45);
      noise(v, "lowpass", 1400, 90, 0.55, 0.36);
      noise(v, "bandpass", 600, 200, 0.4, 0.12, 0.05);
    },
  },
  heal: {
    dur: 0.4,
    spread: 0.05,
    max: 2,
    play: (v) => {
      tone(v, "sine", 660, 990, 0.3, 0.1, 0, 0.03);
      tone(v, "sine", 990, 1320, 0.3, 0.05, 0.05, 0.03);
      noise(v, "highpass", 6000, 6000, 0.25, 0.03, 0, 0.08);
    },
  },
  summon: {
    dur: 0.45,
    max: 2,
    play: (v) => {
      noise(v, "lowpass", 300, 1400, 0.3, 0.1, 0, 0.12);
      tone(v, "sine", 196, 392, 0.34, 0.14, 0, 0.04);
      tone(v, "sine", 294, 588, 0.34, 0.1, 0.05, 0.04);
    },
  },
  surge: {
    dur: 0.45,
    max: 2,
    play: (v) => {
      noise(v, "bandpass", 400, 3000, 0.3, 0.08, 0, 0.1);
      notes(v, "triangle", [392, 523, 659, 784], 0.05, 0.22, 0.14);
    },
  },

  // ---- Big moments: urgent, and the music steps back for them.
  bosskill: {
    dur: 1.6,
    urgent: true,
    max: 1,
    duck: [0.6, 1.6],
    play: (v) => {
      noise(v, "highpass", 2500, 2500, 0.04, 0.3, 0, 0.001);
      thump(v, 120, 28, 1.2, 0.5);
      noise(v, "lowpass", 2400, 80, 1.3, 0.35);
      notes(v, "sawtooth", [220, 165, 110, 82], 0.16, 0.5, 0.12);
    },
  },
  death: {
    dur: 1.4,
    urgent: true,
    max: 1,
    duck: [0.7, 2],
    play: (v) => {
      thump(v, 150, 30, 0.6, 0.4);
      tone(v, "sawtooth", 220, 36, 1.1, 0.22);
      tone(v, "sine", 110, 30, 1.2, 0.3);
      noise(v, "lowpass", 700, 80, 0.9, 0.2);
    },
  },
  phase: {
    // A boss changing phase, and every ultimate: the biggest sound in the game.
    dur: 0.9,
    urgent: true,
    max: 1,
    gap: 0.2,
    duck: [0.55, 0.9],
    play: (v) => {
      thump(v, 70, 30, 0.8, 0.4);
      tone(v, "sawtooth", 82, 55, 0.8, 0.22, 0, 0.05);
      tone(v, "sawtooth", 87, 58, 0.8, 0.18, 0, 0.05);
      noise(v, "lowpass", 400, 2400, 0.7, 0.2, 0, 0.15);
      noise(v, "highpass", 1500, 6000, 0.5, 0.06, 0.1, 0.2);
    },
  },
  levelup: {
    dur: 1.0,
    urgent: true,
    max: 1,
    duck: [0.45, 1],
    play: (v) => {
      notes(v, "triangle", [523, 659, 784, 1047], 0.08, 0.45, 0.18);
      notes(v, "sine", [1047, 1319, 1568, 2093], 0.08, 0.55, 0.07);
      noise(v, "highpass", 5000, 9000, 0.7, 0.04, 0.2, 0.2);
      tone(v, "sine", 262, 262, 0.9, 0.1, 0.32, 0.02);
    },
  },
  gateclear: {
    dur: 1.2,
    urgent: true,
    max: 1,
    duck: [0.5, 1.3],
    play: (v) => {
      notes(v, "triangle", [523, 659, 784, 1047, 1319], 0.11, 0.5, 0.18);
      notes(v, "sine", [262, 330, 392, 523, 659], 0.11, 0.6, 0.11);
      noise(v, "highpass", 5000, 9000, 0.8, 0.04, 0.4, 0.2);
    },
  },

  // ---- Skills that sound as themselves (SKILL_SOUND lends the rest an existing id).
  rally: {
    dur: 0.6,
    max: 1,
    play: (v) => {
      // A short war horn: two saws a fifth apart, swelling and falling.
      tone(v, "sawtooth", 196, 220, 0.5, 0.12, 0, 0.06);
      tone(v, "sawtooth", 294, 330, 0.5, 0.08, 0, 0.06);
      thump(v, 110, 60, 0.2, 0.18);
    },
  },
  blink: {
    dur: 0.25,
    max: 1,
    play: (v) => {
      tone(v, "sine", 400, 2400, 0.12, 0.1);
      noise(v, "highpass", 2000, 8000, 0.14, 0.1);
      tone(v, "sine", 2400, 600, 0.1, 0.06, 0.1);
    },
  },
  domain: {
    dur: 1.0,
    max: 1,
    duck: [0.3, 0.6],
    play: (v) => {
      thump(v, 80, 40, 0.8, 0.3);
      noise(v, "lowpass", 200, 1200, 0.9, 0.16, 0, 0.3);
      tone(v, "sine", 220, 220, 0.9, 0.06, 0.1, 0.3);
      tone(v, "sine", 233, 233, 0.9, 0.05, 0.1, 0.3);
    },
  },
  cleave: {
    dur: 0.35,
    cents: 60,
    max: 1,
    play: (v) => {
      noise(v, "lowpass", 600, 3000, 0.12, 0.22, 0, 0.03);
      noise(v, "bandpass", 3000, 500, 0.14, 0.16, 0.1);
      thump(v, 140, 45, 0.2, 0.3, 0.1);
    },
  },
  quake: {
    dur: 0.9,
    max: 1,
    duck: [0.3, 0.5],
    play: (v) => {
      thump(v, 60, 28, 0.8, 0.5);
      noise(v, "lowpass", 500, 60, 0.8, 0.36);
      noise(v, "bandpass", 300, 150, 0.6, 0.14, 0.08);
    },
  },
  mend: {
    dur: 0.6,
    max: 1,
    play: (v) => {
      notes(v, "sine", [523, 659, 784], 0.07, 0.4, 0.1);
      noise(v, "highpass", 6000, 6000, 0.45, 0.03, 0, 0.1);
    },
  },
  frost: {
    dur: 0.55,
    max: 1,
    play: (v) => {
      noise(v, "highpass", 4000, 9000, 0.4, 0.12, 0, 0.01);
      ring(v, 1900, 0.5, 0.06);
      ring(v, 2550, 0.4, 0.04, 0.05);
    },
  },
  chain: {
    dur: 0.35,
    max: 1,
    play: (v) => {
      // An electric crackle: several short square buzzes at uneven times.
      for (let i = 0; i < 5; i++) tone(v, "square", 80 + Math.random() * 160, 60, 0.04, 0.06, i * 0.05 + Math.random() * 0.02, 0.001);
      noise(v, "highpass", 3000, 6000, 0.3, 0.1);
    },
  },
  meteor: {
    dur: 1.0,
    max: 1,
    duck: [0.35, 0.8],
    play: (v) => {
      // A falling whistle, then a roar of fire.
      tone(v, "sine", 1800, 300, 0.6, 0.06, 0, 0.1);
      noise(v, "bandpass", 3000, 400, 0.6, 0.12, 0, 0.2);
      thump(v, 90, 30, 0.5, 0.4, 0.45);
      noise(v, "lowpass", 1500, 100, 0.5, 0.3, 0.45);
    },
  },
  mark: {
    dur: 0.3,
    max: 1,
    play: (v) => {
      noise(v, "highpass", 4000, 4000, 0.02, 0.12, 0, 0.001);
      tone(v, "triangle", 1320, 1320, 0.25, 0.08);
      tone(v, "triangle", 1397, 1397, 0.25, 0.05, 0.02);
    },
  },
  legion: {
    dur: 0.8,
    max: 1,
    play: (v) => {
      noise(v, "lowpass", 300, 1600, 0.6, 0.14, 0, 0.2);
      notes(v, "sine", [147, 196, 294, 392], 0.06, 0.6, 0.1);
      thump(v, 90, 45, 0.3, 0.2);
    },
  },

  // ---- Rewards and the board: always in tune, never pitch-varied.
  quest: { dur: 0.6, max: 1, play: (v) => notes(v, "triangle", [784, 1047, 1319], 0.09, 0.35, 0.15) },
  chime: {
    dur: 0.4,
    max: 2,
    play: (v) => {
      tone(v, "sine", 1320, 1320, 0.28, 0.09);
      tone(v, "sine", 1760, 1760, 0.32, 0.06, 0.06);
      tone(v, "triangle", 2640, 2640, 0.15, 0.02, 0.06);
    },
  },
  click: {
    dur: 0.06,
    cents: 30,
    max: 2,
    play: (v) => {
      noise(v, "bandpass", 3200, 3200, 0.012, 0.06, 0, 0.001, 2);
      tone(v, "sine", 700, 620, 0.04, 0.1, 0, 0.002);
    },
  },
  tick: { dur: 0.05, cents: 20, max: 2, play: (v) => tone(v, "sine", 980, 980, 0.03, 0.07, 0, 0.002) },
  buy: {
    dur: 0.35,
    max: 1,
    play: (v) => {
      // Coins: two bright notes over a short metallic shimmer.
      notes(v, "square", [988, 1319], 0.06, 0.09, 0.06);
      ring(v, 2200, 0.25, 0.03, 0.05);
    },
  },
  deny: { dur: 0.15, max: 1, play: (v) => tone(v, "square", 190, 150, 0.1, 0.08) },
  door: {
    dur: 0.35,
    max: 1,
    play: (v) => {
      thump(v, 120, 50, 0.25, 0.3);
      noise(v, "lowpass", 500, 150, 0.25, 0.16);
      noise(v, "bandpass", 900, 400, 0.12, 0.05, 0.02);
    },
  },
  roomclear: { dur: 0.5, max: 1, play: (v) => notes(v, "triangle", [523, 659, 784], 0.07, 0.25, 0.14) },
  potion: {
    dur: 0.4,
    max: 1,
    play: (v) => {
      // A gulp, then a bright rise.
      tone(v, "sine", 300, 180, 0.07, 0.1);
      tone(v, "sine", 480, 920, 0.26, 0.12, 0.06);
      tone(v, "sine", 720, 1380, 0.2, 0.06, 0.12);
    },
  },
  stone: { dur: 0.6, max: 1, play: (v) => notes(v, "sine", [1568, 1319, 1047, 784, 523], 0.06, 0.3, 0.11) },
  alarm: { dur: 0.8, max: 1, gap: 0.3, play: (v) => notes(v, "square", [720, 540, 720, 540, 720, 540], 0.12, 0.11, 0.08) },
  fail: {
    dur: 0.6,
    max: 1,
    play: (v) => {
      tone(v, "sawtooth", 300, 90, 0.55, 0.16);
      thump(v, 100, 40, 0.3, 0.16);
    },
  },
  // ---- The city hub and the daily loop.
  portal: {
    dur: 1.1,
    max: 1,
    gap: 0.4,
    play: (v) => {
      // Stepping through: air drawn in (a rising hollow sweep), a glassy open fifth
      // that swells as you pass, and a soft low push on the far side.
      noise(v, "bandpass", 260, 3400, 0.55, 0.12, 0, 0.35, 1.8);
      tone(v, "sine", 392, 392, 0.9, 0.06, 0.12, 0.3);
      tone(v, "sine", 587, 587, 0.85, 0.045, 0.16, 0.3);
      tone(v, "triangle", 784, 1568, 0.5, 0.03, 0.3, 0.2);
      thump(v, 110, 45, 0.35, 0.22, 0.5);
      noise(v, "lowpass", 900, 200, 0.4, 0.08, 0.5);
    },
  },
  bounty: {
    dur: 0.9,
    max: 1,
    gap: 0.3,
    play: (v) => {
      // A contract fulfilled: a quill's quick scratch, then three bright bell notes
      // climbing a major chord, the last one left to ring.
      noise(v, "bandpass", 3800, 2600, 0.06, 0.05, 0, 0.004, 3);
      noise(v, "bandpass", 3200, 4200, 0.05, 0.04, 0.06, 0.004, 3);
      notes(v, "triangle", [784, 988], 0.09, 0.22, 0.12, 0.1);
      tone(v, "triangle", 1175, 1175, 0.6, 0.13, 0.28);
      ring(v, 1175, 0.6, 0.04, 0.28);
    },
  },
  marks: {
    dur: 0.55,
    max: 1,
    gap: 0.15,
    play: (v) => {
      // Ledger Marks: not coins but ink catching light. Two glassy notes a fourth
      // apart and a high shimmer, cooler and softer than a purchase.
      tone(v, "sine", 1319, 1319, 0.3, 0.09, 0, 0.004);
      tone(v, "sine", 1760, 1760, 0.4, 0.08, 0.07, 0.004);
      tone(v, "sine", 3520, 3520, 0.3, 0.02, 0.07, 0.01);
      noise(v, "highpass", 6000, 9000, 0.25, 0.025, 0.05, 0.05);
    },
  },
  hint: {
    dur: 0.45,
    max: 1,
    gap: 0.5,
    play: (v) => {
      // A gentle "by the way": a page turning, then a soft two-note rise.
      noise(v, "bandpass", 1800, 3600, 0.12, 0.04, 0, 0.03, 0.9);
      tone(v, "sine", 880, 880, 0.2, 0.06, 0.08, 0.01);
      tone(v, "sine", 1175, 1175, 0.3, 0.06, 0.17, 0.01);
    },
  },
  heat: {
    dur: 0.55,
    cents: 40,
    max: 1,
    gap: 0.12,
    play: (v) => {
      // Raising the heat: a breath of flame (rising filtered roar), a few crackles,
      // and a low growl underneath. Felt as danger, not as a reward.
      noise(v, "lowpass", 300, 1600, 0.45, 0.1, 0, 0.12);
      noise(v, "bandpass", 600, 1400, 0.35, 0.04, 0.05, 0.08, 1.2);
      for (let i = 0; i < 4; i++) noise(v, "highpass", 4000, 4000, 0.012, 0.035, 0.06 + i * 0.07 + Math.random() * 0.04, 0.001);
      tone(v, "sawtooth", 82, 110, 0.4, 0.04, 0.02, 0.1);
      thump(v, 90, 55, 0.25, 0.1, 0.02);
    },
  },
  talk: {
    dur: 0.12,
    cents: 70,
    spread: 0.15,
    max: 2,
    gap: 0.07,
    play: (v) => {
      // One soft spoken syllable per line, muffled like a voice through a scarf:
      // a short vowel-like tone with a breathy edge. Varies so lines do not drone.
      tone(v, "triangle", 330, 290, 0.09, 0.07, 0, 0.012);
      tone(v, "sine", 660, 600, 0.07, 0.025, 0, 0.012);
      noise(v, "bandpass", 1100, 900, 0.07, 0.025, 0, 0.01, 2.5);
    },
  },
  step_town: {
    dur: 0.12,
    cents: 150,
    spread: 0.25,
    max: 2,
    gap: 0.15,
    play: (v) => {
      // A boot on cobblestones: a dull heel knock, the short scuff of the sole,
      // and a little grit. Quiet: it sits under the town, never over it.
      thump(v, 150, 70, 0.06, 0.06);
      noise(v, "lowpass", 1600, 400, 0.05, 0.045, 0, 0.002);
      noise(v, "bandpass", 3800, 2500, 0.03, 0.018, 0.012, 0.002, 1.6);
    },
  },

  // ---- Kind voices: a death per family of enemy, and a growl as one winds up an attack.
  // Played in place of "kill" (voices.ts swaps them), so one death is still one sound.
  kill_beast: {
    dur: 0.4,
    cents: 120,
    max: 3,
    play: (v) => {
      // A yelp cut short, then the body falling.
      tone(v, "sawtooth", 620, 240, 0.16, 0.07, 0, 0.01);
      thump(v, 130, 40, 0.24, 0.32, 0.05);
      noise(v, "lowpass", 1600, 200, 0.26, 0.18, 0.04);
    },
    variants: [
      (v) => {
        tone(v, "sawtooth", 480, 180, 0.2, 0.07, 0, 0.01);
        noise(v, "bandpass", 1200, 500, 0.14, 0.08, 0.01);
        thump(v, 120, 38, 0.26, 0.32, 0.06);
      },
      (v) => {
        tone(v, "triangle", 760, 300, 0.12, 0.08, 0, 0.006);
        thump(v, 150, 45, 0.2, 0.3, 0.03);
        noise(v, "lowpass", 1900, 250, 0.22, 0.16, 0.03);
      },
    ],
  },
  kill_brute: {
    dur: 0.6,
    cents: 80,
    max: 2,
    play: (v) => {
      // A low groan and a heavy fall that shakes a little dust.
      tone(v, "sawtooth", 140, 70, 0.4, 0.09, 0, 0.04);
      thump(v, 90, 28, 0.5, 0.44, 0.08);
      noise(v, "lowpass", 900, 90, 0.5, 0.26, 0.08);
    },
    variants: [
      (v) => {
        tone(v, "sawtooth", 120, 60, 0.45, 0.08, 0, 0.05);
        ring(v, 420, 0.4, 0.05, 0.1);
        thump(v, 80, 26, 0.5, 0.42, 0.1);
        noise(v, "lowpass", 700, 80, 0.45, 0.22, 0.1);
      },
    ],
  },
  kill_caster: {
    dur: 0.55,
    cents: 70,
    max: 2,
    play: (v) => {
      // The spell coming apart: a falling glassy tone and a hiss of released air.
      tone(v, "sine", 1400, 300, 0.4, 0.08, 0, 0.01);
      tone(v, "triangle", 700, 180, 0.35, 0.06, 0.03);
      noise(v, "highpass", 3000, 1200, 0.4, 0.08, 0, 0.03);
      thump(v, 140, 50, 0.18, 0.22, 0.05);
    },
    variants: [
      (v) => {
        tone(v, "sine", 900, 1800, 0.18, 0.06, 0, 0.01);
        tone(v, "sine", 1800, 220, 0.3, 0.07, 0.15);
        noise(v, "bandpass", 2400, 600, 0.35, 0.09, 0.05, 0.04);
        thump(v, 130, 48, 0.18, 0.22, 0.12);
      },
    ],
  },
  kill_brood: {
    dur: 0.4,
    cents: 140,
    max: 3,
    play: (v) => {
      // A wet pop and a chittering hiss.
      thump(v, 220, 60, 0.12, 0.3);
      noise(v, "bandpass", 2600, 900, 0.2, 0.14, 0.01, 0.003, 3);
      for (let i = 0; i < 3; i++) tone(v, "square", 1800 + Math.random() * 900, 1200, 0.03, 0.025, 0.04 + i * 0.05, 0.002);
    },
    variants: [
      (v) => {
        thump(v, 260, 70, 0.1, 0.28);
        noise(v, "lowpass", 2200, 300, 0.24, 0.18);
        tone(v, "square", 2400, 900, 0.12, 0.03, 0.03, 0.002);
      },
    ],
  },
  kill_construct: {
    dur: 0.7,
    cents: 60,
    max: 2,
    play: (v) => {
      // Stone cracking: a sharp split, a ring, rubble.
      noise(v, "highpass", 2500, 2500, 0.02, 0.22, 0, 0.001);
      ring(v, 360, 0.6, 0.08);
      noise(v, "bandpass", 1200, 300, 0.5, 0.16, 0.05);
      thump(v, 100, 32, 0.4, 0.34, 0.03);
    },
  },
  growl_beast: {
    dur: 0.3,
    cents: 140,
    spread: 0.2,
    max: 2,
    gap: 0.25,
    play: (v) => {
      // A short snarl: a rough low tone through a closing band.
      tone(v, "sawtooth", 190, 150, 0.24, 0.035, 0, 0.03);
      noise(v, "bandpass", 700, 450, 0.24, 0.035, 0, 0.03, 2.2);
    },
    variants: [
      (v) => {
        tone(v, "sawtooth", 240, 170, 0.2, 0.03, 0, 0.02);
        tone(v, "sawtooth", 247, 175, 0.2, 0.02, 0, 0.02);
        noise(v, "bandpass", 900, 500, 0.2, 0.03, 0, 0.02, 2);
      },
    ],
  },
  growl_brute: {
    dur: 0.5,
    cents: 100,
    spread: 0.2,
    max: 1,
    gap: 0.4,
    play: (v) => {
      // A deep grunt as it heaves the blow up.
      tone(v, "sawtooth", 95, 80, 0.4, 0.05, 0, 0.06);
      noise(v, "lowpass", 500, 260, 0.4, 0.04, 0, 0.08);
    },
    variants: [
      (v) => {
        tone(v, "sawtooth", 85, 105, 0.42, 0.045, 0, 0.1);
        tone(v, "triangle", 170, 200, 0.4, 0.03, 0, 0.1);
      },
    ],
  },
  growl_caster: {
    dur: 0.45,
    cents: 60,
    spread: 0.15,
    max: 2,
    gap: 0.3,
    play: (v) => {
      // A murmur gathering power: a rising hollow tone and a breath.
      tone(v, "sine", 330, 660, 0.4, 0.035, 0, 0.15);
      tone(v, "sine", 495, 990, 0.4, 0.02, 0, 0.15);
      noise(v, "bandpass", 1200, 2600, 0.4, 0.025, 0, 0.15, 2);
    },
    variants: [
      (v) => {
        tone(v, "triangle", 440, 880, 0.35, 0.03, 0, 0.12);
        noise(v, "highpass", 2000, 5000, 0.35, 0.025, 0, 0.12);
      },
    ],
  },
  growl_brood: {
    dur: 0.3,
    cents: 150,
    spread: 0.2,
    max: 2,
    gap: 0.25,
    play: (v) => {
      // A dry chitter.
      for (let i = 0; i < 4; i++) tone(v, "square", 1300 + Math.random() * 700, 900, 0.025, 0.018, i * 0.045, 0.002);
      noise(v, "bandpass", 3000, 2000, 0.2, 0.02, 0, 0.01, 3);
    },
  },
};

export const SOUND_IDS = Object.keys(RECIPES);

/** Looks up a recipe by an outside id without finding `constructor` and friends. */
export function recipeOf(id: string): Recipe | null {
  return Object.prototype.hasOwnProperty.call(RECIPES, id) ? RECIPES[id] : null;
}

/** The Web Audio constructor, or null where the browser has none. */
function audioContextClass(): (new () => AudioContext) | null {
  const w = globalThis as unknown as { AudioContext?: new () => AudioContext; webkitAudioContext?: new () => AudioContext };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private mix: Mixer | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private limiter = new VoiceLimiter();
  private sfxLevel = 0.7;
  private musicLevel = 0.5;
  /** Sounds started since load. Lets a check confirm audio is wired up. */
  played = 0;
  /** Sounds refused by the voice limits since load, for checks. */
  dropped = 0;
  /** The take each id played last, so the next one is another. */
  private lastTake = new Map<string, number>();

  /**
   * Browsers only allow audio after a user gesture, so the context is made
   * (or resumed) from the first key or mouse press. Nothing is made before.
   */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctx = audioContextClass();
        if (!Ctx) return;
        const ctx = new Ctx();
        this.mix = new Mixer(ctx);
        this.mix.setLevels(this.sfxLevel, this.musicLevel);
        const len = ctx.sampleRate * 1.5;
        this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.ctx = ctx;
      }
      if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => undefined);
    } catch {
      // No audio on this device: the game simply stays silent.
      this.ctx = null;
      this.mix = null;
    }
  }

  /** The shared context, for checks. Null until unlocked. */
  context(): AudioContext | null {
    return this.ctx;
  }

  /** The mix, for the music to play through. Null until unlocked. */
  mixer(): Mixer | null {
    return this.ctx && this.ctx.state === "running" ? this.mix : null;
  }

  /** Both volume settings, 0 to 1. Safe to call every frame and before unlock. */
  setLevels(sfx: unknown, music: unknown): void {
    this.sfxLevel = clampLevel(sfx);
    this.musicLevel = clampLevel(music);
    this.mix?.setLevels(this.sfxLevel, this.musicLevel);
    this.mix?.tick();
  }

  /** Pauses all audio while the page is hidden, and resumes it when it returns (if unlocked). */
  setHidden(hidden: boolean): void {
    if (!this.ctx) return;
    const p = hidden ? this.ctx.suspend() : this.ctx.resume();
    void p.catch(() => undefined);
  }

  play(id: string): void {
    const recipe = recipeOf(id);
    const ctx = this.ctx;
    if (!recipe || !ctx || !this.mix || !this.noiseBuf || this.sfxLevel <= 0) return;
    if (ctx.state !== "running") return;
    const now = ctx.currentTime;
    const gap = recipe.gap ?? DEFAULT.gap;
    const max = recipe.max ?? DEFAULT.max;
    if (!this.limiter.allow(id, now, recipe.dur, { gap, max, urgent: recipe.urgent })) {
      this.dropped += 1;
      return;
    }
    try {
      const vary = variation(Math.random, recipe.cents ?? DEFAULT.cents, recipe.spread ?? DEFAULT.spread);
      const out = ctx.createGain();
      out.gain.value = vary.gain;
      out.connect(this.mix.sfx);
      const takes = recipe.variants ? [recipe.play, ...recipe.variants] : [recipe.play];
      const take = pickVariant(takes.length, this.lastTake.get(id) ?? -1, Math.random);
      this.lastTake.set(id, take);
      takes[take]({ ctx, out, t: now + 0.005, noise: this.noiseBuf, p: vary.pitch });
      if (recipe.duck) this.mix.duckMusic(recipe.duck[0], recipe.duck[1]);
      this.played += 1;
    } catch {
      // A browser that refuses a node mid-play loses that one sound, not the game.
    }
  }
}
