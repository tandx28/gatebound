/** Logical view size. Both canvases scale this to the window. */
export const VIEW_W = 1280;
export const VIEW_H = 720;

/** Fixed simulation step, in seconds. */
export const STEP = 1 / 120;

/** Every dungeon room has the same footprint. Doors sit mid-wall. */
export const ROOM = { w: 1400, h: 900, doorHalf: 80 };

export const PLAYER = {
  radius: 14,
  maxHp: 60,
  maxMana: 20,
  /** Mana regained per second. */
  manaRegen: 1.5,
  speed: 230,
  dashSpeed: 760,
  dashTime: 0.17,
  dashCooldown: 0.9,
  /** Invulnerability lasts slightly longer than the dash itself. */
  dashIframes: 0.22,
  attackDamage: 8,
  attackRange: 62,
  attackHalfAngle: Math.PI * 0.3,
  attackCooldown: 0.36,
  attackActive: 0.1,
  critChance: 0.05,
  critMult: 2,
  /** Brief invulnerability after taking a hit, so one attack cannot hit twice. */
  hurtIframes: 0.5,
  /** How long the body stays turned to the cursor after an attack or a skill, in seconds. */
  look: 0.5,
  /** How fast the body turns toward where it faces, in radians a second. */
  turn: 14,
};

/**
 * How fast the hunter may ever run. Agility and gear used to add speed
 * without end (AGI 182 ran three times the base pace), which made dodging
 * meaningless and outran every telegraph. Action RPGs bound it the same way:
 * Diablo III caps item and Paragon move speed at +25%, Grim Dawn at 135%
 * of base. We allow a little more, since dodging is the whole game here.
 */
export const SPEED_LIMIT = {
  /** Move speed each Agility point over the base adds (1.2%). */
  perAgi: 0.012,
  /** Agility points over the base that still add speed: AGI 40 gives +42%, and more Agility only quickens attacks. */
  agiPoints: 35,
  /** The most stats, gear and titles together can raise the pace: +50% (345). */
  lasting: 1.5,
  /** The hard ceiling with running effects (Surge) on top: +60% (368), never more. */
  ceiling: 1.6,
};

export type SkillId =
  | "pierce"
  | "whirl"
  | "surge"
  | "rally"
  | "blink"
  | "domain"
  | "swap"
  | "sacrifice"
  | "parry"
  | "shot"
  | "ward"
  | "drain"
  | "cleave"
  | "quake"
  | "mend"
  | "frost"
  | "chain"
  | "meteor"
  | "mark"
  | "legion";

export interface SkillDef {
  name: string;
  /** What it does, for the skills tab. */
  about: string;
  /** Key of the slot it sits in by default; empty if it starts unassigned. */
  key: string;
  /** Input code of that slot. */
  code: string;
  level: number;
  mana: number;
  cooldown: number;
}

export const SKILL_IDS: SkillId[] = [
  "pierce",
  "whirl",
  "surge",
  "rally",
  "swap",
  "sacrifice",
  "blink",
  "parry",
  "shot",
  "domain",
  "ward",
  "drain",
  "cleave",
  "quake",
  "mend",
  "frost",
  "chain",
  "meteor",
  "mark",
  "legion",
];

/** The pages of the skills tab: skills grouped by what they are for. */
export const SKILL_GROUPS: { name: string; about: string; skills: SkillId[] }[] = [
  { name: "BLADE", about: "strikes and movement", skills: ["pierce", "whirl", "cleave", "blink", "shot", "quake"] },
  { name: "GUARD", about: "staying alive and hitting harder", skills: ["surge", "parry", "mend", "ward", "drain"] },
  { name: "ARCANE", about: "control and ruin from afar", skills: ["frost", "chain", "mark", "domain", "meteor"] },
  { name: "ECHO", about: "commands for an Echo Caller's army", skills: ["rally", "swap", "sacrifice", "legion"] },
];

/**
 * The skill slots: three keys and the right mouse button, then three more
 * that open one per New Game+ cycle (`cycle` is the cycle that opens it).
 */
export const SKILL_SLOTS: { key: string; code: string; cycle: number }[] = [
  { key: "Q", code: "KeyQ", cycle: 0 },
  { key: "E", code: "KeyE", cycle: 0 },
  { key: "R", code: "KeyR", cycle: 0 },
  { key: "RMB", code: "Mouse2", cycle: 0 },
  { key: "1", code: "Digit1", cycle: 1 },
  { key: "2", code: "Digit2", cycle: 2 },
  { key: "3", code: "Digit3", cycle: 3 },
];
export const DEFAULT_LOADOUT: (SkillId | null)[] = ["pierce", "whirl", "surge", "rally", null, null, null];

export const SKILLS: Record<SkillId, SkillDef> = {
  pierce: { name: "Pierce", about: "Lunge through enemies for heavy damage", key: "Q", code: "KeyQ", level: 3, mana: 6, cooldown: 4 },
  whirl: { name: "Whirl", about: "Strike everything around you", key: "E", code: "KeyE", level: 6, mana: 8, cooldown: 6 },
  surge: { name: "Surge", about: "Move, attack and hit harder for a while", key: "R", code: "KeyR", level: 10, mana: 12, cooldown: 20 },
  rally: { name: "Rally", about: "Send every echo at the enemy nearest the cursor", key: "RMB", code: "Mouse2", level: 20, mana: 10, cooldown: 14 },
  blink: { name: "Blink", about: "Teleport to the cursor and burst on arrival", key: "", code: "", level: 32, mana: 8, cooldown: 7 },
  domain: { name: "Domain", about: "Slow every enemy in the room and soften them", key: "", code: "", level: 45, mana: 16, cooldown: 25 },
  swap: { name: "Trade Places", about: "Swap places with the echo nearest the cursor", key: "", code: "", level: 24, mana: 6, cooldown: 8 },
  sacrifice: { name: "Last Order", about: "The echo nearest the cursor bursts", key: "", code: "", level: 30, mana: 14, cooldown: 18 },
  parry: { name: "Parry", about: "Turn the next blow within a moment back on those nearby", key: "", code: "", level: 36, mana: 5, cooldown: 6 },
  shot: { name: "Long Shot", about: "A line of force through everything ahead", key: "", code: "", level: 42, mana: 12, cooldown: 9 },
  ward: { name: "Ward", about: "The next hit you take does nothing", key: "", code: "", level: 48, mana: 14, cooldown: 22 },
  drain: { name: "Blood Price", about: "For a while, your blows heal you", key: "", code: "", level: 54, mana: 16, cooldown: 24 },
  cleave: { name: "Rending Arc", about: "A wide, heavy cut across everything in front", key: "", code: "", level: 14, mana: 7, cooldown: 5 },
  frost: { name: "Frost Nova", about: "Chill everything near you; they slow to a crawl", key: "", code: "", level: 16, mana: 9, cooldown: 10 },
  mend: { name: "Second Wind", about: "Recover a share of your health at once", key: "", code: "", level: 18, mana: 12, cooldown: 30 },
  chain: { name: "Arc Chain", about: "Lightning leaps from enemy to enemy", key: "", code: "", level: 26, mana: 10, cooldown: 7 },
  quake: { name: "Earthbreaker", about: "Split the ground ahead; it stuns what it hits", key: "", code: "", level: 28, mana: 11, cooldown: 9 },
  legion: { name: "Echo Fury", about: "Every echo hits far harder for a while", key: "", code: "", level: 34, mana: 14, cooldown: 26 },
  mark: { name: "Death Mark", about: "The enemy nearest the cursor takes more damage", key: "", code: "", level: 38, mana: 8, cooldown: 12 },
  meteor: { name: "Falling Star", about: "A star strikes the cursor after a breath", key: "", code: "", level: 50, mana: 18, cooldown: 16 },
};

export const SWAP = { iframes: 0.3 };
export const SACRIFICE = { radius: 170, mult: 5 };
export const PARRY = { time: 0.45, radius: 150, mult: 2.5, stun: 0.9 };
export const SHOT = { range: 720, width: 30, mult: 3.2 };
export const DRAIN = { time: 6, share: 0.12 };
/** Rending Arc: reach, half the arc's angle, damage. */
export const CLEAVE = { range: 150, half: 1.2, mult: 2.6, knock: 340 };
/** Earthbreaker: blasts walking out from the hunter, one after another. */
export const QUAKE = { count: 4, step: 95, radius: 72, first: 0.08, gap: 0.09, mult: 1.7, stun: 1 };
/** Second Wind: share of health restored. */
export const MEND = { heal: 0.3 };
/** Frost Nova: radius, damage, and seconds of chill. */
export const FROST = { radius: 210, mult: 1.1, chill: 4 };
/** Arc Chain: how many enemies it reaches, how far each leap goes, how far the first. */
export const CHAIN = { jumps: 5, leap: 260, reach: 560, mult: 1.8 };
/** Falling Star: delay before it lands, blast radius, damage. */
export const METEOR = { delay: 0.8, radius: 150, mult: 4.5 };
/** Death Mark: seconds, and how much more damage the marked enemy takes. */
export const MARK = { time: 8, vulnerable: 1.5 };
/** Echo Fury: seconds, and how much harder echoes hit. */
export const LEGION = { time: 8, damage: 1.6 };

