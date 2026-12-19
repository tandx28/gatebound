/**
 * The training ground and the ultimate showcase's numbers.
 *
 * The training ground is a sealed room of dummies that never fall: a still
 * one, one that walks, and one that throws warned blows to dodge. A meter
 * counts the damage dealt. Nothing is earned or lost in it.
 *
 * The showcase ("See Ultimate") is a staged scene per ultimate (DEMOS): which
 * foes stand where, when the ultimate fires, which foes swing at the hunter and
 * when, and what the closing card says. The blows go through the real
 * `hurtPlayer`, so a card that says "0 damage" is what the game decided.
 *
 * This file holds data and arithmetic only; world.ts spawns and steps.
 */
import { KINDS, PRACTICE, RANK_IDS, ROOM, TRAIN, ULT, MARK, type EnemyKind, type Rank } from "./config";
import type { PowerId } from "./items";
import { floatText, hurtPlayer, sfx, type Enemy, type World } from "./state";

// ---------------------------------------------------------------- the meter

/** Damage dealt, as the training ground's meter shows it. */
export interface Meter {
  /** Seconds since the meter was last reset. */
  clock: number;
  total: number;
  hits: number;
  crits: number;
  biggest: number;
  /** When the first hit since the reset landed (on `clock`); -1 before any. */
  since: number;
  /** Recent hits, for damage per second: when, and how much. */
  log: { t: number; dmg: number }[];
}

export function newMeter(): Meter {
  return { clock: 0, total: 0, hits: 0, crits: 0, biggest: 0, since: -1, log: [] };
}

/** Count one hit. */
export function meterHit(m: Meter, dmg: number, crit: boolean): void {
  if (dmg <= 0) return;
  m.total += dmg;
  m.hits += 1;
  if (crit) m.crits += 1;
  m.biggest = Math.max(m.biggest, dmg);
  if (m.since < 0) m.since = m.clock;
  m.log.push({ t: m.clock, dmg });
}

/** Time passes: hits older than the window drop out of the damage per second. */
export function meterTick(m: Meter, dt: number): void {
  m.clock += dt;
  const old = m.clock - TRAIN.window;
  if (m.log.length > 0 && m.log[0].t < old) m.log = m.log.filter((h) => h.t >= old);
}

/**
 * Damage per second over the last `TRAIN.window` seconds. Until the window
 * has filled it divides by the time since the first hit (at least a second),
 * so a strong opening is not read as a fifth of itself.
 */
export function meterDps(m: Meter): number {
  if (m.since < 0) return 0;
  const recent = m.log.reduce((n, h) => n + h.dmg, 0);
  const span = Math.min(TRAIN.window, Math.max(1, m.clock - m.since));
  return recent / span;
}

/** A whole number with thousands marked: 12480 → "12,480". The same on every machine. */
export function commas(n: number): string {
  const s = String(Math.round(Math.abs(n)));
  const out = s.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return n < 0 ? `-${out}` : out;
}

// ------------------------------------------------------- the training ground

/** Which dummy a figure in the training ground is; drawn over its head. */
export const DUMMY_LABELS = { still: "STILL DUMMY", moving: "MOVING DUMMY", striker: "STRIKING DUMMY" } as const;
export type DummyId = keyof typeof DUMMY_LABELS;
export const DUMMY_IDS: DummyId[] = ["still", "moving", "striker"];

/** The training ground while the hunter is in it. */
export interface Training {
  meter: Meter;
  /** The dummies' rank: how hard the striking dummy hits, and whose health the meter measures against. */
  rank: Rank;
  /** The ultimate's real cooldown, given back on the way out. */
  cd: number;
  /** Potions carried in: drinking here puts them straight back. */
  potions: number;
  /** Seconds to the striking dummy's next blow, and the blow being warned (null when none). */
  attackT: number;
  blow: { x: number; y: number; t: number } | null;
  /** Seconds the striking dummy holds its swing pose. */
  swingT: number;
  /** The moving dummy's place on its oval (radians). */
  path: number;
  /** The striking dummy's blows: how many fell, and how many the hunter got clear of. */
  blows: number;
  dodged: number;
  /** Damage the hunter took here, and their health a step ago (to see it). */
  taken: number;
  lastHp: number;
  /** Health of an ordinary foe of the dummy rank (a Colossus), for "you would fell it in". */
  foeHp: number;
}

