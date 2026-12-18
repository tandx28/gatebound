import { pick, seeded } from "../engine/rng";
import { BARS, degreeNote, STEPS_PER_BAR, type Song } from "./compose";

/**
 * Gate music as pieces in sections. Where `compose` writes one four-bar loop,
 * a piece is a seeded composition for one room theme at one rank tier: its
 * own mode, tempo, lead instrument, groove and form (A, B, build, breakdown),
 * plus a calm exploration bed for cleared rooms. A section is four bars in
 * the same `Song` shape the player already knows how to play, so a piece
 * never runs out: section n is worked out from the piece and n alone.
 *
 * Pure, like `compose`: a seed and an index always give the same notes.
 */

/** Which kind of place the music is for: the room themes of rooms.ts. */
export type PieceTheme = "gate" | "hall" | "crypt" | "armoury" | "cavern" | "shrine" | "throne";
export const PIECE_THEMES: PieceTheme[] = ["gate", "hall", "crypt", "armoury", "cavern", "shrine", "throne"];

/**
 * The singing instrument on top. All synthesised in music.ts:
 * bowed (two saws with vibrato, slow bow), plucked (a lute-like string),
 * choir (a vowel-shaped pad voice), brass (a saw whose filter swells open),
 * bell (struck inharmonic partials), reed (a hollow square with vibrato).
 */
export type LeadVoice = "bowed" | "plucked" | "choir" | "brass" | "bell" | "reed";
/** The broken-chord instrument: glassy triangle, plucked string, or small bells. */
export type ArpVoice = "glass" | "pluck" | "bell";
/** The held chords: bright saws, soft triangles, or a hushed choir. */
export type PadVoice = "strings" | "soft" | "choir";
export type Groove = "march" | "drive" | "halftime" | "tribal" | "shuffle" | "sparse" | "dirge" | "gallop";
/** What a section does in the form. "explore" is the calm bed between fights. */
export type Role = "A" | "B" | "build" | "breakdown" | "explore";

export interface Piece {
  seed: number;
  theme: PieceTheme;
  /** 0 for ranks E and D, 1 for C and B, 2 for A and S: higher tiers run faster and darker. */
  tier: number;
  bpm: number;
  root: number;
  scaleName: string;
  scale: number[];
  voice: LeadVoice;
  arpVoice: ArpVoice;
  padVoice: PadVoice;
  groove: Groove;
  /** The order the fighting sections come in, repeated with fresh variations each time round. */
  form: Role[];
  /** The A section's chords, the B section's, and the calm bed's. */
  progA: number[];
  progB: number[];
  progCalm: number[];
  /** The A theme's first bar: a scale degree per eighth note, or null for a rest. */
  motif: (number | null)[];
  /** Which arpeggio shape the piece starts from. */
  shape: number;
}

/** One four-bar section of a piece, playable like any other song. */
export interface Section extends Song {
  role: Role;
  /** Where in the piece's endless run of sections this one is. */
  index: number;
  voice: LeadVoice;
  arpVoice: ArpVoice;
  padVoice: PadVoice;
  /** Drums per bar (four of each), since a build or breakdown changes bar by bar. */
  kickBars: boolean[][];
  snareBars: boolean[][];
  hatBars: boolean[][];
  tomBars: boolean[][];
  /** Bars whose lead is a long held line rather than eighths (the calm bed, breakdowns). */
  slow: boolean;
}

const MODES: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  "harmonic minor": [0, 2, 3, 5, 7, 8, 11],
  "phrygian dominant": [0, 1, 4, 5, 7, 8, 10],
  "melodic minor": [0, 2, 3, 5, 7, 9, 11],
  lydian: [0, 2, 4, 6, 7, 9, 11],
};

interface Style {
  modes: string[];
  /** Tempo range at the lowest tier, in beats a minute. */
  bpm: [number, number];
  voices: LeadVoice[];
  arps: ArpVoice[];
  pads: PadVoice[];
  grooves: Groove[];
}

/**
 * The character of each theme. Crypts are slow and bowed, caverns plucked
 * over hand drums, shrines sung over a half-time pulse, halls marching
 * brass, armouries driving and metallic, the throne room heavy, the gate's
 * own entrance hall a reed over a steady walk.
 */