/** A class, chosen on the board once the rite is done. H is its own power. */
export type ClassId = "echo" | "vanguard" | "ranger" | "arcanist";
export const CLASS_IDS: ClassId[] = ["echo", "vanguard", "ranger", "arcanist"];
export interface ClassDef {
  name: string;
  /** The H power: its name and what it does. */
  power: string;
  powerAbout: string;
  /** What the class always has. */
  passive: string;
  /** Seconds between uses of the H power. */
  cooldown: number;
  /** New Game+ cycle that opens the class. */
  cycle: number;
}
export const CLASSES: Record<ClassId, ClassDef> = {
  echo: { name: "Echo Caller", power: "Arise", powerAbout: "send your army away or call it back", passive: "binds the fallen (G) and fights with an army", cooldown: 1.2, cycle: 0 },
  vanguard: { name: "Vanguard", power: "Bulwark", powerAbout: "throw back foes; half damage taken, +30% blows for 6 s", passive: "+25% health, take 10% less from every hit", cooldown: 24, cycle: 0 },
  ranger: { name: "Ranger", power: "Arrow Storm", powerAbout: "eight arrows rain round the cursor", passive: "bows hit 25% harder, +5% crit, faster dash", cooldown: 14, cycle: 0 },
  arcanist: { name: "Arcanist", power: "Overflow", powerAbout: "full mana, skills ready, skills +40% for 6 s", passive: "+30% skill power, +30% mana, faster mana", cooldown: 40, cycle: 1 },
};
export const VANGUARD = { time: 6, taken: 0.5, damage: 1.3, radius: 170, knock: 560, hp: 1.25, guard: 0.9 };
export const RANGER = { arrows: 8, spread: 130, radius: 62, delay: 0.45, gap: 0.08, mult: 1.5, bow: 1.25, dash: 0.75, crit: 0.05 };
export const ARCANIST = { time: 6, power: 1.4, skill: 1.3, mana: 1.3, regen: 1.6 };
/** Which sound each of the later skills borrows. */
export const SKILL_SOUND: Partial<Record<SkillId, string>> = { swap: "dash", sacrifice: "blast", parry: "block", shot: "pierce", ward: "chime", drain: "surge" };

export const RALLY = { time: 6, damage: 1.5 };
export const BLINK = { range: 320, radius: 75, mult: 1.5, iframes: 0.25 };
export const DOMAIN = { time: 5, slow: 0.5, vulnerable: 1.2 };

/** Ailments enemies inflict from Rank B. Shares are of maximum health per second. */
export type StatusId = "poison" | "burn" | "slow";
export const STATUS = {
  poison: { dps: 0.01, time: 5, max: 5 },
  burn: { dps: 0.03, time: 3 },
  slow: { speed: 0.65, time: 3 },
};

export const PIERCE = { time: 0.16, speed: 1300, mult: 2.2, width: 22 };
export const WHIRL = { radius: 105, mult: 1.8, knock: 420 };
export const SURGE = { time: 6, speed: 1.35, damage: 1.4 };

export type EnemyKind =
  | "swarmer"
  | "charger"
  | "shooter"
  | "brute"
  | "exploder"
  | "healer"
  | "warden"
  | "summoner"
  | "duellist"
  | "leaper"
  | "pyro"
  | "warder"
  | "assassin"
  | "knight"
  | "totem"
  | "warper"
  | "colossus"
  | "egg"
  | "queen"
  | "commander"
  | "monarch"
  | "redactor"
  // The weekly boss rush's masters (src/game/bosses/): met nowhere else.
  | "tidewarden"
  | "ashduelist"
  | "hierophant"
  | "thornmother"
  | "lumen"
  | "umbra"
  | "magistrate"
  | "herald"
  | "gravewyrm"
  | "choir"
  | "forgeheart"
  // The Bell Hierophant's bell posts (weekly/hierophant.ts): rung by it, broken by the hunter.
  | "bell";

export interface KindDef {
  name: string;
  radius: number;
  hp: number;
  speed: number;
  damage: number;
  xp: number;
  boss: boolean;
}

/** The first enemy type: a melee swarmer with a telegraphed lunge. */
export const SWARMER = {
  radius: 13,
  maxHp: 24,
  speed: 125,
  engageRange: 70,
  windup: 0.45,
  lungeSpeed: 520,
  lungeTime: 0.2,
  recover: 0.65,
  /** Three hits kill a fresh player: the early game is meant to be hard. */
  damage: 20,
  xp: 10,
};

export const CHARGER = { range: 280, windup: 0.8, chargeSpeed: 640, chargeTime: 0.75, recover: 0.8, stun: 1.4 };
export const SHOOTER = { near: 230, far: 420, windup: 0.5, cooldown: 2.2, shotSpeed: 340 };
export const BRUTE = { range: 115, windup: 0.9, slamRadius: 135, recover: 1.3, turnRate: 1.7, shieldHalf: 1.22 };
export const EXPLODER = { range: 65, fuse: 0.55, blastRadius: 105 };
export const HEALER = { near: 260, far: 440, cast: 0.8, cooldown: 3.5, radius: 340, heal: 0.3 };

export const KINDS: Record<EnemyKind, KindDef> = {
  swarmer: { name: "Swarmer", radius: SWARMER.radius, hp: SWARMER.maxHp, speed: SWARMER.speed, damage: SWARMER.damage, xp: SWARMER.xp, boss: false },
  charger: { name: "Charger", radius: 16, hp: 40, speed: 95, damage: 30, xp: 16, boss: false },
  shooter: { name: "Shooter", radius: 12, hp: 20, speed: 110, damage: 14, xp: 14, boss: false },
  brute: { name: "Brute", radius: 24, hp: 90, speed: 70, damage: 32, xp: 28, boss: false },
  exploder: { name: "Exploder", radius: 12, hp: 14, speed: 185, damage: 34, xp: 12, boss: false },
  healer: { name: "Mender", radius: 13, hp: 30, speed: 120, damage: 10, xp: 22, boss: false },
  warden: { name: "Stone Warden", radius: 38, hp: 800, speed: 80, damage: 30, xp: 200, boss: true },
  summoner: { name: "The Choirmaster", radius: 24, hp: 1150, speed: 120, damage: 27, xp: 600, boss: true },
  duellist: { name: "Mirror Blade", radius: 16, hp: 3600, speed: 210, damage: 42, xp: 1500, boss: true },
  leaper: { name: "Leaper", radius: 14, hp: 30, speed: 130, damage: 24, xp: 18, boss: false },
  pyro: { name: "Pyre Caster", radius: 12, hp: 22, speed: 100, damage: 20, xp: 20, boss: false },
  warder: { name: "Warder", radius: 20, hp: 70, speed: 75, damage: 22, xp: 26, boss: false },
  assassin: { name: "Shade", radius: 12, hp: 26, speed: 170, damage: 30, xp: 24, boss: false },
  knight: { name: "Gate Knight", radius: 18, hp: 60, speed: 110, damage: 26, xp: 28, boss: false },
  totem: { name: "War Totem", radius: 16, hp: 50, speed: 0, damage: 0, xp: 22, boss: false },
  warper: { name: "Warper", radius: 13, hp: 28, speed: 110, damage: 16, xp: 26, boss: false },
  colossus: { name: "Colossus", radius: 34, hp: 160, speed: 60, damage: 36, xp: 44, boss: false },
  egg: { name: "Egg", radius: 12, hp: 8, speed: 0, damage: 0, xp: 0, boss: false },
  queen: { name: "The Brood Queen", radius: 36, hp: 14000, speed: 55, damage: 145, xp: 4000, boss: true },
  commander: { name: "Knight Commander", radius: 20, hp: 20000, speed: 170, damage: 120, xp: 9000, boss: true },
  monarch: { name: "The Hollow Monarch", radius: 24, hp: 34000, speed: 140, damage: 125, xp: 20000, boss: true },
  redactor: { name: "The Redactor", radius: 30, hp: 90000, speed: 150, damage: 150, xp: 40000, boss: true },
  // The weekly rush's masters. Their own moves and numbers are in WEEKLY_BOSSES below.
  tidewarden: { name: "The Tidewarden", radius: 30, hp: 60000, speed: 120, damage: 400, xp: 12000, boss: true },
  ashduelist: { name: "Vesk, the Ashen Duelist", radius: 17, hp: 48000, speed: 230, damage: 245, xp: 12000, boss: true },
  hierophant: { name: "The Bell Hierophant", radius: 28, hp: 62000, speed: 90, damage: 310, xp: 12000, boss: true },
  thornmother: { name: "The Thornmother", radius: 32, hp: 55000, speed: 70, damage: 400, xp: 12000, boss: true },
  lumen: { name: "Lumen, the Bright Twin", radius: 18, hp: 30000, speed: 190, damage: 180, xp: 6000, boss: true },
  umbra: { name: "Umbra, the Dark Twin", radius: 18, hp: 30000, speed: 160, damage: 200, xp: 6000, boss: true },
  magistrate: { name: "The Clockwork Magistrate", radius: 26, hp: 60000, speed: 100, damage: 265, xp: 12000, boss: true },
  herald: { name: "The Storm Herald", radius: 22, hp: 56000, speed: 170, damage: 330, xp: 12000, boss: true },
  gravewyrm: { name: "The Gravewyrm", radius: 34, hp: 62000, speed: 140, damage: 210, xp: 12000, boss: true },
  choir: { name: "The Mirror Choir", radius: 20, hp: 46000, speed: 150, damage: 330, xp: 12000, boss: true },
  forgeheart: { name: "Forgeheart, the Ember Colossus", radius: 40, hp: 70000, speed: 60, damage: 325, xp: 12000, boss: true },
  // Raised by the Bell Hierophant; it never moves or strikes, only rings when its master tolls.
  bell: { name: "Tolling Bell", radius: 18, hp: 46, speed: 0, damage: 0, xp: 0, boss: false },
};

