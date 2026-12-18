/**
 * Daily bounties, Ledger Marks and the play streak: the reasons to come back
 * tomorrow. This file starts as the shared contract (types) between the
 * rules, the HUD's quest tracker and the save; the rules fill it in.
 *
 * A bounty's objective is put together from parts: a verb (slay, clear,
 * survive, collect, reach, defeat), a target (a kind, a rank, a kind of gate,
 * a tower floor, a room count) and often a twist ("without dashing"). The
 * parts are drawn by a generator seeded from the date, never from `w.rng`, so
 * everyone has the same board on the same day and the game's dice are never
 * touched. Each part is offered only when the hunter can do it today.
 */
import { pick, seeded } from "../engine/rng";
import { BOUNTY, KINDS, RANK_IDS, RANKS, STREAK, TOWER, type EnemyKind, type Rank } from "./config";
import { has, itemDef, WEAPONS, type WeaponType } from "./items";
import { sfx, type Enemy, type GateKind, type Profile, type World } from "./state";

/** One task on the notice board. Generated from the day, so everyone gets the same set. */
export interface Bounty {
  /** Stable id within its day, e.g. "2026-12-16:0". */
  id: string;
  /** What the board and the tracker say, e.g. "Slay 40 swarmers without drinking". */
  text: string;
  /** How much is needed, and how much is done. */
  goal: number;
  have: number;
  reward: { gold: number; xp: number; marks: number };
  /** True once claimed at the notice board. */
  claimed: boolean;
  /** "daily" (three a day) or "weekly" (one chained contract a week). */
  span: "daily" | "weekly";
  /** What counts toward it. Absent only in a save from before objectives existed: such a bounty is dropped. */
  obj?: Objective;
  /** A weekly step's line from the citizen who asked, shown under its text. */
  note?: string;
  /** A weekly step's place in its chain (0 to 2): it counts only once the step before is claimed. */
  step?: number;
}

/** Days in a row with at least one bounty claimed; the bonus caps at 7. */
export interface Streak {
  /** The last day (w.today, "YYYY-MM-DD") a bounty was claimed; "" if never. */
  day: string;
  count: number;
}

// ---------------------------------------------------------------- calendar