export function newTraining(rank: Rank, cd: number, potions: number, hp: number): Training {
  return { meter: newMeter(), rank, cd, potions, attackT: TRAIN.every, blow: null, swingT: 0, path: 0, blows: 0, dodged: 0, taken: 0, lastHp: hp, foeHp: 0 };
}

/** The next dummy rank up, wrapping from S back to E. */
export function nextRank(r: Rank): Rank {
  return RANK_IDS[(RANK_IDS.indexOf(r) + 1) % RANK_IDS.length];
}

/** Where each dummy stands (the moving one's centre). */
export function dummySpot(id: DummyId): { x: number; y: number } {
  const at = id === "still" ? TRAIN.still : id === "striker" ? TRAIN.striker : TRAIN.loop;
  return { x: ROOM.w * at.x, y: ROOM.h * at.y };
}

export function dummyOf(w: World, id: DummyId): Enemy | undefined {
  return w.enemies.find((e) => e.label === DUMMY_LABELS[id]);
}

/** Every dummy back to full health, the meter and the striker's count back to zero. */
export function resetTraining(w: World): void {
  const t = w.training;
  if (!t) return;
  t.meter = newMeter();
  t.blows = 0;
  t.dodged = 0;
  t.taken = 0;
  for (const e of w.enemies) e.hp = e.maxHp;
}

/**
 * One step of the dummies: none falls, none wakes into a real fight; the
 * moving one walks its oval and the striking one warns, then strikes.
 */
export function stepDummies(w: World, dt: number): void {
  const t = w.training;
  if (!t) return;
  const p = w.player;
  meterTick(t.meter, dt);
  if (p.hp < t.lastHp) t.taken += t.lastHp - p.hp;
  t.lastHp = p.hp;
  for (const e of w.enemies) {
    // Filled again long before it could fall: a dummy is never killed.
    if (e.hp < e.maxHp * TRAIN.refill) e.hp = e.maxHp;
    e.guard = 0;
    e.ward = 0;
    if (e.label !== DUMMY_LABELS.striker || t.swingT <= 0) {
      e.state = "recover";
      e.t = 1e6;
    }
  }
  const mover = dummyOf(w, "moving");
  if (mover) {
    t.path += TRAIN.loop.speed * dt;
    const c = dummySpot("moving");
    const nx = c.x + Math.cos(t.path) * TRAIN.loop.rx;
    const ny = c.y + Math.sin(t.path) * TRAIN.loop.ry;
    mover.facing = Math.atan2(ny - mover.y, nx - mover.x);
    mover.x = nx;
    mover.y = ny;
  }
  const striker = dummyOf(w, "striker");
  if (!striker) return;
  striker.facing = Math.atan2(p.y - striker.y, p.x - striker.x);
  if (t.swingT > 0) {
    t.swingT -= dt;
    if (t.swingT <= 0) striker.state = "recover";
  }
  if (t.blow) {
    t.blow.t -= dt;
    if (t.blow.t > 0) return;
    // The zone has gone off by now: a blow that landed has just made the hunter flinch
    // (blows are seconds apart, so the flinch is this one's).
    const clear = w.player.hurtFlash <= 0;
    t.blows += 1;
    if (clear) {
      t.dodged += 1;
      floatText(w, p.x, p.y - 30, "DODGED", "#9fe8c0");
    }
    t.blow = null;
    striker.state = "attack";
    striker.t = 1e6;
    t.swingT = PRACTICE.swing;
    return;
  }
  // Only a hunter who has come to it is struck: the other dummies are left in peace.
  if (Math.hypot(p.x - striker.x, p.y - striker.y) > TRAIN.reach) {
    t.attackT = Math.max(t.attackT, TRAIN.warn);
    return;
  }
  t.attackT -= dt;
  if (t.attackT > 0) return;
  t.attackT = TRAIN.every;
  // A ring under the hunter, warned for a full second before it goes off.
  w.zones.push({ x: p.x, y: p.y, radius: TRAIN.radius, t: TRAIN.warn, total: TRAIN.warn, damage: Math.max(1, Math.round(striker.dmg * TRAIN.hit)), owner: striker });
  // Resolved a step after the zone itself goes off, once the damage has been seen.
  t.blow = { x: p.x, y: p.y, t: TRAIN.warn + 2 / 60 };
  striker.state = "windup";
  striker.t = 1e6;
}

