import { KINDS, type EnemyKind } from "../game/config";
import type { Corpse, Enemy, World } from "../game/state";

/**
 * Enemy voices, read from the world by the shell, so the simulation does
 * not change for them. Each kind belongs to a family (beasts, brutes,
 * casters, the brood, constructs) with its own death and its own growl.
 *
 * A death swaps the plain "kill" the simulation queued for the family's
 * death sound: one sound per death, as before, but the right one. A growl
 * marks an enemy starting to wind up an attack, quietly, under the
 * telegraph on the ground.
 */

export type Family = "beast" | "brute" | "caster" | "brood" | "construct";

export const FAMILY: Record<EnemyKind, Family> = {
  swarmer: "beast",
  charger: "beast",
  leaper: "beast",
  assassin: "beast",
  brute: "brute",
  warden: "brute",
  duellist: "brute",
  knight: "brute",
  colossus: "brute",
  commander: "brute",
  shooter: "caster",
  healer: "caster",
  summoner: "caster",
  pyro: "caster",
  warder: "caster",
  warper: "caster",
  monarch: "caster",
  redactor: "construct",
  exploder: "brood",
  egg: "brood",
  queen: "brood",
  totem: "construct",
  tidewarden: "brute",
  ashduelist: "brute",
  hierophant: "construct",
  thornmother: "brood",
  lumen: "caster",
  umbra: "caster",
  magistrate: "construct",
  herald: "caster",
  gravewyrm: "beast",
  choir: "caster",
  forgeheart: "construct",
  bell: "construct",
};

/** States an enemy enters as it begins an attack: the moment its growl belongs to. */
const WINDUPS = new Set(["windup", "cast", "chant", "dwind", "blinkwind", "fuse", "spit"]);
/** Families with no growl of their own (stone does not breathe). */
const GROWLS: Partial<Record<Family, string>> = { beast: "growl_beast", brute: "growl_brute", caster: "growl_caster", brood: "growl_brood" };
/** Most growls in one frame: a crowd winding up at once is one or two voices, not ten. */
export const GROWLS_PER_FRAME = 2;

export class CombatVoices {
  private corpses = new WeakSet<Corpse>();
  private states = new WeakMap<Enemy, string>();

  /**
   * The sounds to play this frame: the queued ids with each "kill" swapped
   * for its kind's death where a new corpse says which kind fell, plus any
   * growls. Call once a frame with the ids taken from `w.sounds`.
   */
  sounds(w: World, queued: string[]): string[] {
    const out = queued.slice();
    // New corpses, in the order they fell, matched to the "kill" ids in order.
    const fresh: Family[] = [];
    for (const c of w.corpses) {
      if (this.corpses.has(c)) continue;
      this.corpses.add(c);
      if (!KINDS[c.kind].boss) fresh.push(FAMILY[c.kind]);
    }
    let k = 0;
    for (let i = 0; i < out.length && k < fresh.length; i++) {
      if (out[i] !== "kill") continue;
      out[i] = `kill_${fresh[k]}`;
      k += 1;
    }

    let growls = 0;
    for (const e of w.enemies) {
      const before = this.states.get(e);
      this.states.set(e, e.state);
      if (before === undefined || before === e.state || !WINDUPS.has(e.state) || e.boss) continue;
      const id = GROWLS[FAMILY[e.kind]];
      if (!id || growls >= GROWLS_PER_FRAME || w.cutscene) continue;
      out.push(id);
      growls += 1;
    }
    return out;
  }
}
