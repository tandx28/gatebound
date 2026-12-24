import type { EnemyKind } from "../config";
import type { Enemy, World } from "../state";
import { stepAshDuelist } from "./ashduelist";
import { stepChoir } from "./choir";
import { stepForgeheart } from "./forgeheart";
import { stepGravewyrm } from "./gravewyrm";
import { stepHerald } from "./herald";
import { stepHierophant } from "./hierophant";
import { stepMagistrate } from "./magistrate";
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
export const WEEKLY_HAZARDS: ((w: World, dt: number) => void)[] = [];
WEEKLY_HAZARDS.push(stepThorns);

/** Step every weekly master's floor hazards. */
export function stepWeeklyHazards(w: World, dt: number): void {
  for (const h of WEEKLY_HAZARDS) h(w, dt);
}