/** The calendar date of a day number (days since 1970-01-01), as "YYYY-MM-DD". No Date object: plain arithmetic. */
export function dateKey(day: number): string {
  // Howard Hinnant's days-to-civil algorithm.
  const z = Math.floor(day) + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** The Monday that starts the week of a day number (1970-01-01 was a Thursday). */
export function weekStart(day: number): number {
  return day - ((((day + 3) % 7) + 7) % 7);
}

/** A number from a string (FNV-1a), to seed a generator from a date. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A generator for a named stream of a date: the same words give the same numbers on every machine. */
export function dayRng(key: string, stream: string): () => number {
  return seeded(hash(`${stream}|${key}`));
}

// ---------------------------------------------------------------- objectives

export type Verb = "slay" | "clear" | "survive" | "collect" | "reach" | "defeat";
export const VERBS: Verb[] = ["slay", "clear", "survive", "collect", "reach", "defeat"];

export type TwistId = "nopotion" | "nodash" | "fast" | "skills" | "heat" | "echo" | "weapon" | "unhit";
export const TWIST_IDS: TwistId[] = ["nopotion", "nodash", "fast", "skills", "heat", "echo", "weapon", "unhit"];

/** What a bounty counts: a shape (verb and kind of target), its target, and a twist. */
export interface Objective {
  shape: ShapeId;
  /** An enemy kind, a rank, or "" when the shape needs none. */
  target: string;
  twist: TwistId | null;
  /** The twist's own value: seconds for "fast", a weapon type for "weapon"; "" otherwise. */
  arg: string;
}

/** What the hunter has open today, so every bounty offered can be done. */
export interface Fit {
  rank: Rank;
  /** Index of the rank in RANK_IDS. */
  ri: number;
  tower: boolean;
  caller: boolean;
  keys: boolean;
  heat: boolean;
  weapons: WeaponType[];
}

export function fitOf(pr: Profile): Fit {
  const ri = RANK_IDS.indexOf(pr.hunterRank);
  const weapons = new Set<WeaponType>();
  for (const owned of [...Object.values(pr.equipped), ...pr.inventory]) {
    const t = owned ? itemDef(owned)?.weapon : undefined;
    if (t) weapons.add(t);
  }
  return {
    rank: pr.hunterRank,
    ri,
    tower: ri >= RANK_IDS.indexOf(TOWER.openRank),
    caller: pr.classUnlocked && pr.cls === "echo" && pr.echoes.some((e) => e.active),
    keys: pr.keys > 0,
    // Heat is offered once the hunter has a few gates behind them; see `gateHeat`.
    heat: pr.gatesCleared >= HEAT_AFTER,
    weapons: [...weapons].sort(),
  };
}

/** Gates cleared before heat twists appear on the board. */
const HEAT_AFTER = 5;

/** Ranks a target may come from: the hunter's own and the one below. */
const nearRanks = (f: Fit): Rank[] => RANK_IDS.slice(Math.max(0, f.ri - 1), f.ri + 1);
/** A number that grows with the hunter's rank, rounded. */
const byRank = (f: Fit, base: number, per: number) => Math.round(base + per * f.ri);

export type ShapeId =
  | "slay_any"
  | "slay_kind"
  | "slay_rank"
  | "clear_rooms"
  | "clear_gates"
  | "clear_key"
  | "clear_sealed"
  | "survive"
  | "collect_gold"
  | "collect_items"
  | "reach_tower"
  | "reach_clock"
  | "reach_deep"
  | "defeat_any"
  | "defeat_kind";

/** Where a twist is judged: since entering the room, or since entering the gate. */
type Scope = "room" | "gate";

interface Shape {
  verb: Verb;
  scope: Scope;
  open: (f: Fit) => boolean;
  /** The target and the goal before a twist eases it. */
  make: (f: Fit, rng: () => number) => { target: string; goal: number };
  twists: TwistId[];
  /** The bounty's words, before the twist. */
  text: (target: string, goal: number) => string;
  /** Seconds allowed for the "fast" twist. */
  fast?: (f: Fit) => number;
  /** Progress is the best single value (a floor reached), not a running count. */
  absolute?: boolean;
  /** Difficulty of the shape itself: scales the reward. */
  weight: number;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const kindName = (k: string) => (has(KINDS, k) ? KINDS[k as EnemyKind].name : k);

const FIGHT: TwistId[] = ["nopotion", "nodash", "skills", "heat", "echo", "weapon", "unhit"];

export const SHAPES: Record<ShapeId, Shape> = {
  slay_any: {
    verb: "slay",
    scope: "room",
    open: () => true,
    make: (f, rng) => ({ target: "", goal: byRank(f, 25, 5) + 5 * pick(rng, 4) }),
    twists: FIGHT,
    text: (_, n) => `Slay ${plural(n, "enemy", "enemies")}`,
    weight: 1,
  },
  slay_kind: {
    verb: "slay",
    scope: "room",
    open: () => true,
    make: (f, rng) => {
      const kinds = [...new Set(nearRanks(f).flatMap((r) => RANKS[r].kinds))].filter((k) => k !== "totem" || f.ri >= 4);
      return { target: kinds[pick(rng, kinds.length)], goal: 8 + 2 * pick(rng, 5) };
    },
    twists: FIGHT,
    text: (k, n) => `Slay ${n} ${kindName(k)}${n === 1 ? "" : "s"}`,
    weight: 1,
  },
  slay_rank: {
    verb: "slay",
    scope: "room",
    open: (f) => f.ri >= 1,
    make: (f, rng) => ({ target: f.rank, goal: 20 + 5 * pick(rng, 4) }),
    twists: FIGHT,
    text: (r, n) => `Slay ${n} enemies in Rank ${r} gates or higher`,
    weight: 1.2,
  },
  clear_rooms: {
    verb: "clear",
    scope: "room",
    open: () => true,
    make: (f, rng) => ({ target: "", goal: 6 + pick(rng, 6) + f.ri }),
    twists: ["nopotion", "nodash", "fast", "skills", "heat", "echo", "weapon", "unhit"],
    text: (_, n) => `Clear ${plural(n, "room")}`,
    fast: (f) => 30 + 4 * f.ri,
    weight: 1,
  },
  clear_gates: {
    verb: "clear",
    scope: "gate",
    open: () => true,
    make: (f, rng) => ({ target: f.rank, goal: 1 + pick(rng, 2) }),
    twists: ["nopotion", "fast", "heat", "echo", "weapon"],
    text: (r, n) => `Clear ${n === 1 ? "a" : n} Rank ${r}+ gate${n === 1 ? "" : "s"}`,
    fast: (f) => 60 * (4 + f.ri),
    weight: 1.4,
  },
  clear_key: {
    verb: "clear",
    scope: "gate",
    open: (f) => f.keys,
    make: () => ({ target: "", goal: 1 }),
    twists: ["nopotion", "nodash", "weapon"],
    text: () => "Clear a key dungeon",
    weight: 1.2,
  },
  clear_sealed: {
    verb: "clear",
    scope: "gate",
    open: (f) => f.ri >= 1,
    make: () => ({ target: "", goal: 1 }),
    twists: ["echo", "weapon"],
    text: () => "Clear a sealed gate",
    weight: 2,
  },
  survive: {
    verb: "survive",
    scope: "gate",
    open: () => true,
    make: (f, rng) => ({ target: "", goal: 60 * (4 + pick(rng, 4) + Math.floor(f.ri / 2)) }),
    twists: ["nopotion", "heat", "echo", "weapon"],
    text: (_, s) => `Fight for ${Math.round(s / 60)} minutes inside gates`,
    weight: 1,
  },
  collect_gold: {
    verb: "collect",
    scope: "gate",
    open: () => true,
    make: (f, rng) => ({ target: "", goal: Math.round((150 + 50 * pick(rng, 4)) * RANKS[f.rank].xpMult) }),
    twists: ["nopotion", "heat", "weapon"],
    text: (_, n) => `Carry ${n} gold out of gates`,
    weight: 1,
  },
  collect_items: {
    verb: "collect",
    scope: "gate",
    open: () => true,
    make: (_, rng) => ({ target: "", goal: 2 + pick(rng, 3) }),
    twists: ["nopotion", "heat"],
    text: (_, n) => `Bring back ${plural(n, "item")} from gates`,
    weight: 1.2,
  },
  reach_tower: {
    verb: "reach",
    scope: "gate",
    open: (f) => f.tower,
    make: (f, rng) => ({ target: "", goal: 4 + 2 * pick(rng, 3) + 2 * Math.max(0, f.ri - 2) }),
    twists: ["nopotion", "weapon", "echo"],
    text: (_, n) => `Reach floor ${n} of the tower`,
    absolute: true,
    weight: 1.3,
  },
  reach_clock: {
    verb: "reach",
    scope: "gate",
    open: (f) => f.tower,
    make: (f, rng) => ({ target: "", goal: 3 + pick(rng, 3) + Math.max(0, f.ri - 2) }),
    twists: ["nopotion", "weapon"],
    text: (_, n) => `Reach floor ${n} in a time trial`,
    absolute: true,
    weight: 1.3,
  },
  reach_deep: {
    verb: "reach",
    scope: "gate",
    open: () => true,
    make: (f) => ({ target: "", goal: RANKS[f.rank].rooms - 2 }),
    twists: ["nopotion", "nodash", "skills", "weapon", "echo"],
    text: (_, n) => `Clear ${n} rooms in a single gate`,
    absolute: true,
    weight: 1.2,
  },
  defeat_any: {
    verb: "defeat",
    scope: "room",
    open: () => true,
    make: (_, rng) => ({ target: "", goal: 1 + pick(rng, 3) }),
    twists: ["nopotion", "nodash", "fast", "skills", "heat", "echo", "weapon", "unhit"],
    text: (_, n) => `Defeat ${n === 1 ? "a gate boss" : `${n} gate bosses`}`,
    fast: (f) => 50 + 15 * f.ri,
    weight: 1.4,
  },
  defeat_kind: {
    verb: "defeat",
    scope: "room",
    open: () => true,
    make: (f, rng) => {
      const bosses = nearRanks(f).map((r) => RANKS[r].boss);
      return { target: bosses[pick(rng, bosses.length)], goal: 1 };
    },
    twists: ["nopotion", "nodash", "fast", "skills", "heat", "echo", "weapon", "unhit"],
    text: (k) => `Defeat ${kindName(k)}`,
    fast: (f) => 50 + 15 * f.ri,
    weight: 1.6,
  },
};
export const SHAPE_IDS = Object.keys(SHAPES) as ShapeId[];

interface TwistDef {
  open: (f: Fit) => boolean;
  /** How much the goal shrinks under the twist (and how much the pay grows). */
  ease: number;
  text: (arg: string, scope: Scope, shape: ShapeId) => string;
}

export const TWISTS: Record<TwistId, TwistDef> = {
  nopotion: { open: () => true, ease: 0.8, text: (_, s) => (s === "room" ? "without drinking a potion in that gate" : "without drinking a potion") },
  nodash: { open: () => true, ease: 0.7, text: (_, s) => (s === "room" ? "without dashing in the room" : "without dashing") },
  fast: {
    open: () => true,
    ease: 0.6,
    text: (arg, _, shape) => {
      const s = Number(arg);
      const time = s >= 120 ? `${Math.round(s / 60)} minutes` : `${s} seconds`;
      return shape === "clear_rooms" ? `each in under ${time}` : shape === "clear_gates" ? `in under ${time}` : `within ${time} of entering its room`;
    },
  },
  skills: { open: () => true, ease: 0.5, text: (_, s) => (s === "room" ? "with skills only (no basic attacks in the room)" : "with skills only") },
  heat: { open: (f) => f.heat, ease: 0.7, text: () => "at heat 1 or more" },
  echo: { open: (f) => f.caller, ease: 0.8, text: () => "while an echo fights beside you" },
  weapon: { open: (f) => f.weapons.length > 0, ease: 0.8, text: (arg) => `with a ${has(WEAPONS, arg) ? WEAPONS[arg as WeaponType].name.toLowerCase() : arg} in hand` },
  unhit: { open: () => true, ease: 0.5, text: (_, s) => (s === "room" ? "without being hit in the room" : "without being hit") },
};

/** The words of an objective with its goal. */
export function objectiveText(obj: Objective, goal: number): string {
  const shape = SHAPES[obj.shape];
  const base = shape.text(obj.target, goal);
  return obj.twist ? `${base} ${TWISTS[obj.twist].text(obj.arg, shape.scope, obj.shape)}` : base;
}

/** A shape and twist as one label: two bounties with the same label read the same. */
export function shapeOf(obj: Objective): string {
  return `${obj.shape}/${obj.target}/${obj.twist ?? "-"}`;
}

/** Draw one objective of a verb from the parts open to this hunter. Null if the verb has nothing open. */
function draw(f: Fit, rng: () => number, verb: Verb, twistChance: number, avoid: TwistId[], scale: number): { obj: Objective; goal: number; weight: number } | null {
  const shapes = SHAPE_IDS.filter((id) => SHAPES[id].verb === verb && SHAPES[id].open(f));
  if (shapes.length === 0) return null;
  const id = shapes[pick(rng, shapes.length)];
  const shape = SHAPES[id];
  const made = shape.make(f, rng);
  let twist: TwistId | null = null;
  let arg = "";
  const twists = shape.twists.filter((t) => TWISTS[t].open(f) && !avoid.includes(t));
  if (twists.length > 0 && rng() < twistChance) {
    twist = twists[pick(rng, twists.length)];
    if (twist === "fast") arg = String(shape.fast ? shape.fast(f) : 60);
    if (twist === "weapon") arg = f.weapons[pick(rng, f.weapons.length)];
  }
  // A twist makes the task harder, so the goal shrinks; an absolute goal (a floor) never does.
  const ease = twist ? TWISTS[twist].ease : 1;
  const raw = shape.absolute ? made.goal : Math.max(1, Math.round(made.goal * scale * ease));
  // A time goal stays in whole minutes, so the text and the counter agree.
  const goal = id === "survive" ? Math.max(60, Math.round(raw / 60) * 60) : raw;
  const weight = shape.weight * (twist ? 1 + (1 - ease) * 1.5 : 1);
  return { obj: { shape: id, target: made.target, twist, arg }, goal, weight };
}

/** Pay for a bounty of this difficulty at this rank. */
function pay(f: Fit, weight: number, times: number): Bounty["reward"] {
  const mult = RANKS[f.rank].xpMult;
  return {
    gold: Math.round(BOUNTY.gold * mult * weight * times),
    xp: Math.round(BOUNTY.xp * mult * weight * times),
    marks: Math.round(BOUNTY.marks * weight * times),
  };
}

/** The day's three bounties: three different verbs, each with its own twist. Same date and hunter, same board. */
export function dailyBounties(day: number, f: Fit): Bounty[] {
  const key = dateKey(day);
  const rng = dayRng(key, "daily");
  const verbs = [...VERBS];
  const out: Bounty[] = [];
  const used: TwistId[] = [];
  while (out.length < BOUNTY.daily && verbs.length > 0) {
    const verb = verbs.splice(pick(rng, verbs.length), 1)[0];
    const d = draw(f, rng, verb, BOUNTY.twistChance, used, 1);
    if (!d) continue;
    if (d.obj.twist) used.push(d.obj.twist);
    out.push({ id: `${key}:${out.length}`, text: objectiveText(d.obj, d.goal), goal: d.goal, have: 0, reward: pay(f, d.weight, 1), claimed: false, span: "daily", obj: d.obj });
  }
  return out;
}

/** A citizen of Veyra with a three-part request: one line for each step, said when it is offered. */
interface Client {
  name: string;
  lines: [string, string, string];
}

/** Who asks for the week's contract. Everyone here is of Veyra; nothing is borrowed. */
export const CLIENTS: Client[] = [
  { name: "Ilse Varrow, lamp-keeper of Tanner Row", lines: ["Something below the Row keeps snuffing my lamps. Thin it out.", "The dark is coming up the stairs now. Clear me a path.", "There is a thing at the bottom that eats light. Put it out for good."] },
  { name: "Brother Aud, the night ferryman", lines: ["My passengers will not cross while the gates hum. Quiet them.", "I need the far landing clear by the bell. Be quick about it.", "Whatever sings under the river, I want it silenced."] },
  { name: "Corra Pell, courier of the Ninth Street post", lines: ["Three of my runners came back without their satchels. Find who took them.", "The satchels were carried into a gate. Bring back what you can.", "Whoever led them down there does not get to do it twice."] },
  { name: "Old Sabine, warden of the Cistern Well", lines: ["The well water tastes of iron since the last break. Something is down there.", "Stay down long enough to see where it comes from. I will wait.", "Finish it, and I will draw you the first clean bucket."] },
  { name: "Hask Moll, cooper at the Lantern Market", lines: ["Gate dust keeps cracking my staves. Cut back what makes it.", "The Association will not pay for the damage. You might, in gold.", "There is a big one, they say. Bring me its name and I'll carve it on a barrel."] },
  { name: "Mistress Lune, clerk of the Archive", lines: ["The Archive wants a count of what walks the near gates. Start counting.", "Now the rooms. Every one you clear is a line in my book.", "The last page needs a signature from something that rules a gate."] },
  { name: "Tobin and Wren, apprentices at the smithy", lines: ["Dov says we cannot test a blade on straw forever. Bring us practice.", "We want to see it done properly. Clean, no fumbling.", "And the big one. Dov says you won't. We say you will."] },
];

/** Verbs each weekly step draws from: a warm-up, a longer task, a finale. */
const WEEK_STEPS: Verb[][] = [["slay"], ["clear", "survive", "collect"], ["defeat", "reach"]];

/** The week's contract: one citizen, three chained steps, the last paying most. */
export function weeklyBounties(day: number, f: Fit): Bounty[] {
  const start = weekStart(day);
  const key = dateKey(start);
  const rng = dayRng(key, "weekly");
  const client = CLIENTS[pick(rng, CLIENTS.length)];
  const out: Bounty[] = [];
  const used: TwistId[] = [];
  WEEK_STEPS.forEach((verbs, step) => {
    const open = verbs.filter((v) => SHAPE_IDS.some((id) => SHAPES[id].verb === v && SHAPES[id].open(f)));
    const verb = open[pick(rng, open.length)];
    const d = draw(f, rng, verb, step === 0 ? 0.4 : 0.8, used, BOUNTY.weeklyGoal);
    if (!d) return;
    if (d.obj.twist) used.push(d.obj.twist);
    const times = step === WEEK_STEPS.length - 1 ? BOUNTY.weeklyFinal : BOUNTY.weeklyStep;
    out.push({
      id: `W${key}:${step}`,
      text: objectiveText(d.obj, d.goal),
      goal: d.goal,
      have: 0,
      reward: pay(f, d.weight, times),
      claimed: false,
      span: "weekly",
      obj: d.obj,
      note: `${client.name}: "${client.lines[step]}"`,
      step,
    });
  });
  return out;
}

/** The client of the current weekly contract, by name, for the board's heading. */
export function weeklyClient(pr: Profile): string {
  const b = pr.bounties.find((x) => x.span === "weekly");
  return b?.note ? b.note.slice(0, b.note.indexOf(":")) : "";
}

/**
 * Keep the board current: a new day replaces the dailies, a new week the
 * contract. Bounties of the same day or week keep their progress.
 */
export function syncBounties(w: World): void {
  if (w.today <= 0) return;
  const pr = w.profile;
  const key = dateKey(w.today);
  const week = `W${dateKey(weekStart(w.today))}`;
  const f = fitOf(pr);
  const dailies = pr.bounties.filter((b) => b.span === "daily" && b.id.startsWith(`${key}:`));
  const weekly = pr.bounties.filter((b) => b.span === "weekly" && b.id.startsWith(`${week}:`));
  const fresh = [...(dailies.length > 0 ? dailies : dailyBounties(w.today, f)), ...(weekly.length > 0 ? weekly : weeklyBounties(w.today, f))];
  if (fresh.length !== pr.bounties.length || fresh.some((b, i) => b !== pr.bounties[i])) {
    pr.bounties = fresh;
    w.dirty = true;
  }
}

/** Whether a bounty counts progress now: not done, not claimed, and for a weekly step, the one before it claimed. */
export function bountyOpen(pr: Profile, b: Bounty): boolean {
  return !b.claimed && b.have < b.goal && !!b.obj && !stepLocked(pr, b);
}

/** A weekly step whose step before is not yet claimed. */
export function stepLocked(pr: Profile, b: Bounty): boolean {
  if (b.span !== "weekly" || (b.step ?? 0) === 0) return false;
  const prev = pr.bounties.find((x) => x.span === "weekly" && x.step === (b.step ?? 0) - 1);
  return !!prev && !prev.claimed;
}

/** Done and waiting at the notice board. */
export const claimable = (b: Bounty) => !b.claimed && b.have >= b.goal;

// ---------------------------------------------------------------- tracking

/**
 * Counters for the gate in progress, for the twists. Kept on the World and
 * reset as each gate begins; never saved (a resumed gate starts them fresh).
 */
export interface Tally {
  /** Hits taken, dashes made and rooms cleared in this gate. */
  hits: number;
  dashes: number;
  rooms: number;
  kills: number;
  /** Seconds in this gate, and in the current room. */
  t: number;
  roomT: number;
  /** The gate counters as the current room began, so a twist can be judged for the room alone. */
  roomHits: number;
  roomDashes: number;
  roomSwings: number;
  /** The gate's heat. The heat rules set it on entry (see `setGateHeat`); 0 is none. */
  heat: number;
  /** Highest tower or trial floor seen in this gate. */
  floor: number;
  /** Seconds not yet counted toward a "survive" bounty. */
  carry: number;
}

export function newTally(): Tally {
  return { hits: 0, dashes: 0, rooms: 0, kills: 0, t: 0, roomT: 0, roomHits: 0, roomDashes: 0, roomSwings: 0, heat: 0, floor: 0, carry: 0 };
}

/** The heat of the gate in progress: for the heat rules to call as a gate begins. */
export function setGateHeat(w: World, heat: number): void {
  w.tally.heat = Math.max(0, Math.floor(heat));
}

/** Something that happened, as bounties see it. */
export type LoopEvent =
  | { e: "kill"; kind: EnemyKind; boss: boolean }
  | { e: "room" }
  | { e: "gate"; kind: GateKind; sealed: boolean }
  | { e: "bank"; gold: number; items: number }
  | { e: "floor"; gate: "tower" | "clock"; floor: number }
  | { e: "time"; seconds: number };

/** Whether a bounty's twist holds right now, judged over its scope. */
function twistHolds(w: World, obj: Objective, scope: Scope): boolean {
  const t = w.tally;
  switch (obj.twist) {
    case null:
      return true;
    case "nopotion":
      return !w.run.usedPotion;
    case "nodash":
      return scope === "room" ? t.dashes === t.roomDashes : t.dashes === 0;
    case "skills":
      return scope === "room" ? w.run.swings === t.roomSwings : w.run.swings === 0;
    case "heat":
      return t.heat >= 1;
    case "echo":
      return w.allies.some((a) => !a.out);
    case "weapon":
      return w.player.weapon === obj.arg;
    case "unhit":
      return scope === "room" ? t.hits === t.roomHits : t.hits === 0;
    case "fast":
      return scope === "room" ? t.roomT <= Number(obj.arg) : t.t <= Number(obj.arg);
  }
}

/** How much an event adds to a bounty's objective (or, for an absolute one, the value it reaches). */
function countFor(w: World, obj: Objective, ev: LoopEvent): number {
  const ri = RANK_IDS.indexOf(w.rank);
  const atLeast = (r: string) => ri >= RANK_IDS.indexOf(r as Rank);
  switch (obj.shape) {
    case "slay_any":
      return ev.e === "kill" && !ev.boss ? 1 : 0;
    case "slay_kind":
      return ev.e === "kill" && ev.kind === obj.target ? 1 : 0;
    case "slay_rank":
      return ev.e === "kill" && !ev.boss && atLeast(obj.target) ? 1 : 0;
    case "clear_rooms":
      return ev.e === "room" ? 1 : 0;
    case "clear_gates":
      return ev.e === "gate" && (ev.kind === "normal" || ev.kind === "key") && atLeast(obj.target) ? 1 : 0;
    case "clear_key":
      return ev.e === "gate" && ev.kind === "key" ? 1 : 0;
    case "clear_sealed":
      return ev.e === "gate" && ev.sealed ? 1 : 0;
    case "survive":
      return ev.e === "time" ? ev.seconds : 0;
    case "collect_gold":
      return ev.e === "bank" ? ev.gold : 0;
    case "collect_items":
      return ev.e === "bank" ? ev.items : 0;
    case "reach_tower":
      return ev.e === "floor" && ev.gate === "tower" ? ev.floor : 0;
    case "reach_clock":
      return ev.e === "floor" && ev.gate === "clock" ? ev.floor : 0;
    case "reach_deep":
      return ev.e === "room" && (w.gateKind === "normal" || w.gateKind === "key") ? w.tally.rooms : 0;
    case "defeat_any":
      return ev.e === "kill" && ev.boss ? 1 : 0;
    case "defeat_kind":
      return ev.e === "kill" && ev.kind === obj.target ? 1 : 0;
  }
}

/** Count an event toward every open bounty whose twist holds. */
export function bountyEvent(w: World, ev: LoopEvent): void {
  // The ultimate showcase is a scene, not a fight.
  if (w.practice || w.training) return;
  const pr = w.profile;
  // One notice and one sound per event, however many bounties it finishes.
  let finished: Bounty | null = null;
  for (const b of pr.bounties) {
    if (!bountyOpen(pr, b)) continue;
    const obj = b.obj!;
    const shape = SHAPES[obj.shape];
    const n = countFor(w, obj, ev);
    if (n <= 0 || !twistHolds(w, obj, shape.scope)) continue;
    const before = b.have;
    b.have = Math.min(b.goal, shape.absolute ? Math.max(b.have, n) : b.have + n);
    if (b.have === before) continue;
    w.dirty = true;
    if (b.have >= b.goal) finished ??= b;
  }
  if (!finished) return;
  w.notices.push({ title: finished.span === "weekly" ? "CONTRACT STEP DONE" : "BOUNTY DONE", body: `${finished.text}  ·  claim it at the notice board`, life: 4 });
  sfx(w, "bounty");
}

// ---------------------------------------------------------------- claiming

/** The Marks multiplier a streak of this many days gives. */
export function streakMult(count: number): number {
  return 1 + STREAK.perDay * (Math.min(STREAK.cap, Math.max(1, count)) - 1);
}

/**
 * Claim a finished bounty: its gold, experience and Marks, the Marks raised by
 * the streak. The first claim of a day moves the streak: on from yesterday, or
 * back to one after a gap. Returns the reward paid, or null if nothing could be claimed.
 * Experience is handed back for the caller to grant (levelling lives in world.ts).
 */
export function claimBounty(w: World, id: string): Bounty["reward"] | null {
  const pr = w.profile;
  const b = pr.bounties.find((x) => x.id === id);
  if (!b || !claimable(b) || w.today <= 0) return null;
  const today = dateKey(w.today);
  if (pr.streak.day !== today) {
    pr.streak.count = pr.streak.day === dateKey(w.today - 1) ? Math.min(STREAK.cap, pr.streak.count + 1) : 1;
    pr.streak.day = today;
  }
  const marks = Math.round(b.reward.marks * streakMult(pr.streak.count));
  b.claimed = true;
  pr.gold += b.reward.gold;
  pr.marks += marks;
  w.dirty = true;
  return { gold: b.reward.gold, xp: b.reward.xp, marks };
}

/** The streak as it stands today: a streak whose last claim was before yesterday has lapsed. */
export function liveStreak(pr: Profile, today: number): number {
  if (today <= 0) return 0;
  return pr.streak.day === dateKey(today) || pr.streak.day === dateKey(today - 1) ? pr.streak.count : 0;
}

/** Bounties to show in a tracker: the open dailies first, then the weekly step under way. */
export function trackedBounties(pr: Profile): Bounty[] {
  return pr.bounties.filter((b) => !b.claimed && (b.span === "daily" || bountyOpen(pr, b) || claimable(b)));
}

/** "12 / 30", or minutes for time. */
export function progressText(b: Bounty): string {
  if (b.obj?.shape === "survive") return `${Math.floor(b.have / 60)}:${String(b.have % 60).padStart(2, "0")} / ${Math.round(b.goal / 60)}:00`;
  return `${b.have} / ${b.goal}`;
}

// ---------------------------------------------------------------- save

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : fallback);

/** An objective as it should be: a known shape and twist, a target that shape can have. Null otherwise. */
function parseObjective(raw: unknown): Objective | null {
  if (!isObj(raw) || typeof raw.shape !== "string" || !has(SHAPES, raw.shape)) return null;
  const twist = raw.twist === null ? null : typeof raw.twist === "string" && (TWIST_IDS as string[]).includes(raw.twist) ? (raw.twist as TwistId) : undefined;
  if (twist === undefined) return null;
  const target = typeof raw.target === "string" ? raw.target.slice(0, 32) : "";
  const shape = raw.shape as ShapeId;
  if ((shape === "slay_kind" || shape === "defeat_kind") && !has(KINDS, target)) return null;
  if ((shape === "slay_rank" || shape === "clear_gates") && !RANK_IDS.includes(target as Rank)) return null;
  const arg = typeof raw.arg === "string" ? raw.arg.slice(0, 16) : "";
  if (twist === "weapon" && !has(WEAPONS, arg)) return null;
  if (twist === "fast" && !(Number(arg) > 0)) return null;
  return { shape, target, twist, arg };
}

/** Bounties from a save: each rebuilt field by field; any that does not hold together is dropped. */
export function parseBounties(raw: unknown): Bounty[] {
  if (!Array.isArray(raw)) return [];
  const out: Bounty[] = [];
  for (const r of raw.slice(0, 12)) {
    if (!isObj(r) || typeof r.id !== "string" || (r.span !== "daily" && r.span !== "weekly")) continue;
    const obj = parseObjective(r.obj);
    if (!obj) continue;
    const goal = int(r.goal, 1, 1e7, 1);
    const rw = isObj(r.reward) ? r.reward : {};
    const b: Bounty = {
      id: r.id.slice(0, 24),
      text: typeof r.text === "string" ? r.text.slice(0, 160) : objectiveText(obj, goal),
      goal,
      have: int(r.have, 0, goal, 0),
      reward: { gold: int(rw.gold, 0, 1e7, 0), xp: int(rw.xp, 0, 1e8, 0), marks: int(rw.marks, 0, 1e4, 0) },
      claimed: r.claimed === true,
      span: r.span,
      obj,
    };
    if (typeof r.note === "string") b.note = r.note.slice(0, 200);
    if (b.span === "weekly") b.step = int(r.step, 0, 2, 0);
    out.push(b);
  }
  return out;
}

export function parseStreak(raw: unknown): Streak {
  if (!isObj(raw) || typeof raw.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) return { day: "", count: 0 };
  return { day: raw.day, count: int(raw.count, 0, STREAK.cap, 0) };
}

/** Whether a kill counts as one for bounties: summoned minions carry nothing. */
export function countsAsKill(e: Enemy): boolean {
  return e.xp > 0 || e.boss;
}
