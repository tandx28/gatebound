import { BARS, chordNotes, compose, loopPlan, midiToHz, SONG_STEPS, STEPS_PER_BAR, type LoopPlan, type Song } from "./compose";
import { layerGains, LAYERS, type Layer, type MusicState } from "./director";
import type { Mixer } from "./mixer";
import { bossPhase, composeExplore, composePiece, composeSection, pieceSeed, type ArpVoice, type LeadVoice, type Piece, type Section } from "./score";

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
/** Seconds a room must stay calm before the music settles into its exploration bed; a fight returns at once. */
export const CALM_AFTER = 3;
/** Entries kept in the music log (what played, for checks by ear and by tool). */
const LOG_MAX = 200;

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
  /** A gate piece, played section by section; absent for the fixed songs (title, town, boss). */
  piece?: Piece;
  /** Fighting and calm sections played so far, so each next one is new. */
  fights: number;
  calms: number;
  /** Whether the deck is in its calm bed, and whether to move to a new section at the next bar. */
  calm: boolean;
  jump: boolean;
}

export class Music {
  private ctx: AudioContext | null = null;
  private bus: AudioNode | null = null;
  private noise!: AudioBuffer;
  private deck: Deck | null = null;
  private fading: Deck[] = [];
  private key = "";
  private room = -1;
  /** Context time since which the scene has been calm, or 0 while fighting. */
  private calmSince = 0;
  /** Steps scheduled since load, and the current song, for checks. */
  stats = { steps: 0, key: "", bpm: 0, scale: "", loop: 0, decks: 0, role: "", section: 0, voice: "", theme: "" };
  /** What played: each new song or section, with the time, so a session can be read back. */
  log: string[] = [];

  private note(entry: string): void {
    const t = this.ctx ? this.ctx.currentTime.toFixed(1) : "0";
    this.log.push(`${t}s ${entry}`);
    if (this.log.length > LOG_MAX) this.log.shift();
  }

  private cached: Piece | null = null;

  /** The piece for a gate, theme and tier, made once rather than every frame. */
  private pieceFor(gateSeed: number, theme: Piece["theme"], tier: number): Piece {
    const seed = pieceSeed(gateSeed, theme, tier);
    if (!this.cached || this.cached.seed !== seed || this.cached.theme !== theme || this.cached.tier !== tier) this.cached = composePiece(seed, theme, tier);
    return this.cached;
  }