export const LEAPER = { range: 330, windup: 0.5, air: 0.35, radius: 85, recover: 0.7, cooldown: 1.6 };
export const PYRO = { near: 260, far: 420, cast: 0.6, cooldown: 3.2, radius: 72, fuse: 1, spread: 140 };
/** Others near a warder take only this share of damage. */
export const WARDER = { range: 100, windup: 0.9, slamRadius: 110, recover: 1.2, aura: 210, shield: 0.4 };
export const ASSASSIN = { vanish: 1, behind: 55, windup: 0.4, lungeSpeed: 560, lungeTime: 0.16, recover: 0.7, cooldown: 2.2 };
/** A knight's guard soaks hits; break it and the knight is stunned and open. */
export const KNIGHT = { guard: 0.35, range: 75, windup: 0.5, lungeSpeed: 480, lungeTime: 0.18, recover: 0.8, broken: 2.5 };
/** While a totem stands, every enemy hits harder and mends. */
export const TOTEM = { damage: 1.4, regen: 0.03 };
export const WARPER = { near: 240, far: 400, cast: 0.8, cooldown: 5, shotCooldown: 2 };
export const COLOSSUS = { range: 140, windup: 1, slamRadius: 150, recover: 1.4, patchRadius: 110, patchLife: 8, maxPatches: 4 };
export const EGG = { hatch: 4, hatchFast: 3, max: 10 };

/** Bosses with more than two phases. */
export const PHASES: Partial<Record<EnemyKind, number>> = { monarch: 3 };
/** How long a third-phase monarch turns the player's echoes against them. */
export const DOMINION = { cast: 1.5, time: 6, every: 18, damage: 0.25 };

export type Rank = "E" | "D" | "C" | "B" | "A" | "S";
export const RANK_IDS: Rank[] = ["E", "D", "C", "B", "A", "S"];

export interface RankDef {
  /** Level at which the gate is a fair fight. */
  minLevel: number;
  hpMult: number;
  dmgMult: number;
  xpMult: number;
  /** Room count, including the start and boss rooms. */
  rooms: number;
  kinds: EnemyKind[];
  boss: EnemyKind;
}

export const RANKS: Record<Rank, RankDef> = {
  E: { minLevel: 1, hpMult: 1, dmgMult: 1, xpMult: 1, rooms: 6, kinds: ["swarmer", "charger", "shooter"], boss: "warden" },
  D: { minLevel: 6, hpMult: 2.8, dmgMult: 1.9, xpMult: 2.5, rooms: 7, kinds: ["shooter", "exploder", "brute"], boss: "summoner" },
  C: { minLevel: 13, hpMult: 5.5, dmgMult: 3.0, xpMult: 5, rooms: 8, kinds: ["charger", "healer", "brute"], boss: "duellist" },
  B: { minLevel: 20, hpMult: 15, dmgMult: 5.5, xpMult: 10, rooms: 9, kinds: ["leaper", "pyro", "warder"], boss: "queen" },
  A: { minLevel: 30, hpMult: 18, dmgMult: 6, xpMult: 20, rooms: 10, kinds: ["assassin", "knight", "totem"], boss: "commander" },
  S: { minLevel: 42, hpMult: 26, dmgMult: 7.2, xpMult: 40, rooms: 11, kinds: ["warper", "colossus", "knight", "assassin", "pyro", "leaper"], boss: "monarch" },
};

/** A sealed gate: found out only once inside. No retreat, tougher, colder, richer. */
export const SEALED = {
  chance: 1 / 8,
  /** Luck aside, at least one gate in this many is sealed. */
  pity: 6,
  hp: 1.8,
  dmg: 1.4,
  reward: 2,
  coldEvery: 3,
  /** Its boss is flanked by this many guards, each this much tougher than usual. */
  guards: 2,
  guardHp: 1,
  /** The boss starts in its second phase, so it brings only this share of its health. */
  bossHp: 0.45,
};

/**
 * How much tougher and harder-hitting a sealed gate's enemies are. The top
 * ranks are already brutal, so the seal adds less there: measured with the
 * bot so that a hunter at the end of a rank clears its sealed gate at least
 * half the time.
 */
export const SEALED_SCALE: Record<Rank, { hp: number; dmg: number; reward: number }> = {
  E: { hp: SEALED.hp, dmg: SEALED.dmg, reward: SEALED.reward },
  D: { hp: SEALED.hp, dmg: SEALED.dmg, reward: SEALED.reward },
  C: { hp: SEALED.hp, dmg: SEALED.dmg, reward: SEALED.reward },
  B: { hp: SEALED.hp, dmg: SEALED.dmg, reward: SEALED.reward },
  A: { hp: 1.5, dmg: 1.2, reward: SEALED.reward },
  S: { hp: 1.3, dmg: 1.1, reward: SEALED.reward },
};

/** Who stands guard beside the boss of a sealed gate of each rank. */
export const SEALED_GUARD: Record<Rank, EnemyKind> = { E: "charger", D: "brute", C: "brute", B: "warder", A: "knight", S: "colossus" };

/** A sudden timed order on entering a room. */
export const EMERGENCY = { chance: 0.15, base: 10, perEnemy: 7, hpLoss: 0.3, bonus: 0.5 };

/** A hidden door behind the boss, leading to a harder echo of it. */
/** `pity`: luck aside, the fifth boss in a row without a hidden door always opens one. */
export const HIDDEN = { chance: 0.15, pity: 5, hp: 0.7, dmg: 1.3, gold: 400 };

/** Keys open short solo dungeons with a fixed reward. */
export const KEYS = { dropChance: 0.03, gold: 150, points: 1 };

/** Punishment for a missed daily quest: survive this long, in seconds. */
/**
 * The penalty zone. Its enemies cannot be killed, but a blow still throws
 * one back (`repel`, times the hit's own knockback) and staggers it for
 * `stagger` seconds unless it is mid-attack. A hunter's first penalty is
 * shorter and thinner (`first`), with the rule explained.
 */
export const PENALTY = {
  time: 90,
  repel: 1.6,
  stagger: 0.45,
  pack: ["swarmer", "swarmer", "swarmer", "swarmer", "charger", "charger", "shooter", "shooter"] as EnemyKind[],
  first: { time: 60, pack: ["swarmer", "swarmer", "swarmer", "shooter"] as EnemyKind[] },
};

/** The daily quest at Rank E: all three goals, reset each calendar day. */
export const DAILY = { kills: 40, rooms: 5, gates: 1, points: 3 };