/**
 * The hook damageEnemy calls after every blow that hurt an enemy: the
 * training meter and the showcase's tally both count from here. A dummy
 * that would fall is filled again at once.
 */
export function noteHit(w: World, e: Enemy, dmg: number, crit: boolean): void {
  if (w.training) {
    meterHit(w.training.meter, dmg, crit);
    if (e.hp <= 0) e.hp = e.maxHp;
  }
  const pr = w.practice;
  if (!pr || dmg <= 0) return;
  const s = pr.stats;
  s.damage += dmg;
  s.hits += 1;
  if (crit) s.crits += 1;
  s.biggest = Math.max(s.biggest, dmg);
  if (!s.struck.includes(e)) s.struck.push(e);
  if (pr.fires > 0) s.perFire[pr.fires - 1] = (s.perFire[pr.fires - 1] ?? 0) + dmg;
  if (e.hp <= 0) e.hp = e.maxHp;
}

// ------------------------------------------------------------ the showcase

/** What the showcase measured, for the live counter and the closing card. */
export interface DemoStats {
  damage: number;
  hits: number;
  crits: number;
  biggest: number;
  /** Every foe hurt at least once. */
  struck: Enemy[];
  /** Foes in the scene. */
  foes: number;
  /** Damage dealt after each use of the ultimate (Breakwater is used twice). */
  perFire: number[];
  /** Blows foes swung at the hunter, the damage they carried, and what got through. */
  blows: number;
  carried: number;
  landed: number;
  /** Blows a stun cut short before they fell. */
  held: number;
  /** Health, mana and flask sips the ultimate gave back. */
  healed: number;
  mana: number;
  flaskFrom: number;
  flaskTo: number;
  /** Foes stunned, guard points shattered, seconds a boss was held back, foes thrown, foes marked. */
  stunned: number;
  guards: number;
  bossHeld: number;
  thrown: number;
  marked: number;
  /** Echoes risen. */
  echoes: number;
  /** Test blows on a foe before and after the ultimate (Favour Called's mark). */
  probes: number[];
}

export function newStats(): DemoStats {
  return {
    damage: 0, hits: 0, crits: 0, biggest: 0, struck: [], foes: 0, perFire: [],
    blows: 0, carried: 0, landed: 0, held: 0, healed: 0, mana: 0, flaskFrom: 0, flaskTo: 0,
    stunned: 0, guards: 0, bossHeld: 0, thrown: 0, marked: 0, echoes: 0, probes: [],
  };
}

/**
 * The ultimate showcase in progress. `age` is seconds since it began; the
 * plan (DEMOS) says what happens when. `card` is the closing card's lines
 * once the scene is over, and `cardT` how long it has left.
 */
export interface Practice {
  power: PowerId;
  /** The real cooldown and flask sips, given back afterwards. */
  cd: number;
  flask: number;
  /** Whether the ultimate has been used (the first time), and how many times. */
  fired: boolean;
  fires: number;
  age: number;
  /** Strikes (by index in the plan) already warned, and already landed. */
  warned: number;
  struck: number;
  /** Probes (by index) already made. */
  probed: number;
  /** Foes holding a swing pose, and until when (age). */
  swings: { e: Enemy; until: number }[];
  /** Foes closing in to strike: where they are going, and by when (age). */
  closing: { e: Enemy; x: number; y: number; by: number }[];
  stats: DemoStats;
  card: string[] | null;
  cardT: number;
}

export function newPractice(power: PowerId, cd: number, flask: number): Practice {
  return { power, cd, flask, fired: false, fires: 0, age: 0, warned: 0, struck: 0, probed: 0, swings: [], closing: [], stats: newStats(), card: null, cardT: 0 };
}

export interface DemoFoe {
  kind: EnemyKind;
  x: number;
  y: number;
}

