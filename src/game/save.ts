import { CLASSES, CLASS_IDS, LINES, NGPLUS, ECHO, KINDS, RANK_IDS, SKILL_IDS, SKILL_RANK, type ClassId, type EnemyKind, type Rank, type SkillId } from "./config";
import { CUTSCENES } from "./cutscenes";
import { HINTS, oldHints } from "./hints";
import { SIDES, type Dungeon, type RoomNode } from "./dungeon";
import {
  BAG,
  BAG_IDS,
  baseOf,
  DROPS,
  EQUIP_SLOTS,
  FLASK,
  itemDef,
  makeItem,
  MYTHICS,
  PERK_COUNT,
  has,
  PERKS,
  perksOf,
  POWERS,
  SHOP_POOL,
  STONE,
  SUPPLY_IDS,
  TITLES,
  type PowerId,
} from "./items";
import { newProfile, newRun, refreshDerived, SPECIALS } from "./profile";
import { cleanHeat, parseHeatFields } from "./heat";
import { resumeEncounter } from "./encounters";
import { MAIN, OLD_MAIN, SIDE } from "./quests";
import type { GateSnapshot, Profile, World } from "./state";
import { BASE_STAT, LEVEL_CAP, newProgress, STAT_KEYS, type Progress } from "./stats";
import { repeatable } from "./town";
import { resumeGate, snapshotGate } from "./world";
import { parseLoop } from "./loop";

/** Save format, validation and migration. Storage itself lives in the shell. */

/** 2 adds hunter rank, skill ranks, the class, echoes and gate breaks. */
/** 4 adds perked items, a second weapon slot, more consumables, the flask and mythics. */
/** 5 lengthens the main quest chain and adds the story's ending. */
export const SAVE_VERSION = 5;
export const SAVE_KEY = "gatebound.save";

export interface SaveData {
  v: number;
  prog: Progress;
  profile: Profile;
  /** A gate in progress, resumed from the start of its current room. */
  gate: GateSnapshot | null;
}