const STYLES: Record<PieceTheme, Style> = {
  crypt: { modes: ["phrygian", "harmonic minor", "minor"], bpm: [74, 90], voices: ["bowed", "choir", "reed"], arps: ["bell", "glass"], pads: ["choir", "soft"], grooves: ["dirge", "sparse", "halftime"] },
  cavern: { modes: ["dorian", "minor", "phrygian"], bpm: [86, 104], voices: ["plucked", "reed", "bell"], arps: ["pluck", "glass"], pads: ["soft"], grooves: ["tribal", "shuffle", "sparse"] },
  shrine: { modes: ["melodic minor", "dorian", "lydian"], bpm: [78, 94], voices: ["choir", "bell", "bowed"], arps: ["bell", "glass"], pads: ["choir", "soft"], grooves: ["halftime", "sparse", "tribal"] },
  hall: { modes: ["minor", "dorian", "harmonic minor"], bpm: [98, 116], voices: ["brass", "bowed", "reed"], arps: ["glass", "pluck"], pads: ["strings"], grooves: ["march", "drive", "gallop"] },
  armoury: { modes: ["phrygian dominant", "harmonic minor", "phrygian"], bpm: [104, 120], voices: ["brass", "plucked", "bowed"], arps: ["pluck", "glass"], pads: ["strings", "soft"], grooves: ["drive", "gallop", "march"] },
  throne: { modes: ["harmonic minor", "phrygian", "phrygian dominant"], bpm: [90, 106], voices: ["brass", "choir", "bowed"], arps: ["glass", "bell"], pads: ["strings", "choir"], grooves: ["march", "dirge", "halftime"] },
  gate: { modes: ["dorian", "minor", "lydian"], bpm: [92, 108], voices: ["reed", "bowed", "plucked"], arps: ["glass", "pluck"], pads: ["soft", "strings"], grooves: ["drive", "halftime", "shuffle"] },
};

const PROGRESSIONS = [
  [0, 5, 3, 6],
  [0, 3, 4, 0],
  [0, 6, 5, 4],
  [0, 2, 5, 4],
  [0, 5, 6, 4],
  [0, 0, 3, 4],
  [0, 3, 6, 4],
  [0, 1, 0, 4],
];
const CALM_PROGRESSIONS = [
  [0, 3, 0, 5],
  [0, 5, 3, 0],
  [0, 6, 3, 0],
  [0, 2, 3, 0],
];

/** One bar of each groove: kick, snare, hat, low tom. */
const GROOVES: Record<Groove, [string, string, string, string]> = {
  march: ["x.......x.......", "....x.......x...", "x.x.x.x.x.x.x.x.", "................"],
  drive: ["x...x...x...x...", "....x.......x...", "..x...x...x...x.", "................"],
  halftime: ["x.........x.....", "........x.......", "x...x...x...x...", "................"],
  tribal: ["x..x..x...x.....", "................", "....x.......x...", "x.....x...x.x..."],
  shuffle: ["x.....x...x.....", "....x.......x..x", "x..xx..xx..xx..x", "................"],
  sparse: ["x...............", "........x.......", "................", "..........x....."],
  dirge: ["x.......x.......", "................", "x...x...x...x...", "....x.......x..."],
  gallop: ["x..x..x.x..x..x.", "....x.......x...", "x.x.x.x.x.x.x.x.", "................"],
};

/** The fighting sections' orders. Every one opens on A and never plays one role twice running. */
export const FORMS: Role[][] = [
  ["A", "B", "A", "build", "B", "breakdown"],
  ["A", "B", "breakdown", "build", "A", "B"],
  ["A", "build", "B", "A", "breakdown", "B"],
  ["A", "B", "breakdown", "A", "build", "B"],
  ["A", "breakdown", "B", "build", "A", "B"],
];

const ARP_SHAPES = [
  [0, 1, 2, 1],
  [0, 2, 1, 2],
  [0, 1, 2, 3],
  [2, 1, 0, 1],
  [3, 2, 1, 0],
];