/** The daily quest grows with the hunter's rank, and so does its reward. */
export function dailyGoals(rank: Rank): typeof DAILY {
  const i = RANK_IDS.indexOf(rank);
  return {
    kills: [40, 48, 56, 64, 72, 80][i],
    rooms: [5, 5, 6, 6, 7, 8][i],
    gates: [1, 1, 1, 2, 2, 2][i],
    points: [3, 3, 4, 4, 5, 6][i],
  };
}

/** Leaving a gate early keeps only this share of its gold. */
export const RETREAT = { goldKeep: 0.5 };

/**
 * Daily bounties and the weekly contract (bounties.ts). A bounty's pay is its
 * base times the rank's xpMult (gold and experience) and its difficulty.
 */
export const BOUNTY = {
  /** Bounties on the board each day. */
  daily: 3,
  /** Share of daily bounties that carry a twist ("without dashing"). */
  twistChance: 0.75,
  gold: 60,
  xp: 40,
  marks: 8,
  /** Weekly goals are this many times a daily's; each step pays this many dailies, the last step `final`. */
  weeklyGoal: 2,
  weeklyStep: 2,
  weeklyFinal: 5,
};

/** Days in a row with a bounty claimed: Marks are multiplied by 1 + perDay × (days − 1), up to `cap` days. */
export const STREAK = { cap: 7, perDay: 0.1 };

/**
 * The wandering merchant (merchant.ts): offers a day and their prices in
 * Ledger Marks. Marks come only from bounties and the Daily Rift, never from
 * kills, so these do not scale with rank. Measured (docs/ECONOMY.md): the
 * three dailies pay about 39 Marks a day (63 on a full streak), the weekly
 * contract about 117 (188), the rift 5 a day. A hunter who plays most days
 * earns about 430 a week; a casual one about 240.
 */
export const MERCHANT = {
  offers: 6,
  price: {
    /** Cosmetics: about one week of steady bounties, two of casual play. Twenty-four to collect. */
    glow: 450,
    aura: 450,
    /** A word on the Lodge's wall: half a week. */
    epithet: 250,
    /** About a day and a half of dailies: a perk re-roll should be chosen, not spammed. */
    token: 60,
    /** A skill rank (bosses drop them a third of the time): about four days. */
    book: 160,
    /** A rare of the hunter's rank: a day. By Rank B gates drop as good. */
    rare: 50,
    /** An epic, at least Rank C make: about three days. */
    epic: 140,
    /** Half again one gate's gold, plus an item: a day's dailies. */
    sigil: 40,
  },
};

/**
 * Gold prices follow the hunter (economy.ts). Everything sold for gold in
 * town (gear, supplies, the flask, the Blank Page, extra stock resets) costs
 * its base price times `scale` of the hunter's shelf rank (the higher of
 * their rank and the rank their level suits), times 1 + `cycle` for each New
 * Game+ cycle. `scale` sits a little under the measured gold earned per minute
 * at each rank relative to Rank E (docs/ECONOMY.md: E 1, D 2.0, C 4.6, B 7.4,
 * A 17.3, S 28), so a rank up still feels richer but late gold is not
 * worthless. `cycle` matches NGPLUS.reward, so New Game+ pay and prices
 * rise together; Nightmare's double pay is left as its reward.
 */
export const ECONOMY: {
  scale: Record<Rank, number>;
  sell: Record<Rank, number>;
  cycle: number;
  restock: { price: number; maxDouble: number; perDay: number };
  floorStep: number;
} = {
  scale: { E: 1, D: 2, C: 4, B: 7, A: 15, S: 25 },
  /**
   * Selling pays the item's sell base times this. It rises slower than
   * `scale` (and never above it), so nothing bought can be sold back at a
   * profit, and loot stays about a quarter of a gate's gold at every rank.
   */
  sell: { E: 1, D: 1.5, C: 2, B: 2.5, A: 3.5, S: 4 },
  cycle: 0.5,
  /**
   * Stock resets after the day's free one: `price` (scaled like the rest) for
   * the first, doubling each time up to `maxDouble` times, and at most
   * `perDay` resets a day in all. A gold sink for a hunter chasing a legendary.
   */
  restock: { price: 300, maxDouble: 8, perDay: 10 },
  /** One press of the auto-buy gold floor's + or − at Rank E (scaled like prices). */
  floorStep: 100,
};

/** A heat sigil: the next gate cleared pays this much more gold, and one more item. */
export const SIGIL = { gold: 0.5 };

/** The rank suited to a level, for instances that scale to the player. */
export function rankForLevel(level: number): Rank {
  let best: Rank = "E";
  for (const r of RANK_IDS) if (level >= RANKS[r].minLevel) best = r;
  return best;
}

/** Skill books raise a skill's rank: stronger and quicker to come back. */
export const SKILL_RANK = { max: 3, power: 0.25, cooldown: 0.1, surgeTime: 2, bossDrop: 0.35 };

/** A Blank Page refunds every spent stat point. Its price is scaled by rank (ECONOMY). */
export const RESET = { price: 400 };

/**
 * Echoes: the fallen, bound to fight beside you. A remnant lingers where an
 * enemy dies; binding it costs mana. Bosses resist, and allow a few tries.
 */
/** A heavy blow (sword, spear, any skill) breaks a small enemy's wind-up. Bosses and big enemies shrug it off. */
export const STAGGER = { maxRadius: 18, time: 0.45 };
/** How long a fallen enemy lies where it fell. */
export const CORPSE = { time: 1.6, sink: 0.5 };

/**
 * Nightmare: offered once New Game+ has been finished to its last cycle.
 * Everything is tougher still, bosses fight as if already wounded and act
 * sooner, death costs double, and kills pay and drop twice as much.
 */
export const NIGHTMARE = { hp: 2, dmg: 1.5, reward: 2, drop: 2, deathLoss: 2, bossPace: 0.7 };

/** New Game+: the story again with everything kept, against stronger enemies that pay more. */
export const NGPLUS = { max: 3, harder: 0.6, reward: 0.5 };

/**
 * The tower: one room a floor, without end. Every tenth floor climbs a rank
 * (and stays at S from floor 51), and within a rank each floor is a little
 * harder than the last. Every fifth floor is a boss, and pays out.
 */
export const TOWER = { openRank: "C" as Rank, bossEvery: 5, floorsPerRank: 10, perFloor: 0.07, pack: 3, packGrow: 0.3, maxPack: 9, rest: 2.5, gold: 60 };

/**
 * The time trial: the tower against a clock. Each floor cleared buys time;
 * when the clock runs out the climb ends and everything earned is kept.
 */
export const CLOCK = { start: 90, perFloor: 15, perBoss: 30, title: 15 };

/**
 * The boss rush: every rank's master in turn, all at Rank S strength, with a
 * short breath and a little health between. Opens once the story is told.
 */
export const RUSH = {
  rest: 3,
  heal: 0.3,
  gold: 4000,
  /** Each round's masters, by the rank whose boss they are: six alone, then pairs, then three at once. */
  rounds: [["E"], ["D"], ["C"], ["B"], ["A"], ["S"], ["D", "C"], ["B", "A"], ["C", "A", "S"]] as Rank[][],
};

/**
 * The weekly boss rush: the ten masters met nowhere else, in an order and
 * groupings drawn from the week alone, so every hunter faces the same rush
 * that week. Five alone, then a pair, then three at once: each master once.
 * Opens with the classic rush. A first clear each week pays Ledger Marks.
 */
export const RUSH_WEEK = {
  rest: 4,
  heal: 0.35,
  gold: 6000,
  marks: 25,
  /** How many masters stand in each round; the sizes add up to the ten masters. */
  rounds: [1, 1, 1, 1, 1, 2, 3],
  /**
   * Masters fought together are each made weaker, by how many share the round
   * (index = masters in the round), so a pair or trio is a climax, not a wall.
   * Health and hit are both scaled; the Eclipse Twins count as one master.
   */
  crowdHp: [1, 1, 0.6, 0.45],
  crowdDmg: [1, 1, 0.85, 0.75],
  /** The ten masters, each counted once; the Eclipse Twins come as a pair under Lumen. */
  masters: ["tidewarden", "ashduelist", "hierophant", "thornmother", "lumen", "magistrate", "herald", "gravewyrm", "choir", "forgeheart"] as EnemyKind[],
};

/**
 * Each weekly master's own tuning, in its own block (src/game/bosses/<id>.ts
 * reads it). Damage figures are shares of the hunter's health or multiples
 * of the master's blow, as each block says.
 */