/** One ultimate's scene. Times are seconds from the start. */
export interface DemoPlan {
  hunter: { x: number; y: number; aimX: number; aimY: number };
  foes: DemoFoe[];
  /** When the ultimate is used, and the hunter's health share just before (Breakwater). */
  fires: { at: number; hp?: number }[];
  /** Blows at the hunter: when they land and which foe swings. `stun` ones are cut short by a stun. */
  strikes: { at: number; foe: number; stun?: boolean }[];
  /** The hunter starts hurt, drained and with an empty flask (Favour Called). */
  hurt?: { hp: number };
  /** Test blows on foe 0 at these times. */
  probes?: number[];
  /**
   * The scene's own shield is off from the first use to `end`: only the
   * ultimate stands between the hunter and the blows.
   */
  bare?: boolean;
  /** Foes keep their guards (Broken Seals). */
  guards?: boolean;
  /** When the scene ends and the card shows. */
  end: number;
  captions: { at: number; text: string }[];
  card: (s: DemoStats) => string[];
}

const CX = ROOM.w / 2;
const CY = ROOM.h / 2;

/** Foes in a ring round the middle, the first at angle `a0`. */
function ring(kinds: EnemyKind[], r: number, a0 = 0): DemoFoe[] {
  return kinds.map((kind, i) => {
    const a = a0 + (i / kinds.length) * Math.PI * 2;
    return { kind, x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r * 0.75 };
  });
}

const MIDDLE = { x: CX, y: CY, aimX: CX + 300, aimY: CY };

function every(from: number, to: number, gap: number, foes: number[]): { at: number; foe: number }[] {
  const out: { at: number; foe: number }[] = [];
  for (let at = from, i = 0; at <= to + 1e-9; at += gap, i++) out.push({ at, foe: foes[i % foes.length] });
  return out;
}

const pct = (k: number): string => `${Math.round(k * 100)}%`;
const blowsLine = (s: DemoStats): string =>
  `${s.blows} blow${s.blows === 1 ? "" : "s"} carrying ${commas(s.carried)} damage struck the hunter: ${commas(s.landed)} got through.`;

