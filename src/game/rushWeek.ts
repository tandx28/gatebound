import { seeded } from "../engine/rng";
import { KINDS, RUSH_WEEK, type EnemyKind } from "./config";
import { dayString } from "./rift";

/**
 * The weekly boss rush's roster: which of the ten weekly masters stand in
 * each round. It comes from the week alone (never the game's own dice), so
 * every hunter faces the same rush that week and can compare times. Weeks
 * begin on Monday.
 */

/** The week a calendar day falls in (day 0, 1 January 1970, was a Thursday). */
export function weekOf(day: number): number {
  return Math.floor((Math.floor(day) + 3) / 7);
}

/** The Monday a week begins on, as "YYYY-MM-DD". */
export function weekStart(week: number): string {
  return dayString(week * 7 - 3);
}

/** A seed from the week number (FNV-1a over a fixed tag). */
function weekSeed(week: number): number {
  let h = 0x811c9dc5;
  for (const ch of `rushweek|${week}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * The week's rounds: the ten masters shuffled, then dealt into rounds of the
 * sizes in RUSH_WEEK. The Eclipse Twins count as one master and arrive as a
 * pair (Lumen with Umbra beside her).
 */
export function weeklyRounds(week: number): EnemyKind[][] {
  const rng = seeded(weekSeed(week));
  const order = [...RUSH_WEEK.masters];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rounds: EnemyKind[][] = [];
  let at = 0;
  for (const size of RUSH_WEEK.rounds) {
    rounds.push(order.slice(at, at + size));
    at += size;
  }
  return rounds;
}

/** The kinds that actually take the field for one round: the Twins bring Umbra. */
export function fieldOf(round: EnemyKind[]): EnemyKind[] {
  return round.flatMap((k) => (k === "lumen" ? (["lumen", "umbra"] as EnemyKind[]) : [k]));
}

/** Short names for the weekly masters, where a row or a bar has little room. */
const SHORT: Partial<Record<EnemyKind, string>> = {
  tidewarden: "Tidewarden",
  ashduelist: "Vesk",
  hierophant: "Hierophant",
  thornmother: "Thornmother",
  lumen: "Twins",
  umbra: "Twins",
  magistrate: "Magistrate",
  herald: "Herald",
  gravewyrm: "Gravewyrm",
  choir: "Choir",
  forgeheart: "Forgeheart",
};

/** A master's name where one master is named: the Eclipse Twins go by one name. */
export function masterName(kind: EnemyKind): string {
  return kind === "lumen" || kind === "umbra" ? "The Eclipse Twins" : KINDS[kind].name;
}

/** A master's short name (the full name for kinds outside the weekly rush). */
export function masterShort(kind: EnemyKind): string {
  return SHORT[kind] ?? KINDS[kind].name.replace(/^The /, "");
}

/** One line naming a week's rounds in order, as briefly as can be read: "A › B › C + D". */
export function rosterLine(rounds: EnemyKind[][]): string {
  return rounds.map((r) => r.map(masterShort).join(" + ")).join(" › ");
}

/** A master's name over its column of the boss bar: the Twins as one, others without their epithet ("Vesk", "The Storm Herald"). */
export function barName(kind: EnemyKind): string {
  return kind === "lumen" || kind === "umbra" ? "The Eclipse Twins" : KINDS[kind].name.replace(/,.*$/, "");
}

/**
 * The bosses on the field, grouped as the boss bar names them: each master
 * alone, but the Eclipse Twins together under one name, in field order.
 */
export function masterGroups<T extends { kind: EnemyKind }>(bosses: T[]): T[][] {
  const out: T[][] = [];
  for (const b of bosses) {
    const twin = b.kind === "lumen" || b.kind === "umbra";
    const group = twin ? out.find((g) => g[0].kind === "lumen" || g[0].kind === "umbra") : undefined;
    if (group) group.push(b);
    else out.push([b]);
  }
  return out;
}
