import { BARS, chordNotes, compose, loopPlan, midiToHz, SONG_STEPS, STEPS_PER_BAR, type LoopPlan, type Song } from "./compose";
import { layerGains, LAYERS, type Layer, type MusicState } from "./director";
import type { Mixer } from "./mixer";

/**
 * Plays generated songs through Web Audio. Notes are scheduled a little
 * ahead of the clock each frame; each layer has its own gain, eased toward
 * the level the director asks for. A new song does not cut in: it starts on
 * the old one's next beat and the two cross-fade.
 */

/** How far ahead of the audio clock notes are queued, in seconds. */
const LOOKAHEAD = 0.25;
/**
 * Most songs fading out at once. Scenes that flip back and forth (a boss
 * stepping in and out of a room) would otherwise stack up fading songs.
 */
const MAX_FADING = 2;
/** Cross-fade between songs, in seconds: into a boss it is quick, everywhere else unhurried. */
export const CROSSFADE = { toBoss: 0.6, other: 1.8 };

/** One song playing through its own set of layer gains, so two can overlap. */
interface Deck {
  song: Song;
  out: GainNode;
  layers: Record<Layer, GainNode>;
  step: number;
  /** Passes completed through the loop, for its variations. */
  loop: number;
  plan: LoopPlan;
  nextTime: number;
  /** Context time after which a fading deck is silent and can go. */
  endAt: number;
}

export class Music {
  private ctx: AudioContext | null = null;
  private bus: AudioNode | null = null;
  private noise!: AudioBuffer;
  private deck: Deck | null = null;
  private fading: Deck[] = [];
  private key = "";
  /** Steps scheduled since load, and the current song, for checks. */
  stats = { steps: 0, key: "", bpm: 0, scale: "", loop: 0, decks: 0 };

  private attach(mix: Mixer): void {
    this.ctx = mix.ctx;
    this.bus = mix.music;
    const len = mix.ctx.sampleRate;
    this.noise = mix.ctx.createBuffer(1, len, mix.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  private makeDeck(song: Song, start: number, fadeIn: number): Deck {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : 1, start);
    if (fadeIn > 0) out.gain.linearRampToValueAtTime(1, start + fadeIn);
    out.connect(this.bus!);
    const layers = {} as Record<Layer, GainNode>;
    for (const name of LAYERS) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(out);
      layers[name] = g;
    }
    return { song, out, layers, step: 0, loop: 0, plan: loopPlan(song, 0), nextTime: start, endAt: Infinity };
  }