const mask = (pattern: string): boolean[] => [...pattern].map((c) => c === "x");
const SILENT_BAR = mask("................");

/** The tier for a rank letter: E, D low; C, B middle; A, S high. */
export function tierOf(rank: string): number {
  const i = "EDCBAS".indexOf(rank);
  return i < 0 ? 0 : Math.min(2, Math.floor(i / 2));
}

/** A piece's seed: the gate's, the theme and the tier mixed, so each of them changes the music. */
export function pieceSeed(gateSeed: number, theme: PieceTheme, tier: number): number {
  return ((Math.imul(gateSeed, 2654435761) ^ ((PIECE_THEMES.indexOf(theme) + 1) * 40503) ^ ((tier + 1) * 9176)) >>> 0) % 1000003;
}

export function composePiece(seed: number, theme: PieceTheme, tier: number): Piece {
  const t = Math.max(0, Math.min(2, Math.floor(tier)));
  const style = STYLES[theme];
  const rng = seeded(seed * 2654435761 + 17);
  // Higher tiers lean on the darkest of the theme's modes.
  const modes = t === 2 && style.modes.length > 1 ? style.modes.slice(0, 2) : style.modes;
  const scaleName = modes[pick(rng, modes.length)];
  const scale = MODES[scaleName];
  const [lo, hi] = style.bpm;
  const bpm = lo + pick(rng, hi - lo + 1) + t * 6;
  const root = 40 + pick(rng, 9);
  const progA = PROGRESSIONS[pick(rng, PROGRESSIONS.length)];
  let progB = PROGRESSIONS[pick(rng, PROGRESSIONS.length)];
  if (progB === progA) progB = PROGRESSIONS[(PROGRESSIONS.indexOf(progA) + 3) % PROGRESSIONS.length];
  const progCalm = CALM_PROGRESSIONS[pick(rng, CALM_PROGRESSIONS.length)];
  // Higher tiers push the groove: the first of the theme's grooves is its steadiest.
  const grooves = style.grooves;
  const groove = grooves[Math.min(grooves.length - 1, pick(rng, grooves.length) + (t === 2 && rng() < 0.5 ? 1 : 0))];

  // The motif: eight eighth notes, walking the scale from a chord tone, with a rest or two.
  const motif: (number | null)[] = [];
  let d = [0, 2, 4][pick(rng, 3)];
  for (let i = 0; i < 8; i++) {
    if (i > 0 && rng() < 0.22) {
      motif.push(null);
      continue;
    }
    if (i > 0) d = Math.max(-2, Math.min(9, d + pick(rng, 5) - 2));
    motif.push(d);
  }

  return {
    seed,
    theme,
    tier: t,
    bpm,
    root,
    scaleName,
    scale,
    voice: style.voices[pick(rng, style.voices.length)],
    arpVoice: style.arps[pick(rng, style.arps.length)],
    padVoice: style.pads[pick(rng, style.pads.length)],
    groove,
    form: FORMS[pick(rng, FORMS.length)],
    progA,
    progB,
    progCalm,
    motif,
    shape: pick(rng, ARP_SHAPES.length),
  };
}

/** The role of fighting section `index`. */
export function roleAt(piece: Piece, index: number): Role {
  const n = piece.form.length;
  return piece.form[((index % n) + n) % n];
}

/**
 * Fighting section `index` of a piece. Two sections in a row always differ:
 * the roles differ within a form, and where the form wraps or a role recurs,
 * the arpeggio shape (which turns with the index) and the seeded variation
 * of the line do.
 */
export function composeSection(piece: Piece, index: number): Section {
  return writeSection(piece, roleAt(piece, index), index);
}

/** Calm section `index`: the exploration bed of a cleared room, no drums. */
export function composeExplore(piece: Piece, index: number): Section {
  return writeSection(piece, "explore", index);
}