export const WEEKLY_BOSSES = {
  tidewarden: {
    /** Seconds of walking between moves, in each stage. */
    every: [1.6, 1.35, 1.15],
    /** It walks in until this close, and thrusts only from within `thrustFrom`; it charges from farther than `chargeFrom`. */
    near: 230,
    thrustFrom: 430,
    chargeFrom: 280,
    /**
     * Trident: two quick thrusts, then a held one that reaches farther and lands late.
     * Warnings and gaps in seconds, lengths in pixels, damage as multiples of its blow.
     */
    thrust: { warn: 0.6, gap: 0.6, warn2: 0.5, len: 280, width: 56, dmg: 0.8, holdWarn: 1.2, holdLen: 480, holdWidth: 76, holdDmg: 1.3, ringDmg: 0.6 },
    /**
     * Tide wall: columns of water cross the room one after another, each broken by the same gap.
     * The first column lands after `warn`; each next `step` later. From stage 2 a second wave
     * comes back the other way with its gap at least `apart` from the first.
     */
    wave: { warn: 1.3, step: 0.14, width: 110, gap: 190, dmg: 1.1, second: 0.5, apart: 300, near: 220 },
    /** Whirlpool: pulls the hunter toward a point while bubbles burst, then the heart of it drains. */
    whirl: { time: 3.4, radius: 340, pull: 115, core: 115, coreDmg: 1.4, bubbles: 6, bubbleR: 68, bubbleFirst: 0.9, bubbleGap: 0.36, bubbleDmg: 0.7, recover: 0.7 },
    /** Breaker charge: a wind-up along a drawn lane, then it runs the lane; from stage 2 a ring breaks where it stops. */
    charge: { windup: 0.9, run: 0.32, len: 660, width: 84, dmg: 1.1, ringDmg: 0.6, recover: 0.8 },
    /** Undertow: two rings of slow bolts, the second turned half a step. */
    volley: { n: 12, perStage: 2, speed: 225, dmg: 0.5, gap: 0.45 },
    /**
     * Flood (last stage): half the room (top or bottom, `depth` deep) floods after `warn`,
     * then stays shallow (slowing) for `shallows` seconds. Each flood takes the other half.
     */
    flood: { warn: 2.3, depth: 420, band: 105, dmg: 1.3, shallows: 4.5, poolR: 125 },
  },

  /**
   * Vesk, the Ashen Duelist (weekly/ashduelist.ts). Blows are multiples of
   * his own hit; reaches and widths in room units; times in seconds.
   */
  ashduelist: {
    /** He closes to this distance, then circles there choosing a move. */
    range: 200,
    /** Seconds between moves in each stage. */
    rest: [0.95, 0.8, 0.65],
    /** Held Cut: the wind-up is held for a varying time (min to max); he follows the hunter for the first `aim` share, then the cone is fixed. */
    cut: { min: 0.75, max: 1.7, aim: 0.4, half: 1.0, reach: 170, mult: 1.1 },
    /** Ember Flurry: hits in each stage, each with its own cone wind-up and a step forward. */
    flurry: { hits: [3, 4, 5], wind: 0.5, step: 60, half: 0.75, reach: 140, mult: 0.5 },
    /** Backstep then lunge: the hop back, the wind-up with its line drawn, the run's speed and length. */
    lunge: { back: 170, hop: 0.25, wind: 0.8, speed: 1250, len: 640, mult: 0.9 },
    /** Ash Guard: how long the stance is held, the wait before another, and the riposte it answers a blow with. */
    guard: { time: 1.4, cd: 8, wind: 0.5, half: 1.15, reach: 185, mult: 1.25, open: 0.9 },
    /** Rising Ember (from the second stage): a leap onto a marked spot. */
    leap: { air: 1.0, radius: 125, mult: 1.0 },
    /** Ash lines (last stage): every cut leaves a burning band that bursts this long after. */
    ash: { warn: 0.95, len: 360, width: 48, mult: 0.6 },
    /** Seconds the other masters wait after one of his big moves, when several are up. */
    lull: 2.2,
    /** Rests between moves are this much longer while other masters share the floor. */
    crowd: 1.6,
  },

  hierophant: {
    // Everything it does falls on a beat. Damage is a multiple of its blow.
    /** Seconds per beat in each stage: the measure quickens as it weakens. */
    beat: [0.7, 0.58, 0.5],
    /** Each great bell that lands in the last stage quickens it by this, down to `fastest`. */
    quicken: 0.02,
    fastest: 0.48,
    /** Beats in a measure; patterns start on the first (the downbeat). */
    measure: 4,
    /** Chance of a resting measure (it only walks) between patterns, by stage. */
    rest: [0.3, 0.2, 0.1],
    /** Keeps this far from the hunter while it rests. */
    keep: 290,
    /** The single and double toll: one long ring each, to dash through or stand beyond. */
    toll: { dmg: 1.0, speed: 330, maxR: 700 },
    /** Triple time: three quick short rings on consecutive beats; back off past their reach. */
    triple: { dmg: 0.55, speed: 430, maxR: 380 },
    /** Bell posts it raises; each rings on the third beat of every measure until broken. */
    bells: { count: [2, 3, 3], max: 4, dmg: 0.5, speed: 280, maxR: 290, from: 170 },
    /** The procession: chimes landing in a line toward the hunter, half a beat apart. */
    procession: { count: 7, gap: 100, radius: 72, dmg: 0.9 },
    /** The hymn: a fan of notes that hang for two beats, then fly. */
    hymn: { count: 9, spread: 1.6, speed: 310, dmg: 0.55 },
    /** The censer swing, when the hunter is close: a circle round it, landing two beats later. */
    censer: { reach: 210, radius: 160, dmg: 1.1 },
    /** The great bell (last stage): dropped on the hunter, a whole measure's warning. */
    great: { radius: 220, dmg: 1.8, ring: 0.7 },
    /** A broken bell post costs it its next measure: it reels, discordant. */
    discord: 1,
  },

  /**
   * The Thornmother: a slow rooted master that fights with the floor. Damage
   * figures are multiples of her own blow (115 at base). Her seeds lie still
   * before their root circle shows, so a seed is a warning twice over.
   */
  thornmother: {
    /** Seconds between moves, by stage. */
    every: [1.5, 1.3, 1.1],
    /** Walks in no closer than this; she is a caster, not a brawler. */
    keep: 190,
    /** Seeds: thrown about the hunter, they lie still, then show a root circle, then erupt into thorns. */
    seeds: { count: [4, 5, 6], lie: 0.5, warn: 0.9, radius: 72, scatter: 170, damage: 0.6, gap: 0.12 },
    /** Thorn patches the roots leave: they slow, and prick for a share of the blow every so often. */
    thorns: { radius: 68, life: 7, prick: 0.13, max: 16 },
    /** Vine lash: a line of roots tearing out of the floor toward the hunter, one after another. */
    lash: { count: 8, spacing: 82, radius: 50, warn: 0.7, step: 0.08, damage: 0.8, fan: [1, 2, 3], spread: 0.42 },
    /** Thicket (stage two on): a ring of roots round the hunter with one gap, and one under them. Leave by the gap. */
    thicket: { ring: 175, count: 12, gap: 2, radius: 58, centre: 95, warn: 1.15, damage: 0.8 },
    /** Bramble burst: rears up and bursts thorns all round her when the hunter stays close. */
    burst: { range: 175, radius: 165, windup: 0.8, damage: 0.85 },
    /** Sproutlings: small biters grown from the floor, never more than `cap` at once; they wither when she falls. */
    sprout: { cap: [2, 3, 4], per: 2, rise: 0.9, hp: 0.035, damage: 0.4 },
    /**
     * Bloom: from her second stage she roots and grows a bud a way off. Break it
     * within `time` seconds or it opens, mends her by `heal` of her health and
     * throws a ring. Broken, she wilts and stands open for `stun` seconds.
     */
    bloom: { time: 6, budHp: 0.07, near: 260, far: 420, heal: 0.1, ring: 0.6, stun: 2.6, every: 3 },
    /**
     * Closing hedge, in her last stage: thorns grow in from every wall at
     * `speed` px a second to `inset` (less when other masters share the room),
     * hurting and shoving back whoever touches them, until she is hurt below
     * `wilt` of her health. The inner edge is shown `lead` seconds ahead.
     */
    hedge: { speed: 22, inset: 250, shared: 150, wilt: 0.12, damage: 0.35, push: 520, lead: 1.5 },
    /** Seconds of quiet given to the other masters after one of her big moves. */
    lull: 3,
  },

  /**
   * The Eclipse Twins (weekly/twins.ts): Lumen bright and close, Umbra dark
   * and far. They share one stage, from both their health together. Blows
   * are multiples of the twin's own hit.
   */
  twins: {
    lumen: {
      /** She closes to this distance before choosing a move. */
      range: 150,
      rest: [1.0, 0.85, 0.7],
      /** Sunstep: a line drawn, then a dash along it. */
      dash: { wind: 0.65, speed: 1150, len: 420, mult: 0.8 },
      /** Radiant Arc: a wide cone. */
      arc: { wind: 0.65, half: 1.05, reach: 160, mult: 0.9 },
      /** Light marks for her sister to break: count in each stage, spread round the hunter, warning before they burst. */
      marks: { count: [3, 4, 5], spread: 230, radius: 95, warn: 1.9, mult: 0.85 },
    },
    umbra: {
      /** She keeps about this far from the hunter. */
      range: 360,
      rest: [1.35, 1.15, 0.95],
      /** Night bolts: a warned fan. */
      bolts: { n: [3, 4, 5], spread: 0.3, speed: 300, mult: 0.5 },
      /** Shade Step: vanish, the landing marked, and (from the second stage) a ring of bolts on arrival. */
      blink: { wait: 0.7, ring: 8, speed: 220, mult: 0.4 },
      /** Umbral Ring: an expanding ring from where she stands. */
      ring: { speed: 280, maxR: 560, mult: 0.6 },
    },
    /** Eclipse Swap: both glow, then trade places; Lumen dashes from her new place. */
    swap: { wind: 0.75, cd: 9 },
    /** When one twin falls this low (share of her own health), her sister swaps her out of reach, once a stage. */
    cover: { below: 0.35, inv: 1.2 },
    /** A twin left alone rests this much less between moves for the rest of the fight. */
    enraged: 0.7,
    lull: 2.2,
    /** Rests between moves are this much longer while other masters share the floor. */
    crowd: 1.6,
  },

  magistrate: {
    // It rules the floor as a grid. Damage is a multiple of its blow.
    /** The docket: the floor's columns and rows. */
    cols: 7,
    rows: 5,
    /** Seconds between moves, by stage. */
    every: [2.4, 2.0, 1.7],
    /** Warnings shrink by this share in the last stage (never under kit.MIN_WARN). */
    hurry: 0.8,
    /** Sweeping sentence: rows (or columns) strike one after another from one wall. */
    sweep: { warn: 1.1, gap: 0.42, dmg: 0.9 },
    /** Checkerboard: half the cells, then the other half. */
    checker: { warn: 1.25, gap: 0.95, dmg: 0.9 },
    /** The verdict: the hunter's row and column, then again where they went. */
    cross: { warn: 1.0, again: 0.75, dmg: 1.0 },
    /** Stay of execution: bolts fly, stop in the air, then resume toward where the hunter was. */
    stay: { count: 8, spread: 1.7, speed: 260, fly: 0.45, hold: 1.1, resume: 470, dmg: 0.55 },
    /** The gavel, when the hunter is close: a slam round it, then a ring. */
    gavel: { reach: 220, radius: 170, warn: 0.9, dmg: 1.2, ring: 0.6 },
    /** The pendulum (last stage): swings across the room from above the top wall. */
    pendulum: { pivotY: -260, length: 760, arc: 0.78, period: 4.6, bob: 58, warn: 1.6, swing: 12, rest: 7, dmg: 0.9 },
  },

  herald: {
    // Lightning, mostly where the hunter is going. Damage is a multiple of its blow.
    /** Seconds between moves, by stage. */
    every: [2.2, 1.9, 1.6],
    /** Keeps this far from the hunter between moves. */
    keep: 260,
    /** Forecast: strikes where the hunter will be `lead` seconds from now, one after another. */
    forecast: { count: [3, 4, 5], gap: 0.36, lead: 0.8, maxLead: 260, radius: 95, warn: 0.85, dmg: 0.9 },
    /** Lightning rods: planted, then chained together by arcs every `every` seconds. */
    rods: { count: [3, 3, 4], life: 15, every: 3.0, warn: 0.95, width: 46, dmg: 0.8, max: 4 },
    /** Skyline: a line drawn through the hunter to the wall; it rides the bolt along it. */
    skyline: { warn: 0.85, width: 70, dmg: 1.2, after: 5, afterR: 70, afterWarn: 0.6 },
    /** The eye of the storm: a drifting safe circle while the rest of the room is struck. */
    eye: { radius: 160, drift: 55, first: 1.7, gap: 1.35, pulses: 3, dmg: 1.1 },
    /** Thunderclap, when the hunter is close: a circle round it, then a ring. */
    clap: { reach: 200, radius: 150, warn: 0.75, dmg: 1.0 },
    /** Static: a fan of slow, slightly homing bolts. */
    stat: { count: 7, spread: 1.1, speed: 290, home: 0.7, dmg: 0.5 },
    /** The second storm (last stage): a cloud that drifts and throws forecast strikes on its own. */
    storm: { every: 2.6, drift: 70, radius: 80, warn: 0.9, dmg: 0.7 },
  },

  gravewyrm: {
    /** Seconds of slithering between moves, in each stage. */
    every: [1.5, 1.3, 1.1],
    /** It slithers in until this close; it bites from within `biteFrom`, sweeps within `sweepFrom`. */
    near: 170,
    biteFrom: 420,
    sweepFrom: 230,
    /**
     * Burrow: it digs in (`dig` s), then a tremor follows the hunter underground at `speed`
     * for `chase` s; it stops, the ground over it is warned for `warn` s, and it bursts out.
     * From stage 2 a ring breaks from the hole; in the last stage a second tremor follows too.
     */
    burrow: { dig: 0.6, chase: 2.4, speed: 205, warn: 0.85, radius: 125, dmg: 1.3, ringDmg: 0.6, rise: 0.9, decoyFrom: 260 },
    /** Tail sweep: blasts along an arc in front of it, one after another. */
    sweep: { warn: 0.7, step: 0.08, n: 6, reach: 150, r: 72, arc: 2.2, dmg: 0.9 },
    /** Venom: globs land round the hunter and leave poison pools. */
    spit: { n: 3, perStage: 1, warn: 1.0, gap: 0.22, r: 82, spread: 210, dmg: 0.7, pool: 5 },
    /** Bite: a lunge along a drawn lane. */
    bite: { windup: 0.75, run: 0.25, len: 380, width: 86, dmg: 1.1, recover: 0.7 },
    /**
     * Collapse (from stage 2): the floor is cut into tiles that fall in a pattern, a checkerboard
     * in two waves or rings from the wyrm outward. The first tiles fall after `warn`, the next `next` later.
     */
    collapse: { cols: 7, rows: 5, warn: 1.5, next: 1.4, dmg: 1.2 },
  },

  /**
   * The Mirror Choir (weekly/choir.ts): one real singer and its mirror
   * copies. Only the real one can be hurt; the copies cast no shadow, and it
   * always sings a beat after its copies. Blows are multiples of its hit.
   */
  choir: {
    /** Singers on the floor in each stage, the real one among them. */
    singers: [3, 4, 5],
    /** The singers stand this far from the hunter, spaced evenly round them. */
    orbit: 330,
    rest: [1.2, 1.0, 0.85],
    /** Mirror Split: the cast before the copies appear. */
    split: { cast: 1.0 },
    /** The real singer starts each song this long after its copies. */
    late: 0.22,
    /** Refrain: each singer's fan of warned bolts; copies sing it mirrored. */
    volley: { n: 4, spread: 0.3, speed: 250, mult: 0.4, cast: 0.6 },
    /** Sung ring: the real singer and one copy each send out a ring. */
    ring: { speed: 260, maxR: 520, mult: 0.55, cast: 0.7 },
    /** Echo Canon (from the second stage): the singers in turn mark the hunter's spot. */
    canon: { gap: 0.35, warn: 0.9, radius: 90, mult: 0.6, cast: 0.6 },
    /** A copy struck shatters: its shards burst out as a short ring after a warning. */
    shards: { wait: 0.5, speed: 260, maxR: 170, mult: 0.35 },
    /** After a copy breaks, the choir holds its song this long. */
    silence: 1.2,
    /** Closing Chord (last stage): a ring round the hunter that closes in, with one gap that faces the real singer. */
    chord: { warn: 1.2, from: 440, speed: 175, gap: 0.42, width: 22, mult: 1.0, cast: 0.8 },
    lull: 2.2,
    /** Rests between moves are this much longer while other masters share the floor. */
    crowd: 1.6,
  },

  forgeheart: {
    /** Seconds of lumbering between moves, in each stage. */
    every: [1.7, 1.45, 1.25],
    /** It walks in until this close; it backhands from within `swingFrom`. */
    near: 150,
    swingFrom: 230,
    /**
     * Fault slam: both fists come down (warned under it for `windup` s), and cracks run out
     * from it in `lines` lines, erupting one blast after another. From stage 2 every
     * `poolEvery`th blast leaves molten ground for `pool` seconds.
     */
    slam: { windup: 1.0, r: 150, dmg: 1.2, lines: [3, 4, 5], spread: 0.42, n: 7, gap: 92, blastR: 54, first: 0.55, step: 0.11, crackDmg: 0.9, poolEvery: 3, pool: 6, recover: 0.6 },
    /**
     * Furnace breath: it draws breath for `time` s, pulling the hunter in, then breathes fire
     * in a cone fixed where it faced when it began (bands fanned `spread` apart).
     */
    inhale: { time: 1.7, radius: 560, pull: 120, bands: 5, spread: 0.2, len: 470, width: 78, dmg: 1.4, recover: 0.8 },
    /**
     * Ember stomp: rings break from its feet, one after another (how many, by stage). They are
     * further apart than the dash's cooldown, so every one of them can be dashed through.
     */
    stomp: { windup: 0.75, rings: [2, 2, 3], gap: 1.05, dmg: 0.75, recover: 0.5 },
    /** Backhand: a blow in front of it. */
    swing: { windup: 0.8, r: 140, ahead: 90, dmg: 1.2, recover: 0.5 },
    /**
     * Open core (last stage): meteors fall round the hunter for `time` s while its core is open
     * and it takes MARK.vulnerable times the damage. It may open again after `again` s.
     */
    core: { time: 6, every: 0.5, warn: 1.1, r: 88, around: 240, dmg: 0.9, again: 14 },
  },
};

