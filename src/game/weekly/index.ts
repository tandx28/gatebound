import type { EnemyKind } from "../config";
import type { Enemy, World } from "../state";
import { guardAshDuelist, stepAshDuelist } from "./ashduelist";
import { shatterMirror, stepChoir, stepChoirMirrors } from "./choir";
import { duelDanger } from "./duel";
import { stepForgeheart } from "./forgeheart";
import { stepGravewyrm } from "./gravewyrm";
import { heraldThreats, stepHerald } from "./herald";
import { stepBell, stepHierophant, stepHierophantHazards } from "./hierophant";
import { magistrateThreats, stepMagistrate } from "./magistrate";
import { THREATS } from "./kit";
import { stepThornmother, stepThorns } from "./thornmother";
import { stepTidewarden } from "./tidewarden";
import { stepTwins } from "./twins";

/**
 * The weekly rush's masters: each kind and the file that moves it. Each
 * master writes its own stages and moves (the generic boss extras in
 * bosses.ts leave these kinds alone). A master that leaves things on the
 * floor between steps steps them in its own hazards hook below.
 */
export type BossStep = (w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number) => void;

export const WEEKLY_STEPS: Partial<Record<EnemyKind, BossStep>> = {
  tidewarden: stepTidewarden,
  ashduelist: stepAshDuelist,
  hierophant: stepHierophant,
  thornmother: stepThornmother,
  lumen: stepTwins,
  umbra: stepTwins,
  magistrate: stepMagistrate,
  herald: stepHerald,
  gravewyrm: stepGravewyrm,
  choir: stepChoir,
  forgeheart: stepForgeheart,
  bell: stepBell,
};

/** Whether a kind is one of the weekly masters. */
export function isWeekly(kind: EnemyKind): boolean {
  return WEEKLY_STEPS[kind] !== undefined;
}

/**
 * Hazards the weekly masters leave on the floor that are not zones, rings,
 * bars or bolts (those step on their own). One entry per master that needs it;
 * each is called once a step while in a gate.
 */
export const WEEKLY_HAZARDS: ((w: World, dt: number) => void)[] = [
  stepChoirMirrors,
  stepHierophantHazards,
  stepThorns,
];

THREATS.push(magistrateThreats, heraldThreats);

/** Step every weekly master's floor hazards. */
export function stepWeeklyHazards(w: World, dt: number): void {
  for (const h of WEEKLY_HAZARDS) h(w, dt);
}

/**
 * Masters with their own answer to being struck (Vesk's guard, the Choir's
 * copies). Called by damageEnemy before anything else; returning true means
 * the blow was turned or caught and does no damage.
 */
export const WEEKLY_HITS: Partial<Record<EnemyKind, (w: World, e: Enemy) => boolean>> = {
  ashduelist: guardAshDuelist,
  choir: shatterMirror,
};

/** Whether a weekly master's own rule takes this blow instead of its health. */
export function weeklyHit(w: World, e: Enemy): boolean {
  return WEEKLY_HITS[e.kind]?.(w, e) ?? false;
}

/**
 * How to get out of the way of telegraphs the balance bot cannot read from
 * the shared hazard lists (cones and lines kept on a master's own body). One
 * entry per master file that needs it; the first danger found wins.
 */
export const WEEKLY_DANGERS: ((w: World) => { x: number; y: number; dash: boolean } | null)[] = [duelDanger];

/** The first weekly danger to the hunter, or null. */
export function weeklyDanger(w: World): { x: number; y: number; dash: boolean } | null {
  for (const d of WEEKLY_DANGERS) {
    const out = d(w);
    if (out) return out;
  }
  return null;
}