function writeSection(piece: Piece, role: Role, index: number): Section {
  const rng = seeded(piece.seed * 7919 + index * 104729 + ROLE_SALT[role]);
  const { root, scale } = piece;
  const chords =
    role === "A" || role === "breakdown" ? piece.progA : role === "B" ? piece.progB : role === "build" ? [piece.progB[0], piece.progB[1], 4, 4] : piece.progCalm;
  const shape = ARP_SHAPES[(piece.shape + index + (role === "explore" ? 2 : 0)) % ARP_SHAPES.length];
  const restChance = role === "explore" ? 0.55 : role === "breakdown" ? 0.3 : role === "B" ? 0.12 : 0.2;
  const arpRest = Array.from({ length: STEPS_PER_BAR }, () => rng() < restChance);
  // B sits higher, the calm bed lower and softer.
  const lift = role === "B" ? 2 : role === "explore" ? -1 : 0;
  // Some A passes drop the lead an octave for warmth.
  const leadOctave = role === "A" && index > 0 && rng() < 0.3 ? 24 : 36;
  const bassPattern = BASS_FOR[piece.groove];

  const bass: (number | null)[] = [];
  const arp: (number | null)[] = [];
  const lead: (number | null)[] = [];
  let walk = piece.motif.find((x) => x !== null) ?? 0;

  for (let bar = 0; bar < BARS; bar++) {
    const chord = chords[bar];
    const tones = [chord, chord + 2, chord + 4, chord + 7];
    for (let s = 0; s < STEPS_PER_BAR; s++) {
      // Bass: the chord root on the groove's pattern; a pedal in builds, whole notes when calm.
      let b: number | null = null;
      if (role === "explore" || role === "breakdown") b = s === 0 ? degreeNote(root, scale, chord) : null;
      else if (role === "build") b = s % 4 === 0 ? degreeNote(root, scale, bar < 2 ? chord : 4) : null;
      else if (bassPattern[s]) b = degreeNote(root, scale, chord + (s % 4 !== 0 && rng() < 0.25 ? 4 : 0));
      bass.push(b);

      arp.push(arpRest[s] ? null : degreeNote(root + 24, scale, tones[shape[s % shape.length]]));

      lead.push(leadNote(piece, role, bar, s, tones, rng, leadOctave, lift, () => walk, (v) => (walk = v)));
    }
  }

  const [k, sn, h, tom] = GROOVES[piece.groove].map(mask);
  const kickBars: boolean[][] = [];
  const snareBars: boolean[][] = [];
  const hatBars: boolean[][] = [];
  const tomBars: boolean[][] = [];
  for (let bar = 0; bar < BARS; bar++) {
    if (role === "explore") {
      kickBars.push(SILENT_BAR);
      snareBars.push(SILENT_BAR);
      hatBars.push(SILENT_BAR);
      tomBars.push(SILENT_BAR);
    } else if (role === "breakdown") {
      // Only a heartbeat kick, and the hats come back in the last bar.
      kickBars.push(mask("x..............."));
      snareBars.push(SILENT_BAR);
      hatBars.push(bar === BARS - 1 ? h : SILENT_BAR);
      tomBars.push(bar >= 2 ? tom : SILENT_BAR);
    } else if (role === "build") {
      // The snare tightens bar by bar: the groove, then eighths, then sixteenths.
      kickBars.push(bar < 3 ? k : mask("x...x...x...x..."));
      snareBars.push(bar === 0 ? sn : bar === 1 ? mask("....x.......x.x.") : bar === 2 ? mask("x.x.x.x.x.x.x.x.") : mask("xxxxxxxxxxxxxxxx"));
      hatBars.push(h);
      tomBars.push(tom);
    } else {
      kickBars.push(k);
      // B plays a little busier: an extra snare pickup at the end of bars two and four.
      snareBars.push(role === "B" && bar % 2 === 1 ? sn.map((x, i) => x || i === 15) : sn);
      hatBars.push(role === "B" ? h.map((x, i) => x || i % 2 === 0) : h);
      tomBars.push(tom);
    }
  }

  return {
    seed: piece.seed,
    kind: "gate",
    bpm: piece.bpm,
    root,
    scaleName: piece.scaleName,
    scale,
    chords,
    bass,
    arp,
    lead,
    kick: kickBars[0],
    snare: snareBars[0],
    hat: hatBars[0],
    toms: tomBars[0],
    role,
    index,
    voice: piece.voice,
    arpVoice: piece.arpVoice,
    padVoice: piece.padVoice,
    kickBars,
    snareBars,
    hatBars,
    tomBars,
    slow: role === "explore" || role === "breakdown",
  };
}