/**
 * Boss floors of the tower and the time trial: from floor 20 every tenth
 * floor holds two masters, and from floor 40 three. With more than one boss
 * up, their big moves take turns, at least `lull` seconds apart.
 */
export const MULTI = { pairFrom: 20, trioFrom: 40, every: 10, lull: 2.2 };

/**
 * A mythic's ultimate, on Y. Seconds to recharge; each kill shortens the
 * wait. The numbers for each are beside it.
 */
export const ULT = {
  charge: 90,
  perKill: 1,
  ashen: { slashes: 5, gap: 0.14, width: 46, mult: 3.2, iframes: 1.1 },
  twin: { strikes: 12, gap: 0.06, reach: 320, radius: 46, mult: 1.8 },
  trial: { delay: 0.3, width: 70, mult: 7 },
  crown: { time: 10 },
  seal: { stun: 3, delay: 3 },
  mantle: { time: 5, radius: 240, knock: 600 },
  wave: { delay: 0.45, base: 3, low: 6 },
  favour: { mark: 10 },
  quill: { delay: 1.1, mult: 9 },
};

/**
 * The ultimate showcase, played from the board: inert targets in a ring,
 * the hunter untouchable. The ultimate is used `lead` seconds in, and the
 * scene ends `after` seconds later (or at once with Space, Enter or a click).
 */