export const DEMOS: Record<PowerId, DemoPlan> = {
  ashen_wake: {
    hunter: MIDDLE,
    foes: ring(["knight", "colossus", "charger", "warden", "knight", "colossus"], 150),
    fires: [{ at: PRACTICE.lead }],
    // Inside the cuts' 1.1 s of untouchability.
    strikes: [
      { at: PRACTICE.lead + 0.25, foe: 3 },
      { at: PRACTICE.lead + 0.55, foe: 0 },
      { at: PRACTICE.lead + 0.85, foe: 1 },
    ],
    bare: true,
    end: 4,
    captions: [
      { at: 0, text: "Six foes close in, a boss among them." },
      { at: PRACTICE.lead, text: "Five burning cuts sweep through them." },
      { at: PRACTICE.lead + 0.3, text: "They strike while the cuts fall: nothing touches you." },
    ],
    card: (s) => [
      `${ULT.ashen.slashes} cuts, ${commas(s.damage)} damage across ${s.struck.length} foes.`,
      `Biggest single hit: ${commas(s.biggest)}.`,
      blowsLine(s),
    ],
  },
  twin_fang: {
    hunter: MIDDLE,
    foes: [...ring(["colossus", "knight", "charger", "knight"], 150, Math.PI / 4), { kind: "colossus", x: CX - 470, y: CY }, { kind: "charger", x: CX + 470, y: CY }],
    fires: [{ at: PRACTICE.lead }],
    strikes: [],
    end: 3.4,
    captions: [
      { at: 0, text: `Four foes within reach (${ULT.twin.reach}), two beyond it.` },
      { at: PRACTICE.lead, text: `${ULT.twin.strikes} strikes fall on the foes in reach, one after another.` },
    ],
    card: (s) => [
      `${s.hits} strikes, ${commas(s.damage)} damage on ${s.struck.length} foes in reach.`,
      `Foes beyond reach untouched: ${s.foes - s.struck.length}.`,
      `Biggest single hit: ${commas(s.biggest)}.`,
    ],
  },
  trials_end: {
    hunter: { x: 150, y: CY, aimX: ROOM.w, aimY: CY },
    foes: [
      ...[360, 480, 600, 720, 840, 960, 1080, 1200].map((x, i) => ({ kind: (i % 3 === 0 ? "colossus" : i % 3 === 1 ? "knight" : "charger") as EnemyKind, x, y: CY + (i % 2 === 0 ? -18 : 18) })),
      { kind: "colossus", x: 700, y: 170 },
      { kind: "knight", x: 900, y: 740 },
    ],
    fires: [{ at: PRACTICE.lead }],
    strikes: [],
    end: 3.2,
    captions: [
      { at: 0, text: "Eight foes in a line across the room; two stand aside." },
      { at: PRACTICE.lead, text: "One line of light, the length of the room." },
    ],
    card: (s) => [
      `One line: ${commas(s.damage)} damage through ${s.struck.length} foes.`,
      `Foes off the line untouched: ${s.foes - s.struck.length}.`,
      `Each foe on the line took about ${commas(s.damage / Math.max(1, s.struck.length))}.`,
    ],
  },
  hollow_crown: {
    hunter: MIDDLE,
    foes: ring(["colossus", "colossus", "colossus", "colossus"], 250, Math.PI / 4),
    fires: [{ at: PRACTICE.lead }],
    strikes: [],
    end: 7.6,
    captions: [
      { at: 0, text: "Four foes. The hunter does not lift a blade." },
      { at: PRACTICE.lead, text: `Every echo rises to fight for ${ULT.crown.time} s.` },
      { at: PRACTICE.lead + 2, text: "All the damage you see is the echoes'." },
    ],
    card: (s) => [
      `${s.echoes} echoes rose for ${ULT.crown.time} s.`,
      `In ${(7.6 - PRACTICE.lead).toFixed(1)} s they dealt ${commas(s.damage)} damage in ${s.hits} blows.`,
      `About ${commas(s.damage / (7.6 - PRACTICE.lead))} damage a second, with no blow from you.`,
    ],
  },
  seal_breaker: {
    hunter: MIDDLE,
    foes: [...ring(["knight", "charger", "knight", "charger", "knight"], 150, Math.PI / 2), { kind: "warden", x: CX, y: CY - 200 }],
    fires: [{ at: PRACTICE.lead }],
    // They wind up before the seals break; the stun cuts every swing short.
    strikes: [0, 1, 2, 3, 4].map((foe) => ({ at: PRACTICE.lead + 0.5, foe, stun: true })),
    guards: true,
    end: 4.2,
    captions: [
      { at: 0, text: "Guarded knights wind up; a boss waits behind them." },
      { at: PRACTICE.lead, text: "Every guard shatters; every foe is stunned." },
      { at: PRACTICE.lead + 0.6, text: "Their blows never fall. The boss's next move is held back." },
    ],
    card: (s) => [
      `Guards shattered: ${commas(s.guards)} guard points gone at once.`,
      `${s.stunned} foes stunned ${ULT.seal.stun} s; ${s.held} of ${s.held + s.blows} swings cut short.`,
      `The boss's next move held back ${s.bossHeld} s.`,
    ],
  },
  untouched_mantle: {
    hunter: MIDDLE,
    foes: [...ring(["colossus", "knight", "charger", "knight"], 120, Math.PI / 4), { kind: "warden", x: CX + 160, y: CY - 40 }],
    fires: [{ at: PRACTICE.lead }],
    strikes: every(PRACTICE.lead + 0.35, PRACTICE.lead + ULT.mantle.time - 0.4, 0.42, [4, 0, 4, 1, 4, 2, 4, 3]),
    bare: true,
    end: PRACTICE.lead + ULT.mantle.time + 0.2,
    captions: [
      { at: 0, text: "Four foes and a boss, close enough to strike." },
      { at: PRACTICE.lead, text: `${ULT.mantle.time} s of no damage at all; the foes near you are thrown back.` },
      { at: PRACTICE.lead + 0.6, text: "Monsters and the boss strike again and again: all blocked." },
    ],
    card: (s) => [blowsLine(s), `Health lost: ${commas(s.landed)}.`, `Foes thrown back: ${s.thrown}.`],
  },
  breakwater: {
    hunter: MIDDLE,
    foes: ring(["colossus", "knight", "charger", "colossus", "knight", "charger"], 230),
    fires: [{ at: PRACTICE.lead }, { at: 3.6, hp: 0.2 }],
    strikes: [],
    end: 5.2,
    captions: [
      { at: 0, text: "First at full health." },
      { at: PRACTICE.lead, text: "The wave hits every foe in the room." },
      { at: 2.6, text: "Again at 20% health: the lower your health, the harder." },
    ],
    card: (s) => {
      const a = s.perFire[0] ?? 0;
      const b = s.perFire[1] ?? 0;
      return [
        `At full health: ${commas(a)} damage across ${s.foes} foes.`,
        `At 20% health: ${commas(b)} damage${a > 0 ? `, ${(b / a).toFixed(1)} times as much` : ""}.`,
        "Beware: under 30% health, Breakwater's wearer heals no more.",
      ];
    },
  },
  ledgers_favour: {
    hunter: MIDDLE,
    foes: ring(["colossus", "knight", "charger", "colossus", "knight", "charger"], 200),
    fires: [{ at: PRACTICE.lead }],
    strikes: [],
    hurt: { hp: 0.25 },
    probes: [0.6, 2.3],
    end: 3.6,
    captions: [
      { at: 0, text: "Hurt, drained, flask empty. A test blow first." },
      { at: PRACTICE.lead, text: "Full health, mana and flask; every foe marked." },
      { at: 2.2, text: `The same blow on a marked foe: ${MARK.vulnerable} times the damage.` },
    ],
    card: (s) => [
      `Health +${commas(s.healed)}, mana +${commas(s.mana)}, flask ${s.flaskFrom} to ${s.flaskTo} sips.`,
      `${s.marked} foes marked for ${ULT.favour.mark} s: they take ${pct(MARK.vulnerable - 1)} more damage.`,
      s.probes.length >= 2 ? `The same blow: ${commas(s.probes[0])} before, ${commas(s.probes[1])} after.` : "",
    ].filter((l) => l !== ""),
  },
  blank_quill: {
    hunter: MIDDLE,
    foes: [
      ...ring(["colossus", "knight", "charger", "knight", "colossus", "charger"], 200),
      ...ring(["knight", "charger", "colossus", "knight"], 430, Math.PI / 4),
      { kind: "warden", x: CX, y: CY - 330 },
    ],
    fires: [{ at: PRACTICE.lead }],
    strikes: [],
    end: 3.8,
    captions: [
      { at: 0, text: "Ten foes and a boss, near and far." },
      { at: PRACTICE.lead, text: "A moment's silence, then every foe in the room is struck out." },
    ],
    card: (s) => [
      `Foes struck: ${s.struck.length} of ${s.foes}, wherever they stood.`,
      `${commas(s.damage)} damage; biggest single hit ${commas(s.biggest)}.`,
    ],
  },
};