const ROLE_SALT: Record<Role, number> = { A: 1, B: 2, build: 3, breakdown: 4, explore: 5 };

/** Where the bass plays in each groove. */
const BASS_FOR: Record<Groove, boolean[]> = {
  march: mask("x.......x.x....."),
  drive: mask("x.x.x.x.x.x.x.x."),
  halftime: mask("x.........x....."),
  tribal: mask("x..x..x...x....."),
  shuffle: mask("x.....x...x...x."),
  sparse: mask("x.......x......."),
  dirge: mask("x.......x......."),
  gallop: mask("x..x..x.x..x..x."),
};

/** One step of the lead line for a section. */
function leadNote(
  piece: Piece,
  role: Role,
  bar: number,
  s: number,
  tones: number[],
  rng: () => number,
  octave: number,
  lift: number,
  getWalk: () => number,
  setWalk: (v: number) => void,
): number | null {
  const note = (deg: number) => degreeNote(piece.root + octave, piece.scale, Math.max(-3, Math.min(10, deg + lift)));
  if (role === "explore") {
    // Long, sparse notes: a half note or two per bar, chord tones only.
    if (s !== 0 && s !== 8) return null;
    if (s === 8 && rng() < 0.5) return null;
    return note(tones[pick(rng, 3)]);
  }
  if (role === "breakdown") {
    // Silent for two bars, then the motif at half speed.
    if (bar < 2 || s % 4 !== 0) return null;
    const m = piece.motif[((bar - 2) * 4 + s / 4) % piece.motif.length];
    return m === null ? null : note(m);
  }
  if (s % 2 !== 0) return null;
  const i = s / 2;
  if (role === "build") {
    // A climb: one step up the scale each beat, from the bar's chord root.
    if (s % 4 !== 0) return null;
    return note(tones[0] + bar + s / 4);
  }
  if (role === "A") {
    // Bars one and three state the motif; two and four answer it, a little different every pass.
    if (bar === 0 || bar === 2) {
      const m = piece.motif[i];
      if (m === null) return null;
      // Each pass after the first nudges a note or two.
      const nudge = bar === 2 && rng() < 0.3 ? pick(rng, 3) - 1 : 0;
      return note(m + nudge);
    }
    if (bar === BARS - 1 && s >= 12) return s === 12 ? note(tones[0]) : null;
  }
  // Free answer: a walk from a chord tone, eighths with rests.
  if (s === 0) setWalk(tones[pick(rng, 3)]);
  else setWalk(Math.max(-2, Math.min(9, getWalk() + pick(rng, 5) - 2)));
  if (s !== 0 && rng() < 0.28) return null;
  return note(getWalk());
}

/** The musical content of a section, for comparing two: notes and drums, not labels. */
export function sectionNotes(s: Section): string {
  const bits = (xs: boolean[][]) => xs.map((b) => b.map((x) => (x ? 1 : 0)).join("")).join("|");
  return [s.bass.join(","), s.arp.join(","), s.lead.join(","), bits(s.kickBars), bits(s.snareBars), bits(s.hatBars), bits(s.tomBars), s.voice].join("/");
}

/**
 * A boss song as its fight moves on: from the second phase it climbs a
 * semitone and quickens, from the third it climbs again and the hats run in
 * sixteenths. The same song, so the fight keeps its theme while it tightens.
 */
export function bossPhase(song: Song, phase: number): Song {
  const p = Math.max(1, Math.min(3, Math.floor(phase)));
  if (p === 1) return song;
  const up = p === 2 ? 1 : 3;
  const shift = (xs: (number | null)[]) => xs.map((n) => (n === null ? null : n + up));
  return {
    ...song,
    bpm: song.bpm + (p - 1) * 8,
    root: song.root + up,
    bass: shift(song.bass),
    arp: shift(song.arp),
    lead: shift(song.lead),
    hat: p === 3 ? song.hat.map(() => true) : song.hat,
    snare: p === 3 ? song.snare.map((x, i) => x || i === 14 || i === 15) : song.snare,
  };
}
