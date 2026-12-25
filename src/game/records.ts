/**
 * Personal records, for the Hunter's Lodge, and the Trophy Hall's walls.
 * Most records are already kept elsewhere (the tower's best floor, the boss
 * rush's best time, gates cleared, kills per kind); this file keeps the rest
 * and puts them all in one list to show.
 */
import { KINDS, RANK_IDS, type EnemyKind, type Rank } from "./config";
import { BEAST_ORDER, LORE } from "./bestiary";
import type { Profile, World } from "./state";
import { weekOf } from "./rushWeek";

/** Records kept nowhere else. Every time is in whole seconds; 0 means none yet. */
export interface Records {
  /** Fastest Daily Rift clear. */
  rift: number;
  /** Fastest clear of a normal gate, per rank. */
  gate: Partial<Record<Rank, number>>;
  /** Highest heat a gate was cleared at, per rank. */
  heat: Partial<Record<Rank, number>>;
  /** Most kills in one gate. */
  mostKills: number;
  /** Longest run of days with a bounty claimed. */
  bestStreak: number;
  /** Bounties claimed, ever. */
  bounties: number;
}

export function newRecords(): Records {
  return { rift: 0, gate: {}, heat: {}, mostKills: 0, bestStreak: 0, bounties: 0 };
}

/** A gate was cleared: its time, its heat, its kills. Only a normal gate sets the time per rank. */
export function noteGateClear(w: World): void {
  const r = w.profile.records;
  const secs = Math.max(1, Math.round(w.tally.t));
  if (w.gateKind === "normal" && !w.sealed) {
    const best = r.gate[w.rank] ?? 0;
    if (best === 0 || secs < best) r.gate[w.rank] = secs;
  }
  if (w.tally.heat > (r.heat[w.rank] ?? 0)) r.heat[w.rank] = w.tally.heat;
  r.mostKills = Math.max(r.mostKills, w.tally.kills);
  w.dirty = true;
}

/** The Daily Rift was cleared in this many seconds. For the rift's rules to call. Returns true on a new record. */
export function noteRiftClear(w: World, seconds: number): boolean {
  const r = w.profile.records;
  const secs = Math.max(1, Math.round(seconds));
  const record = r.rift === 0 || secs < r.rift;
  if (record) r.rift = secs;
  w.dirty = true;
  return record;
}

/** A bounty was claimed, with the streak as it now stands. */
export function noteClaim(pr: Profile): void {
  pr.records.bounties += 1;
  pr.records.bestStreak = Math.max(pr.records.bestStreak, pr.streak.count);
}

/** Every kill the bestiary has counted. */
export function totalKills(pr: Profile): number {
  return Object.values(pr.kills).reduce((sum, n) => sum + (n ?? 0), 0);
}

/** "3:07", or "—" for none. */
export function clock(secs: number): string {
  return secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : "—";
}

/** The Lodge's list of records, label and value, in the order shown. `today` dates the weekly rush's best. */
export function lodgeRecords(pr: Profile, today = 0): [string, string][] {
  const week = today > 0 ? weekOf(today) : -1;
  const ranks = (table: Partial<Record<Rank, number>>, show: (n: number) => string) => {
    const parts = RANK_IDS.filter((k) => (table[k] ?? 0) > 0).map((k) => `${k} ${show(table[k]!)}`);
    return parts.length ? parts.join("  ") : "—";
  };
  return [
    ["Highest tower floor", pr.towerBest > 0 ? `floor ${pr.towerBest}` : "—"],
    ["Time trial", pr.clockBest > 0 ? `floor ${pr.clockBest}` : "—"],
    ["Fastest boss rush", clock(pr.rushBest)],
    ["Weekly rush, this week", clock(pr.rushWeek.week === week ? pr.rushWeek.best : 0)],
    ["Fastest Daily Rift", clock(pr.records.rift)],
    ["Fastest gate, by rank", ranks(pr.records.gate, clock)],
    ["Highest heat, by rank", ranks(pr.records.heat, String)],
    ["Gates cleared", String(pr.gatesCleared)],
    ["Enemies slain", String(totalKills(pr))],
    ["Most kills in one gate", String(pr.records.mostKills)],
    ["Bounties claimed", String(pr.records.bounties)],
    ["Longest streak", pr.records.bestStreak > 0 ? `${pr.records.bestStreak} day${pr.records.bestStreak === 1 ? "" : "s"}` : "—"],
  ];
}

/** One trophy per boss kind the hunter has killed, in bestiary order, with its lore. */
export function trophies(pr: Profile): { kind: EnemyKind; name: string; count: number; lore: string }[] {
  return BEAST_ORDER.filter((k) => KINDS[k].boss && (pr.kills[k] ?? 0) > 0).map((kind) => ({ kind, name: KINDS[kind].name, count: pr.kills[kind]!, lore: LORE[kind] }));
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : 0);

/** Records from a save, each bounded; anything missing is "none yet". */
export function parseRecords(raw: unknown): Records {
  const r = newRecords();
  if (!isObj(raw)) return r;
  r.rift = int(raw.rift, 0, 1e7);
  for (const [key, max] of [["gate", 1e7], ["heat", 99]] as const) {
    const t = isObj(raw[key]) ? (raw[key] as Record<string, unknown>) : {};
    for (const rank of RANK_IDS) {
      const n = int(t[rank], 0, max);
      if (n > 0) r[key][rank] = n;
    }
  }
  r.mostKills = int(raw.mostKills, 0, 1e7);
  r.bestStreak = int(raw.bestStreak, 0, 1e4);
  r.bounties = int(raw.bounties, 0, 1e7);
  return r;
}