/** The caption showing at this point of the scene. */
export function captionAt(plan: DemoPlan, age: number): string {
  let text = "";
  for (const c of plan.captions) if (age >= c.at) text = c.text;
  return text;
}

/** The blow a foe carries at the hunter: its own hit, the rank's scaling already in it. */
export function blowOf(e: Enemy): number {
  return Math.max(1, Math.round(e.dmg));
}

/**
 * One blow at the hunter in the showcase, through the real hurtPlayer: what
 * it carried and what got through are both counted. A swing that a stun cut
 * short is counted as held instead.
 */
export function demoStrike(w: World, e: Enemy, stun: boolean): void {
  const pr = w.practice;
  if (!pr) return;
  const s = pr.stats;
  const p = w.player;
  if (stun && e.state !== "windup") {
    s.held += 1;
    // Below the foe: its STUNNED is already above it.
    floatText(w, e.x, e.y + 40, "SWING CUT", "#ffd84a");
    return;
  }
  e.state = "attack";
  e.t = 1e6;
  pr.swings.push({ e, until: pr.age + PRACTICE.swing });
  const blow = blowOf(e);
  const before = p.hp;
  s.blows += 1;
  s.carried += blow;
  const landed = hurtPlayer(w, blow);
  s.landed += Math.max(0, before - p.hp);
  if (!landed) {
    floatText(w, p.x, p.y + 28, `0  BLOCKED (${commas(blow)})`, "#7fd8ff", true);
    sfx(w, "block");
  }
}

/** Whether a kind is a boss: the showcase never stuns, throws or knocks those. */
export const isBoss = (kind: EnemyKind): boolean => KINDS[kind].boss;