export const PRACTICE = {
  lead: 1.2,
  after: 4.5,
  ring: 230,
  hp: 1e7,
  dummies: ["brute", "charger", "swarmer", "shooter", "brute", "knight"] as EnemyKind[],
  /** Echoes lent for the Hollow Court when the hunter has none of their own. */
  echoes: ["knight", "assassin", "brute", "shooter"] as EnemyKind[],
  /**
   * Seconds the closing card with the ultimate's numbers stays up. Long
   * enough to read three lines of numbers; Space, Enter or a click closes it sooner.
   */
  card: 8,
  /** Seconds a foe's blow at the hunter is warned on the ground before it lands. */
  tell: 0.8,
  /** Seconds a foe holds its swing after the blow. */
  swing: 0.35,
};

/**
 * The training ground: dummies that never fall, a damage meter, free
 * cooldowns. Nothing is earned or lost there. `window` is how many seconds
 * the meter's damage per second looks back over.
 */
export const TRAIN = {
  window: 5,
  /** A dummy's health; it is filled again whenever it drops under `refill` of it. */
  hp: 1e6,
  refill: 0.5,
  /** The still dummy and the striking dummy stand here (share of the room). */
  still: { x: 0.64, y: 0.36 },
  striker: { x: 0.64, y: 0.78 },
  /** The moving dummy walks an oval round this point, this fast (radians a second). */
  loop: { x: 0.3, y: 0.5, rx: 150, ry: 210, speed: 0.55 },
  kinds: { still: "colossus", moving: "charger", striker: "knight" } as Record<string, EnemyKind>,
  /** The striking dummy: a warned ring under the hunter every `every` seconds, warned for `warn`. */
  every: 3,
  warn: 1,
  radius: 85,
  /**
   * It strikes only at a hunter this close to it, so working on the other two
   * is not interrupted by blows from across the room.
   */
  reach: 220,
  /** Its blow is this share of a rank's knight's hit: a lesson, not a fight. */
  hit: 0.6,
  /** The ultimate's cooldown in the training ground. */
  ultCd: 3,
};

/** Kills of a kind that unlock its lore and then each damage bonus. Bosses need a tenth. */
export const BESTIARY = { lore: 10, tiers: [50, 150, 500], bonus: [0.1, 0.2, 0.3], bossShare: 0.1 };

/**
 * The struck lines: five hidden pages, then four glyph stones on floor 13 of
 * the tower, struck in order, open the Redactor's margin.
 */
export const LINES = { count: 5, floor: 13, stillFor: 60, towerFloor: 30, stoneRadius: 36, rest: 40, level: 60 };

/** The Redactor's moves. Damage is a share of the hunter's health where it says so; erasure and strikethrough kill outright. */
export const REDACTOR = {
  /** Seconds between moves in each stage, and the breath after a stage begins. */
  every: [3.4, 2.7, 2.0],
  grace: 3,
  stages: [0.66, 0.33],
  erasure: { warn: 2.5, safe: 3, radius: 72 },
  strike: { warn: 1.5, speed: 1150, thick: 34 },
  quills: { count: 5, speed: 300, turn: 2.2, life: 5, share: 0.18 },
  bars: { count: 5, warn: 1, gap: 0.3, width: 70, share: 0.35 },
  footnote: { warn: 1.1, radius: 130, share: 0.3 },
  melee: { range: 90, windup: 0.7, radius: 120, share: 0.3 },
  /** The last stage: the floor closes in to this radius and hurts anyone outside it. */
  // Starts beyond the room's farthest corner (about 832 from the middle), so
  // nobody is hurt the moment it appears; it closes in from there.
  shrink: { from: 880, to: 360, time: 27, share: 0.1 },
};

export function towerRank(floor: number): Rank {
  return RANK_IDS[Math.min(RANK_IDS.length - 1, Math.floor((floor - 1) / TOWER.floorsPerRank))];
}

/** Actions that can be moved to another key: the key each has by default, and its name. */
export const BINDABLE: [string, string][] = [
  ["KeyW", "Move up"],
  ["KeyS", "Move down"],
  ["KeyA", "Move left"],
  ["KeyD", "Move right"],
  ["Space", "Dash"],
  ["KeyQ", "Skill 1"],
  ["KeyE", "Skill 2"],
  ["KeyR", "Skill 3"],
  ["KeyF", "Potion"],
  ["KeyV", "Mana draught"],
  ["KeyB", "Belt item"],
  ["KeyZ", "Next belt item"],
  ["KeyX", "Swap weapon"],
  ["KeyT", "Return Stone"],
  ["KeyG", "Bind a remnant"],
  ["KeyH", "Class power"],
  ["KeyY", "Mythic ultimate"],
  ["KeyJ", "Army orders"],
  ["KeyC", "Status"],
];

/** What the army has been told to do. Guard: fight only what comes this close to the hunter. */
export type ArmyOrder = "hunt" | "guard" | "hold";
export const ORDERS: ArmyOrder[] = ["hunt", "guard", "hold"];
export const ORDER = { guardRadius: 240, holdRange: 420 };
export const ORDER_TEXT: Record<ArmyOrder, string> = { hunt: "HUNT", guard: "GUARD ME", hold: "HOLD HERE" };

/** Calling the army out of the ground, and sending it back. */
export const ARMY = { rise: 0.8, leave: 0.5, cooldown: 1.2 };