export function toSave(w: World): SaveData {
  return JSON.parse(JSON.stringify({ v: SAVE_VERSION, prog: w.player.prog, profile: w.profile, gate: snapshotGate(w) }));
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A whole number within bounds, or the fallback when the value is unusable. */
function int(v: unknown, lo: number, hi: number, fallback: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.min(hi, Math.max(lo, Math.floor(v)));
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/**
 * An owned item as it should be: a known base, and only perks that exist,
 * fit its slot, and number no more than its rarity allows. Null if the base is unknown.
 */
function cleanItem(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const def = itemDef(raw);
  if (!def) return null;
  const perks = [...new Set(perksOf(raw))].filter((p) => PERKS[p].slots.includes(def.slot));
  return makeItem(def.id, def.unique ? [] : perks.slice(0, PERK_COUNT[def.rarity]));
}

const cleanItems = (v: unknown): string[] => (Array.isArray(v) ? v.map(cleanItem).filter((x): x is string => x !== null) : []);

/** A gate in progress, or null if any part of it does not hold together. */
function parseGate(raw: unknown): GateSnapshot | null {
  if (!isObj(raw) || !isObj(raw.dungeon) || !isObj(raw.run)) return null;
  const rank = raw.rank as Rank;
  if (!RANK_IDS.includes(rank) || (raw.kind !== "normal" && raw.kind !== "key")) return null;
  const rd = raw.dungeon;
  if (!Array.isArray(rd.rooms) || rd.rooms.length === 0 || rd.rooms.length > 64) return null;

  const count = rd.rooms.length;
  const kinds = ["start", "normal", "boss", "trial"];
  const rooms: RoomNode[] = [];
  for (let i = 0; i < count; i++) {
    const r: unknown = rd.rooms[i];
    if (!isObj(r) || r.id !== i || !kinds.includes(r.kind as string) || !isObj(r.doors)) return null;
    const doors: RoomNode["doors"] = {};
    for (const s of SIDES) {
      const to = r.doors[s];
      if (to === undefined) continue;
      if (typeof to !== "number" || !Number.isInteger(to) || to < 0 || to >= count || to === i) return null;
      doors[s] = to;
    }
    const spawns = strings(r.spawns);
    if (spawns.length > 12 || spawns.some((k) => typeof k !== "string" || !has(KINDS, k))) return null;
    rooms.push({
      id: i,
      gx: int(r.gx, -99, 99, 0),
      gy: int(r.gy, -99, 99, 0),
      doors,
      kind: r.kind as RoomNode["kind"],
      depth: int(r.depth, 0, 99, 0),
      cleared: r.cleared === true,
      visited: r.visited === true,
      spawns: spawns as EnemyKind[],
    });
  }
  const dungeon: Dungeon = { rank, rooms, startId: int(rd.startId, 0, count - 1, 0), bossId: int(rd.bossId, -1, count - 1, -1) };
  const roomId = raw.roomId;
  if (typeof roomId !== "number" || !Number.isInteger(roomId) || roomId < 0 || roomId >= count) return null;

  const rr = raw.run;
  const run = newRun();
  run.gold = int(rr.gold, 0, 1e9, 0);
  run.keys = int(rr.keys, 0, 99, 0);
  run.items = cleanItems(rr.items).slice(0, DROPS.bagSize);
  run.usedPotion = rr.usedPotion === true;
  run.tookDamage = rr.tookDamage === true;
  run.overLevel = rr.overLevel === true;
  // Books found in the gate, and the basic attacks used in it (a struck line hangs on that count).
  run.books = strings(rr.books).filter((id): id is SkillId => (SKILL_IDS as string[]).includes(id)).slice(0, 12);
  run.swings = int(rr.swings, 0, 1e9, 0);

  return {
    rank,
    kind: raw.kind,
    sealed: raw.sealed === true,
    bossDead: raw.bossDead === true,
    dungeon,
    roomId,
    run,
    hp: int(raw.hp, 1, 1e6, 1),
    mana: int(raw.mana, 0, 1e6, 0),
    heat: cleanHeat(raw.heat),
    encounter: resumeEncounter(raw.encounter, dungeon.rooms),
  };
}

/**
 * Turn untrusted data (storage, an imported file) into a valid save.
 * Unknown items and out-of-range numbers are dropped or clamped; data from a
 * newer version, or that is not a save at all, gives null.
 */
export function parseSave(raw: unknown): SaveData | null {
  if (!isObj(raw) || typeof raw.v !== "number" || raw.v < 1 || raw.v > SAVE_VERSION) return null;
  if (!isObj(raw.prog) || !isObj(raw.profile)) return null;
  // Version 1 saves simply lack the version 2 fields, which then take their
  // defaults below: Rank E, skills at rank 1, no class, no echoes.

  const rp = raw.prog;
  const prog = newProgress();
  prog.level = int(rp.level, 1, LEVEL_CAP, 1);
  prog.xp = prog.level >= LEVEL_CAP ? 0 : int(rp.xp, 0, 1e9, 0);
  prog.points = int(rp.points, 0, 999, 0);
  const rs = isObj(rp.stats) ? rp.stats : {};
  for (const k of STAT_KEYS) prog.stats[k] = int(rs[k], BASE_STAT, 999, BASE_STAT);

  const rf = raw.profile;
  const profile = newProfile();
  profile.gold = int(rf.gold, 0, 1e9, 0);
  profile.potions = int(rf.potions, 0, 99, 0);
  profile.introSeen = rf.introSeen === true;
  profile.gatesCleared = int(rf.gatesCleared, 0, 1e9, 0);
  profile.keys = int(rf.keys, 0, 99, 0);
  profile.stones = int(rf.stones, 0, STONE.max, 0);
  profile.penaltyPending = rf.penaltyPending === true;
  profile.breakPending = rf.breakPending === true;
  profile.lastClear = int(rf.lastClear, 0, 1e7, 0);
  profile.classUnlocked = rf.classUnlocked === true;
  if (RANK_IDS.includes(rf.hunterRank as Rank)) profile.hunterRank = rf.hunterRank as Rank;
  const rsk = isObj(rf.skillRanks) ? rf.skillRanks : {};
  for (const id of SKILL_IDS) profile.skillRanks[id] = int(rsk[id], 1, SKILL_RANK.max, 1);
  if (Array.isArray(rf.echoes)) {
    for (const e of rf.echoes.slice(0, ECHO.roster) as unknown[]) {
      if (!isObj(e) || typeof e.kind !== "string" || !has(KINDS, e.kind) || !RANK_IDS.includes(e.rank as Rank)) continue;
      profile.echoes.push({ kind: e.kind as EnemyKind, rank: e.rank as Rank, active: e.active === true });
    }
  }
  // The loadout: four slots, each a known skill or empty, no skill twice.
  if (Array.isArray(rf.loadout)) {
    const seen = new Set<string>();
    profile.loadout = profile.loadout.map((_, i) => {
      const id = (rf.loadout as unknown[])[i];
      if (typeof id !== "string" || !SKILL_IDS.includes(id as SkillId) || seen.has(id)) return null;
      seen.add(id);
      return id as SkillId;
    });
  }
  // Echoes need the class; without it a save cannot hold any.
  if (!profile.classUnlocked) profile.echoes = [];

  // Older saves have no shop or daily quest: they keep the defaults, and the
  // first day rollover fills them in.
  if (isObj(rf.shop)) {
    profile.shop.day = int(rf.shop.day, 0, 1e7, 0);
    profile.shop.rerolls = int(rf.shop.rerolls, 0, 99, 0);
    profile.shop.stock = cleanItems(rf.shop.stock).filter((x) => SHOP_POOL.includes(baseOf(x)));
  }
  if (isObj(rf.daily)) {
    profile.daily = {
      day: int(rf.daily.day, 0, 1e7, 0),
      kills: int(rf.daily.kills, 0, 1e6, 0),
      rooms: int(rf.daily.rooms, 0, 1e6, 0),
      gates: int(rf.daily.gates, 0, 1e6, 0),
      done: rf.daily.done === true,
    };
  }

  const re = isObj(rf.equipped) ? rf.equipped : {};
  for (const slot of EQUIP_SLOTS) {
    const owned = cleanItem(re[slot]);
    // Both weapon slots take weapons; the others take their own kind.
    if (owned && itemDef(owned)!.slot === (slot === "weapon2" ? "weapon" : slot)) profile.equipped[slot] = owned;
  }
  profile.activeWeapon = rf.activeWeapon === 1 && profile.equipped.weapon2 ? 1 : 0;
  if (!profile.equipped.weapon && profile.equipped.weapon2) profile.activeWeapon = 1;
  // Drops can repeat, so the bag may hold several of one thing; it only has a size.
  // Mythics and taken-off gear may overfill the bag; a load must never drop them.
  // The cap only stops a hostile save from carrying thousands.
  profile.inventory = cleanItems(rf.inventory).slice(0, DROPS.bagSize * 4);

  const rb = isObj(rf.bag) ? rf.bag : {};
  for (const id of BAG_IDS) profile.bag[id] = int(rb[id], 0, BAG[id].max, 0);
  if (isObj(rf.flask)) {
    profile.flask.size = int(rf.flask.size, FLASK.start, FLASK.max, FLASK.start);
    profile.flask.charges = int(rf.flask.charges, 0, profile.flask.size, profile.flask.size);
  }
  const ra = isObj(rf.autoBuy) ? rf.autoBuy : {};
  for (const id of SUPPLY_IDS) profile.autoBuy[id] = ra[id] === true;
  profile.goldFloor = int(rf.goldFloor, 0, 1e9, 0);
  if (isObj(rf.autoDrink)) {
    const at = typeof rf.autoDrink.at === "number" && Number.isFinite(rf.autoDrink.at) ? rf.autoDrink.at : 0.3;
    profile.autoDrink = { on: rf.autoDrink.on === true, at: Math.round(Math.min(0.6, Math.max(0.1, at)) * 10) / 10 };
  }
  const rk = isObj(rf.bossKills) ? rf.bossKills : {};
  for (const kind of Object.keys(rk)) {
    if (has(KINDS, kind) && KINDS[kind as EnemyKind].boss) profile.bossKills[kind as EnemyKind] = int(rk[kind], 0, 1e6, 0);
  }
  profile.dailiesDone = int(rf.dailiesDone, 0, 1e6, 0);
  const powers = new Set<string>(MYTHICS.map((m) => m.id));
  profile.mythics = [...new Set(strings(rf.mythics))].filter((id): id is PowerId => powers.has(id));
  // Any mythic actually held counts as earned, whatever the list says.
  for (const owned of [...profile.inventory, ...Object.values(profile.equipped)]) {
    const power = itemDef(owned)?.power;
    if (power && !profile.mythics.includes(power)) profile.mythics.push(power);
  }

  const known = new Set(TITLES.map((t) => t.id));
  profile.titles = [...new Set(strings(rf.titles))].filter((id) => known.has(id));
  profile.title = typeof rf.title === "string" && profile.titles.includes(rf.title) ? rf.title : null;

  const rq = isObj(rf.quests) ? rf.quests : {};
  profile.quests.main = int(rq.main, 0, MAIN.length, 0);
  if (raw.v < 5) {
    // The chain grew in version 5. An old save keeps its place by quest id:
    // whatever it was on, it is on still; a finished chain moves to the new last step.
    const old = int(rq.main, 0, OLD_MAIN.length, 0);
    profile.quests.main = old >= OLD_MAIN.length ? MAIN.findIndex((q) => q.id === "m9") + 1 : MAIN.findIndex((q) => q.id === OLD_MAIN[old]);
  }
  profile.trialPity = int(rf.trialPity, 0, 99, 0);
  profile.breakPity = int(rf.breakPity, 0, 99, 0);
  profile.nightmareUnlocked = rf.nightmareUnlocked === true;
  profile.nightmare = profile.nightmareUnlocked && rf.nightmare === true;
  profile.towerBest = int(rf.towerBest, 0, 1e6, 0);
  profile.clockBest = int(rf.clockBest, 0, 1e6, 0);
  profile.rushBest = int(rf.rushBest, 0, 1e7, 0);
  const rw = rf.rushWeek && typeof rf.rushWeek === "object" ? (rf.rushWeek as Record<string, unknown>) : {};
  profile.rushWeek = { week: int(rw.week, 0, 1e6, 0), best: int(rw.best, 0, 1e7, 0), paid: rw.paid === true };
  // The bestiary: a count per known kind. Unknown kinds are dropped.
  const rkills = isObj(rf.kills) ? rf.kills : {};
  for (const kind of Object.keys(rkills)) {
    if (has(KINDS, kind)) profile.kills[kind as EnemyKind] = int(rkills[kind], 0, 1e9, 0);
  }
  profile.lines = [...new Set(Array.isArray(rf.lines) ? (rf.lines as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < LINES.count) : [])].sort((a, b) => a - b);
  profile.replayed = [...new Set(strings(rf.replayed))].filter((id) => has(CUTSCENES, id));
  // Catch-up: a hunter who has the Redactor's title, its quill or a kill of it
  // has found the margin, even if the save predates the flag; the way back stays open.
  profile.marginFound =
    rf.marginFound === true || profile.titles.includes("unstruck") || profile.mythics.includes("blank_quill") || (profile.kills.redactor ?? 0) > 0;
  // Special gates' scenes, and the plaza's first-visit scene.
  profile.scenesSeen = [...new Set(strings(rf.scenesSeen))].filter((id) => has(SPECIALS, id) || id === "town_intro");
  profile.lastGate = typeof rf.lastGate === "string" && repeatable(rf.lastGate) ? rf.lastGate : null;
  profile.storyRead = int(rf.storyRead, 0, 1000, 0);
  profile.penalties = int(rf.penalties, 0, 1e6, 0);
  // Heat picks and records, and the Daily Rift's (heat.ts).
  parseHeatFields(rf, profile);
  // Hints already shown: known ids only. A save from before hints existed has
  // played past the moments the old hints are about, so those count as seen.
  const knownHints = new Set(HINTS.map((h) => h.id));
  profile.hintsSeen = Array.isArray(rf.hintsSeen)
    ? [...new Set(strings(rf.hintsSeen))].filter((id) => knownHints.has(id))
    : profile.gatesCleared > 0 || prog.level > 1
      ? oldHints()
      : [];
  profile.hints = rf.hints !== false;
  profile.ultPick = typeof rf.ultPick === "string" && has(POWERS, rf.ultPick) ? (rf.ultPick as PowerId) : null;
  profile.cycle = int(rf.cycle, 0, NGPLUS.max, 0);
  // Tips are for new hunters: a save made before they existed has no need of them.
  profile.tips = rf.tips === true;
  profile.sealedPity = int(rf.sealedPity, 0, 99, 0);
  if (isObj(rf.redGate) && RANK_IDS.includes(rf.redGate.rank as Rank)) {
    profile.redGate = { day: int(rf.redGate.day, 0, 1e7, 0), rank: rf.redGate.rank as Rank, done: rf.redGate.done === true };
  }
  // A class must be open to this hunter (the rite done, the cycle reached); otherwise Echo Caller.
  const cls = rf.cls as ClassId;
  if (CLASS_IDS.includes(cls) && profile.classUnlocked && profile.cycle >= CLASSES[cls].cycle) profile.cls = cls;
  // The ending needs the whole chain behind it.
  if ((rf.ending === "keeper" || rf.ending === "unwritten") && profile.quests.main >= MAIN.length) profile.ending = rf.ending;
  // Catch up what a save earned before the reward existed: each New Game+
  // cycle reached has its title, an ending its own, and the story ended on
  // the last cycle opens Nightmare.
  for (let c = 1; c <= profile.cycle; c++) if (known.has(`ng${c}`) && !profile.titles.includes(`ng${c}`)) profile.titles.push(`ng${c}`);
  if (profile.ending && known.has(profile.ending) && !profile.titles.includes(profile.ending)) profile.titles.push(profile.ending);
  if (profile.ending && profile.cycle >= NGPLUS.max) profile.nightmareUnlocked = true;
  const sides = new Set(SIDE.map((s) => s.id));
  profile.quests.done = [...new Set(strings(rq.done))].filter((id) => sides.has(id));
  const rprog = isObj(rq.progress) ? rq.progress : {};
  for (const def of [...MAIN, ...SIDE]) {
    const n = int(rprog[def.id], 0, 1e9, 0);
    if (n > 0) profile.quests.progress[def.id] = n;
  }

  // The daily loop: Marks, bounties, the streak, cosmetics and records (loop.ts).
  parseLoop(profile, rf);
  // Catch-up: a save from before the opening scene was recorded (version 1)
  // has played past it. Without this the title screen offers NEW GAME to a
  // hunter with progress, and the opening plays again over their save.
  if (!profile.introSeen && (prog.level > 1 || profile.gatesCleared > 0 || profile.quests.main > 0 || profile.cycle > 0)) profile.introSeen = true;
  return { v: SAVE_VERSION, prog, profile, gate: parseGate(raw.gate) };
}

/** Load a save into the world: back in its gate if it had one, else rested on the board. */
export function applySave(w: World, data: SaveData): void {
  w.player.prog = data.prog;
  w.profile = data.profile;
  refreshDerived(w);
  w.player.hp = w.player.d.maxHp;
  w.player.mana = w.player.d.maxMana;
  if (data.gate) resumeGate(w, data.gate);
}