  /** One enveloped oscillator through a lowpass filter. */
  private voice(
    d: Deck,
    layer: Layer,
    wave: OscillatorType,
    note: number,
    t: number,
    dur: number,
    gain: number,
    cutoff: number,
    attack = 0.005,
    detune = 0,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = midiToHz(note);
    osc.detune.value = detune;
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(filter).connect(amp).connect(d.layers[layer]);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private hit(d: Deck, layer: Layer, type: BiquadFilterType, freq: number, t: number, dur: number, gain: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    src.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = freq;
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(amp).connect(d.layers[layer]);
    src.start(t, Math.random() * 0.8);
    src.stop(t + dur + 0.02);
  }

  /** A pitched drum: a sine that drops from `from` to `to` Hz. */
  private drum(d: Deck, layer: Layer, from: number, to: number, t: number, dur: number, gain: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(d.layers[layer]);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /**
   * A plucked string: a bright wave through a lowpass that closes quickly,
   * so the note starts with a twang and fades to a round tone, like a lute
   * or harp. Two strings a hair apart in time and tune, as on a paired course.
   */
  private pluck(d: Deck, layer: Layer, note: number, t: number, dur: number, gain: number, bright: number): void {
    const ctx = this.ctx!;
    for (const [lag, cents, share] of [
      [0, -4, 0.6],
      [0.012, 4, 0.4],
    ]) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      const at = t + lag;
      osc.type = "sawtooth";
      osc.frequency.value = midiToHz(note);
      osc.detune.value = cents;
      filter.type = "lowpass";
      filter.Q.value = 1.5;
      filter.frequency.setValueAtTime(bright, at);
      filter.frequency.exponentialRampToValueAtTime(Math.max(300, midiToHz(note) * 1.5), at + Math.min(0.3, dur * 0.5));
      amp.gain.setValueAtTime(0.0001, at);
      amp.gain.exponentialRampToValueAtTime(gain * share, at + 0.003);
      amp.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      osc.connect(filter).connect(amp).connect(d.layers[layer]);
      osc.start(at);
      osc.stop(at + dur + 0.03);
    }
  }

  /**
   * One step of the town theme: soft triangle pads, a round bass, a harp-like
   * broken chord, a plucked lute on top, and a frame drum with a shaker. No
   * saws in the pad and no snare: it is evening, not a fight.
   */
  private townStep(d: Deck, t: number, stepDur: number): void {
    const { song, plan, step } = d;
    const s = step % STEPS_PER_BAR;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const drumsOut = plan.breakdown && bar === 0;

    if (s === 0) {
      const len = stepDur * STEPS_PER_BAR * 1.1;
      for (const n of chordNotes(song, bar)) {
        this.voice(d, "pad", "triangle", n, t, len, 0.06, 1400, len * 0.35, -6);
        this.voice(d, "pad", "triangle", n, t, len, 0.05, 1400, len * 0.35, 6);
      }
    }

    const bass = song.bass[step];
    if (bass !== null) this.voice(d, "bass", "triangle", bass, t, stepDur * 7, 0.32, 700, 0.01);

    let arp = song.arp[step];
    if (plan.arpReverse) arp = song.arp[bar * STEPS_PER_BAR + (STEPS_PER_BAR - 2 - s + (s % 2) * 2)] ?? null;
    if (arp !== null) this.pluck(d, "arp", arp, t, stepDur * 4, 0.09, 2200);

    const lead = song.lead[step];
    if (lead !== null && !(plan.leadRest && bar < 2)) {
      // The phrase's last note rings longer.
      const held = bar === BARS - 1 && s >= 12;
      this.pluck(d, "lead", plan.leadDown ? lead - 12 : lead, t, stepDur * (held ? 10 : 5), 0.16, 3600);
    }

    if (!drumsOut && song.kick[s]) this.drum(d, "drums", 120, 70, t, 0.28, 0.42);
    if (!drumsOut && song.hat[s]) this.hit(d, "drums", "bandpass", 5500, t, 0.06, (s % 4 === 2 ? 0.07 : 0.045) * (0.85 + Math.random() * 0.3));
  }

  private scheduleStep(d: Deck, t: number, stepDur: number): void {
    if (d.song.kind === "town") return this.townStep(d, t, stepDur);
    const { song, plan, step } = d;
    const s = step % STEPS_PER_BAR;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const firstBarOut = plan.breakdown && bar === 0;
    const lastBeat = bar === BARS - 1 && s >= 12;
    // Tiny timing and level drift on the drums, so the groove breathes like a player's.
    const human = () => 1 + (Math.random() - 0.5) * 0.16;

    if (s === 0) {
      // Pad: the bar's chord, two slightly detuned saws per note.
      const len = stepDur * STEPS_PER_BAR * 1.08;
      for (const n of chordNotes(song, bar)) {
        this.voice(d, "pad", "sawtooth", n, t, len, 0.07, 900, len * 0.3, -7);
        this.voice(d, "pad", "sawtooth", n, t, len, 0.07, 900, len * 0.3, 7);
      }
    }

    const bass = song.bass[step];
    if (bass !== null && !firstBarOut) this.voice(d, "bass", "sawtooth", bass, t, stepDur * 1.8, 0.3, 420);

    if (song.kick[s] && !firstBarOut) this.drum(d, "drums", 150, 42, t, 0.2, 0.9);
    if (song.hat[s]) this.hit(d, "drums", "highpass", 7000, t, 0.04, (s % 4 === 2 ? 0.16 : 0.09) * human());
    if (plan.fill && lastBeat) {
      // The roll: every sixteenth of the last beat, growing louder.
      this.hit(d, "snare", "bandpass", 1800, t, 0.1, 0.18 + (s - 12) * 0.07);
    } else if (song.snare[s]) {
      this.hit(d, "snare", "bandpass", 1800, t, 0.14, 0.4 * human());
      this.voice(d, "snare", "triangle", 55, t, 0.08, 0.2, 2000);
    }

    let arp = song.arp[step];
    if (plan.arpReverse) arp = song.arp[bar * STEPS_PER_BAR + (STEPS_PER_BAR - 1 - s)];
    if (arp !== null) this.voice(d, "arp", "triangle", arp, t, stepDur * 0.9, 0.13, 3200);

    const lead = song.lead[step];
    if (lead !== null && !(plan.leadRest && bar < 2)) {
      const n = plan.leadDown ? lead - 12 : lead;
      this.voice(d, "lead", "square", n, t, stepDur * 2.2, 0.07, 2600, 0.01);
      this.voice(d, "lead", "square", n, t, stepDur * 2.2, 0.05, 2600, 0.01, 9);
    }

    if (song.kind === "boss") this.bossStep(d, s, bar, t, stepDur);
  }

  /**
   * The boss layer, heard only in boss fights: a pulsing low ostinato, deep
   * war drums, a brass-like stab on each bar, and a rising sweep into the
   * next pass. It sits under the song rather than doubling it.
   */
  private bossStep(d: Deck, s: number, bar: number, t: number, stepDur: number): void {
    const { song } = d;
    const root = song.bass[bar * STEPS_PER_BAR] ?? song.root;
    // Ostinato: the root an octave up on every sixteenth, accented on the beat.
    this.voice(d, "boss", "sawtooth", root + 12, t, stepDur * 0.8, s % 4 === 0 ? 0.09 : 0.05, 700);
    if (song.toms[s]) {
      this.drum(d, "boss", 95, 50, t, 0.35, 0.7);
      this.hit(d, "boss", "lowpass", 400, t, 0.18, 0.25);
    }
    if (s === 0) {
      // The stab: root, fifth and octave, bright then closing like a brass swell.
      for (const n of [root + 24, root + 31, root + 36]) {
        this.voice(d, "boss", "sawtooth", n, t, stepDur * 6, 0.06, 1800, 0.02, -5);
        this.voice(d, "boss", "sawtooth", n, t, stepDur * 6, 0.05, 1800, 0.02, 5);
      }
    }
    if (bar === BARS - 1 && s === 8) {
      // A noise sweep that rises over the last half bar.
      const ctx = this.ctx!;
      const src = ctx.createBufferSource();
      const filter = ctx.createBiquadFilter();
      const amp = ctx.createGain();
      const len = stepDur * 8;
      src.buffer = this.noise;
      filter.type = "bandpass";
      filter.Q.value = 2;
      filter.frequency.setValueAtTime(300, t);
      filter.frequency.exponentialRampToValueAtTime(5000, t + len);
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(0.12, t + len * 0.95);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
      src.connect(filter).connect(amp).connect(d.layers.boss);
      src.start(t);
      src.stop(t + len + 0.02);
    }
  }

  /** Silences a deck within a few milliseconds and frees it. */
  private release(d: Deck, now: number): void {
    d.out.gain.cancelScheduledValues(now);
    d.out.gain.setValueAtTime(d.out.gain.value, now);
    d.out.gain.linearRampToValueAtTime(0.0001, now + 0.05);
    d.endAt = now;
    setTimeout(() => d.out.disconnect(), 120);
  }

  /** Schedules a deck's notes up to `until`. */
  private run(d: Deck, until: number): void {
    while (d.nextTime < until) {
      const stepDur = 60 / d.song.bpm / 4;
      this.scheduleStep(d, d.nextTime, stepDur);
      d.nextTime += stepDur;
      d.step += 1;
      if (d.step >= SONG_STEPS) {
        d.step = 0;
        d.loop += 1;
        d.plan = loopPlan(d.song, d.loop);
      }
      this.stats.steps += 1;
    }
  }

  /** The time of the current deck's next quarter-note beat, where a new song can begin. */
  private nextBeat(d: Deck, now: number): number {
    const stepDur = 60 / d.song.bpm / 4;
    let t = Math.max(d.nextTime, now + 0.05);
    let step = d.step + Math.round((t - d.nextTime) / stepDur);
    while (step % 4 !== 0) {
      step += 1;
      t += stepDur;
    }
    return t;
  }

  /**
   * Call once a frame. `mix` is the shared mixer once the player has unlocked
   * audio (null before, and nothing plays); the volume comes from its music level.
   */
  update(mix: Mixer | null, state: MusicState): void {
    if (!mix || mix.ctx.state !== "running") return;
    if (!this.ctx) this.attach(mix);
    const now = mix.ctx.currentTime;
    // Silent music schedules nothing; it picks up on the next beat when turned up.
    if (mix.musicLevel <= 0) {
      if (this.deck) this.deck.nextTime = now + 0.06;
      return;
    }

    const key = `${state.kind}:${state.seed}`;
    if (key !== this.key) {
      this.key = key;
      const next = compose(state.seed, state.kind);
      const old = this.deck;
      if (!old) {
        this.deck = this.makeDeck(next, now + 0.06, 0);
      } else {
        const start = this.nextBeat(old, now);
        const fade = state.kind === "boss" ? CROSSFADE.toBoss : CROSSFADE.other;
        old.out.gain.setValueAtTime(1, start);
        old.out.gain.linearRampToValueAtTime(0.0001, start + fade);
        old.endAt = start + fade + 0.1;
        this.fading.push(old);
        // Past the cap, the oldest fading song is let go quickly rather than left to linger.
        while (this.fading.length > MAX_FADING) this.release(this.fading.shift()!, now);
        this.deck = this.makeDeck(next, start, fade);
      }
    }

    // Layers swell quickly and fall away slowly, so a lull does not sound abrupt.
    const want = layerGains(state.scene, state.intensity);
    const decks = this.deck ? [this.deck, ...this.fading] : this.fading;
    for (const d of decks) {
      for (const name of LAYERS) {
        const g = d.layers[name].gain;
        g.setTargetAtTime(want[name], now, want[name] > g.value ? 0.25 : 1.1);
      }
      // After a long gap (a hidden tab), skip ahead rather than play a burst.
      if (d.nextTime < now - 0.3) d.nextTime = now + 0.06;
      this.run(d, Math.min(now + LOOKAHEAD, d.endAt));
    }

    // A faded deck is let go once silent: its nodes are freed with it.
    this.fading = this.fading.filter((d) => {
      if (now < d.endAt) return true;
      d.out.disconnect();
      return false;
    });

    this.stats.key = key;
    this.stats.bpm = this.deck?.song.bpm ?? 0;
    this.stats.scale = this.deck?.song.scaleName ?? "";
    this.stats.loop = this.deck?.loop ?? 0;
    this.stats.decks = decks.length;
  }
}