export const ECHO = {
  roster: 20,
  bindRange: 90,
  bindMana: 5,
  remnantLife: 8,
  /** Chance per try to bind a boss, before the Intelligence bonus. */
  bossChance: 0.5,
  /** Added to that chance per point of Intelligence above the starting value. */
  bossChancePerInt: 0.01,
  bossTries: 3,
  /** A boss's remnant waits this long, holding the gate open. */
  bossRemnantLife: 30,
  /** Share of the player's own hit an echo deals, before the bonuses below. */
  damage: 0.3,
  /** A boss echo hits this much harder than a common one. */
  bossDamage: 2.2,
  /** An echo bound in a higher gate is stronger for good. */
  rankBonus: { E: 1, D: 1.1, C: 1.2, B: 1.35, A: 1.5, S: 1.7 } as Record<Rank, number>,
};

/** How many echoes can fight at once: two at first, growing to ten by level 60. */
export function echoCap(level: number): number {
  return Math.max(2, Math.min(10, 2 + Math.floor((level - 12) / 6)));
}

/** How many of them may be bosses: one, then two at level 30 and three at 45. */
export function bossEchoCap(level: number): number {
  return level >= 45 ? 3 : level >= 30 ? 2 : 1;
}

/** The class-change rite: waves in a sealed arena. Clearing it grants echoes. */
export const RITE: { waves: EnemyKind[][]; points: number } = {
  waves: [
    ["swarmer", "swarmer", "swarmer", "swarmer", "swarmer", "swarmer"],
    ["charger", "charger", "charger", "shooter", "shooter", "shooter"],
    ["brute", "brute", "healer", "healer", "exploder", "exploder"],
    ["warden", "summoner"],
  ],
  points: 5,
};

/** A gate break: your rank's gate, left alone too long, spills into the city. */
/** A break comes after `days` of neglect, or after every `afterGates` gates closed: the pressure goes somewhere. */
export const BREAK = { days: 3, afterGates: 8, time: 75, every: 10, pack: 4, maxAlive: 10, gold: 100 };

/**
 * A boss entering its second phase roars: it throws the player clear without
 * harm and then waits, so the change is never a free hit on someone in melee.
 */
export const ROAR = { push: 620, pause: 1, radius: 260 };

/** Every shockwave ring shows where it will start for this long before it moves. */
export const RING_WARNING = 0.8;

/**
 * Heat: optional modifiers picked on the Gates tab before a gate. Each adds
 * heat and a share more experience and gold (heat.ts says which is which).
 * The bot plays at heat 0, so none of these touch the balance targets.
 */
export const HEAT_TUNE = {
  /** Sharpened Claws: enemies hit this much harder. */
  fury: 1.25,
  /** Quickened: enemies move and act this much faster. */
  haste: 1.18,
  /** Brittle Step: each dash costs this share of maximum health (never the last point). */
  brittle: 0.03,
  /** Teeming: this share more enemies in each room, each with this share of its health. */
  swarm: { more: 0.5, hp: 0.65 },
  /** Woken Master: the boss starts in its second phase and hits this much harder. */
  woken: 1.15,
  /** Cursed Spoils: drops this much rarer, but rolled from the rank above. */
  cursedDrop: 0.5,
  /** Lightless: how far the light reaches round the hunter, in view pixels (the view draws it). */
  darkRadius: 230,
};

/**
 * Elites: a tougher enemy with one or two affixes. `chance` is per ordinary
 * room (not in the first gate); heat's Gilded Pack puts one in every room.
 * `second` is the chance of a second affix; `drop` the chance it leaves an item.
 */
export const ELITE = { chance: 0.12, hp: 2.2, dmg: 1.1, xp: 2.5, size: 1.15, second: 0.35, drop: 0.3 };

/** What each elite affix does. Every damaging act is warned on the ground first. */
export const AFFIX = {
  /** Shielded: a ward of this share of its health soaks blows before its body does. */
  ward: 0.5,
  /** Vampiric: mends this share of its health a second while this close to the hunter. */
  vampire: { range: 170, heal: 0.05 },
  /** Splitting: on death it breaks into this many smaller copies with this share of its health. */
  split: { count: 2, hp: 0.35, size: 0.8, rest: 0.8 },
  /** Hasting aura: other enemies this close move and act this much faster. */
  haste: { radius: 200, pace: 1.25 },
  /** Frost trail: a patch of slowing frost this often while it moves. */
  frost: { every: 0.55, radius: 40, life: 3.5, max: 10 },
  /** Thorns: every so often it bristles (a warned ring) and spikes burst round it. */
  thorns: { every: 4.5, warn: 0.9, radius: 100, dmg: 0.8 },
  /** Teleporting: marks a spot near the hunter, then appears there and gathers itself. */
  blink: { every: 6, warn: 0.8, near: 110, far: 220, rest: 0.5 },
  /** Summoner: calls lesser enemies to its side after a warning, never more than `max` at once. */
  summon: { every: 9, warn: 1, count: 2, max: 4, rest: 0.9 },
};

/**
 * In-gate encounters: about one gate in three has one, in one of its
 * ordinary rooms. Gold rewards are multiplied by the rank's experience scale.
 */
export const ENCOUNTER = {
  chance: 1 / 3,
  /** A Ledger Thief: flees for `flee` seconds, then makes for a door. */
  thief: { speed: 175, flee: 8, hp: 1.8, gold: 120, reach: 34 },
  /** A rival hunter's echo: a duel in place of the room's pack. */
  rival: { hp: 3, dmg: 1.05, gold: 220 },
  /** A sealed vault: once its seal is broken (E), hold for `time` seconds of waves, then it opens. */
  vault: { time: 20, every: 6, wave: 2, gold: 250, reach: 100 },
  /** A collapsing room: a row or column of floor gives way, warned first. */
  collapse: { cols: 8, rows: 5, warn: 1.4, every: 2.4, grace: 2.5, damage: 16, gold: 150 },
  /** A cursed altar offering a pact for the rest of the gate. */
  altar: { reach: 90 },
  /** A peddler's cart: one ware, for gold, while it stays. */
  cart: { reach: 100, stay: 45, price: 80 },
  /** A chest that may be a mimic. */
  chest: { reach: 80, mimic: 0.35, wake: 0.9, gold: 160, mimicHp: 3 },
};

/**
 * A cursed altar's pacts: the Blood Pact's damage dealt and taken, the
 * Hunger Pact's heal per kill (a share of health), the Restless Pact's dash
 * cooldown multiplier (its price is Brittle Step's cost per dash).
 */
export const PACT = { dealt: 1.4, taken: 1.3, heal: 0.06, dash: 0.5 };

/** The Daily Rift: one seeded gate a day, two heat modifiers from the day, a bonus for the first clear. */
export const RIFT = { unlock: 3, gold: 300, marks: 5, heat: 2 };

/**
 * The plaza of Veyra between gates (hub.ts holds the layout, town.ts the rules).
 * `edge`: how close to the plaza's border the hunter may walk.
 * `talkReach`: how close to Mara or Dov the E prompt is theirs.
 * `faceReach`: within this they turn to watch the hunter.
 * `folkSpeed`: townsfolk stroll, well below a hunter's pace.
 * `folk` / `folkPerRank` / `folkMax`: how many walk the plaza at Rank E, how
 * many more each rank brings, and the most there will ever be.
 * `arrive`: how close an auto-walk must get to its point to count as there.
 * `beside`: how far from the gate portal's ring the hunter steps out after a gate.
 * `leave`: how far past a door's reach (or a portal's ring) the hunter may walk
 * with its board open before the board puts itself away.
 */
export const TOWNLIFE = { edge: 40, talkReach: 80, faceReach: 260, folkSpeed: 55, folk: 6, folkPerRank: 1, folkMax: 10, arrive: 8, beside: 40, personRadius: 16, leave: 40 };

/**
 * Game controllers. `deadzone`: how far a stick must lean before it counts
 * (drift on worn sticks stays below it). `wake`: how far a stick must lean to
 * count as the player picking the controller up. `trigger`: how far a trigger
 * is pulled to count as pressed. `navDelay`/`navRepeat`: seconds before a
 * held direction repeats in a menu, then between repeats. `aimReach`: how far
 * ahead of the hunter the right stick aims. `assistRange`/`assistCone`: with
 * the right stick idle, the nearest foe within this distance and this many
 * radians either side of the way the hunter faces or walks is aimed at.
 */
export const PAD = { deadzone: 0.22, wake: 0.5, trigger: 0.45, navDelay: 0.38, navRepeat: 0.12, aimReach: 220, assistRange: 420, assistCone: 0.7 };