  /** Moves a piece's deck on to its next section: calm or fighting, never the one just heard. */
  private advance(d: Deck): void {
    const piece = d.piece;
    if (!piece) return;
    let next: Section;
    if (d.calm) {
      next = composeExplore(piece, d.calms);
      d.calms += 1;
    } else {
      next = composeSection(piece, d.fights);
      d.fights += 1;
    }
    d.song = next;
    d.step = 0;
    d.jump = false;
    if (d === this.deck) this.note(`section ${next.index} ${next.role} (${piece.theme}, ${piece.voice})`);
  }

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
    return { song, out, layers, step: 0, loop: 0, plan: loopPlan(song, 0), nextTime: start, endAt: Infinity, fights: 0, calms: 0, calm: false, jump: false };
  }

  /** A deck that plays a gate piece, starting on its first section (calm or not). */
  private makePieceDeck(piece: Piece, calm: boolean, start: number, fadeIn: number): Deck {
    const d = this.makeDeck(calm ? composeExplore(piece, 0) : composeSection(piece, 0), start, fadeIn);
    d.piece = piece;
    d.calm = calm;
    if (calm) d.calms = 1;
    else d.fights = 1;
    const first = d.song as Section;
    this.note(`section 0 ${first.role} (${piece.theme}, ${piece.voice})`);
    return d;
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

  /**
   * A shaped note: an oscillator (or two, a few cents apart) through a filter,
   * with an optional vibrato and a filter that swells open then closes, the
   * building block of every lead instrument below.
   */
  private shaped(
    d: Deck,
    layer: Layer,
    note: number,
    t: number,
    dur: number,
    gain: number,
    o: { wave: OscillatorType; attack: number; type?: BiquadFilterType; cutoff: number; q?: number; spread?: number; vibrato?: number; swell?: number },
  ): void {
    const ctx = this.ctx!;
    const filter = ctx.createBiquadFilter();
    const amp = ctx.createGain();
    filter.type = o.type ?? "lowpass";
    filter.Q.value = o.q ?? 0.7;
    if (o.swell) {
      // Brass: the tone opens as the note swells, then darkens as it holds.
      filter.frequency.setValueAtTime(o.cutoff * 0.25, t);
      filter.frequency.exponentialRampToValueAtTime(o.cutoff, t + o.swell);
      filter.frequency.exponentialRampToValueAtTime(o.cutoff * 0.45, t + dur);
    } else filter.frequency.value = o.cutoff;
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain, t + o.attack);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    filter.connect(amp).connect(d.layers[layer]);
    const cents = o.spread ? [-o.spread, o.spread] : [0];
    let lfo: OscillatorNode | null = null;
    let depth: GainNode | null = null;
    if (o.vibrato) {
      // A vibrato that sets in after the attack, as a player's would.
      lfo = ctx.createOscillator();
      depth = ctx.createGain();
      lfo.frequency.value = 5.2;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(o.vibrato, t + Math.min(dur * 0.6, 0.35));
      lfo.connect(depth);
      lfo.start(t);
      lfo.stop(t + dur + 0.03);
    }
    for (const c of cents) {
      const osc = ctx.createOscillator();
      osc.type = o.wave;
      osc.frequency.value = midiToHz(note);
      osc.detune.value = c;
      if (depth) depth.connect(osc.detune);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  /** Struck metal for the bell lead and arpeggio: sine partials at bell ratios, the high ones dying first. */
  private bell(d: Deck, layer: Layer, note: number, t: number, dur: number, gain: number): void {
    const f = midiToHz(note);
    for (const [ratio, level] of [
      [1, 1],
      [2.76, 0.35],
      [5.4, 0.12],
    ]) {
      const ctx = this.ctx!;
      const osc = ctx.createOscillator();
      const amp = ctx.createGain();
      osc.frequency.value = f * ratio;
      amp.gain.setValueAtTime(0.0001, t);
      amp.gain.exponentialRampToValueAtTime(gain * level, t + 0.004);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + dur / Math.sqrt(ratio));
      osc.connect(amp).connect(d.layers[layer]);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }
  }

  /** One note of a lead instrument. Each peaks near the old square lead's 0.12, so levels stay put. */
  private leadVoice(d: Deck, voice: LeadVoice, note: number, t: number, dur: number): void {
    switch (voice) {
      case "bowed":
        return this.shaped(d, "lead", note, t, dur * 1.3, 0.06, { wave: "sawtooth", attack: Math.min(0.09, dur * 0.4), cutoff: 1900, spread: 7, vibrato: 14 });
      case "plucked":
        return this.pluck(d, "lead", note, t, dur * 1.6, 0.15, 3200);
      case "choir":
        return this.shaped(d, "lead", note, t, dur * 1.5, 0.12, { wave: "triangle", attack: Math.min(0.14, dur * 0.5), type: "bandpass", cutoff: 900, q: 0.9, spread: 6, vibrato: 10 });
      case "brass":
        return this.shaped(d, "lead", note, t, dur * 1.2, 0.065, { wave: "sawtooth", attack: 0.04, cutoff: 2600, spread: 5, swell: Math.min(0.12, dur * 0.5) });
      case "bell":
        return this.bell(d, "lead", note, t, dur * 2.2, 0.1);
      case "reed":
        return this.shaped(d, "lead", note, t, dur * 1.1, 0.075, { wave: "square", attack: 0.03, type: "bandpass", cutoff: 1500, q: 0.8, vibrato: 9 });
    }
  }

  private arpVoice(d: Deck, voice: ArpVoice, note: number, t: number, stepDur: number): void {
    if (voice === "pluck") return this.pluck(d, "arp", note, t, stepDur * 3, 0.1, 2400);
    if (voice === "bell") return this.bell(d, "arp", note, t, stepDur * 3, 0.07);
    this.voice(d, "arp", "triangle", note, t, stepDur * 0.9, 0.13, 3200);
  }

  /**
   * One step of a gate piece's section: the pad in its own colour, the bass,
   * the groove's drums bar by bar (rolls in builds, a heartbeat in
   * breakdowns, none in the calm bed), the arpeggio and the lead instrument.
   */
  private pieceStep(d: Deck, sec: Section, t: number, stepDur: number): void {
    const step = d.step;
    const s = step % STEPS_PER_BAR;
    const bar = Math.floor(step / STEPS_PER_BAR);
    const human = () => 1 + (Math.random() - 0.5) * 0.16;

    if (s === 0) {
      const len = stepDur * STEPS_PER_BAR * 1.08;
      for (const n of chordNotes(sec, bar)) {
        if (sec.padVoice === "strings") {
          this.voice(d, "pad", "sawtooth", n, t, len, 0.07, 900, len * 0.3, -7);
          this.voice(d, "pad", "sawtooth", n, t, len, 0.07, 900, len * 0.3, 7);
        } else if (sec.padVoice === "soft") {
          this.voice(d, "pad", "triangle", n, t, len, 0.08, 1400, len * 0.35, -6);
          this.voice(d, "pad", "triangle", n, t, len, 0.07, 1400, len * 0.35, 6);
        } else {
          this.shaped(d, "pad", n, t, len, 0.13, { wave: "sawtooth", attack: len * 0.4, type: "bandpass", cutoff: 750, q: 1.1, spread: 8 });
        }
      }
    }

    const bass = sec.bass[step];
    if (bass !== null) this.voice(d, "bass", "sawtooth", bass, t, stepDur * (sec.slow ? 14 : 1.8), sec.slow ? 0.24 : 0.3, sec.slow ? 300 : 420, sec.slow ? 0.05 : 0.005);

    if (sec.kickBars[bar][s]) this.drum(d, "drums", 150, 42, t, 0.2, 0.9);
    if (sec.tomBars[bar][s]) this.drum(d, "drums", 105, 58, t, 0.3, 0.55);
    if (sec.hatBars[bar][s]) this.hit(d, "drums", "highpass", 7000, t, 0.04, (s % 4 === 2 ? 0.15 : 0.085) * human());
    if (sec.snareBars[bar][s]) {
      if (sec.role === "build" && bar >= 2) {
        // The roll swells to the end of the section.
        this.hit(d, "snare", "bandpass", 1800, t, 0.09, (0.12 + (bar - 2) * 0.08 + (s / STEPS_PER_BAR) * 0.12) * human());
      } else {
        this.hit(d, "snare", "bandpass", 1800, t, 0.14, 0.4 * human());
        this.voice(d, "snare", "triangle", 55, t, 0.08, 0.2, 2000);
      }
    }

    const arp = sec.arp[step];
    if (arp !== null) this.arpVoice(d, sec.arpVoice, arp, t, stepDur);

    const lead = sec.lead[step];
    if (lead !== null) this.leadVoice(d, sec.voice, lead, t, stepDur * (sec.slow ? 6 : sec.role === "build" ? 3.5 : 2.2));
  }

  private scheduleStep(d: Deck, t: number, stepDur: number): void {
    if (d.song.kind === "town") return this.townStep(d, t, stepDur);
    if (d.piece) return this.pieceStep(d, d.song as Section, t, stepDur);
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
      // A piece moves to a new section on a bar line: when asked to, or when this one ends.
      if (d.piece && d.jump && d.step % STEPS_PER_BAR === 0) this.advance(d);
      const stepDur = 60 / d.song.bpm / 4;
      this.scheduleStep(d, d.nextTime, stepDur);
      d.nextTime += stepDur;
      d.step += 1;
      if (d.step >= SONG_STEPS) {
        d.step = 0;
        d.loop += 1;
        d.plan = loopPlan(d.song, d.loop);
        if (d.piece) this.advance(d);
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

    // Calm comes on only after a few quiet seconds, so a gap between waves does not flip sections.
    const quiet = state.scene === "explore";
    if (!quiet) this.calmSince = 0;
    else if (!this.calmSince) this.calmSince = now;
    const calm = quiet && now - this.calmSince >= CALM_AFTER;

    const piece = state.kind === "gate" && state.theme ? this.pieceFor(state.seed, state.theme, state.tier ?? 0) : null;
    const key = piece ? `piece:${piece.seed}` : state.kind === "boss" && state.phase ? `boss:${state.seed}:${state.phase}` : `${state.kind}:${state.seed}`;
    if (key !== this.key) {
      this.key = key;
      this.room = state.room ?? -1;
      const song = state.kind === "boss" && state.phase ? bossPhase(compose(state.seed, "boss"), state.phase) : compose(state.seed, state.kind);
      const old = this.deck;
      const make = (start: number, fade: number) => (piece ? this.makePieceDeck(piece, calm, start, fade) : this.makeDeck(song, start, fade));
      if (piece) this.note(`piece ${piece.theme} tier ${piece.tier}: ${piece.scaleName} ${piece.bpm} bpm, ${piece.voice} lead, ${piece.arpVoice} arp, ${piece.padVoice} pad, ${piece.groove} groove, form ${piece.form.join("-")}`);
      else this.note(`song ${key}: ${song.scaleName} ${song.bpm} bpm`);
      if (!old) {
        this.deck = make(now + 0.06, 0);
      } else {
        const start = this.nextBeat(old, now);
        const fade = state.kind === "boss" ? CROSSFADE.toBoss : CROSSFADE.other;
        old.out.gain.setValueAtTime(1, start);
        old.out.gain.linearRampToValueAtTime(0.0001, start + fade);
        old.endAt = start + fade + 0.1;
        this.fading.push(old);
        // Past the cap, the oldest fading song is let go quickly rather than left to linger.
        while (this.fading.length > MAX_FADING) this.release(this.fading.shift()!, now);
        this.deck = make(start, fade);
      }
    } else if (this.deck?.piece) {
      // Same piece: a new room, or a fight starting or ending, moves on to a new section at the next bar.
      const d = this.deck;
      const room = state.room ?? -1;
      if (room !== this.room) {
        this.room = room;
        d.jump = true;
        this.note(`room ${room}`);
      }
      if (calm !== d.calm) {
        d.calm = calm;
        d.jump = true;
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
    const sec = this.deck?.piece ? (this.deck.song as Section) : null;
    this.stats.role = sec?.role ?? "";
    this.stats.section = sec?.index ?? 0;
    this.stats.voice = sec?.voice ?? "";
    this.stats.theme = this.deck?.piece?.theme ?? "";
  }
}
