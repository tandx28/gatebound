/**
 * The daily loop's hooks and board actions, in one place so the shared files
 * (world.ts, profile.ts, save.ts) each call it from a line or two.
 *
 * - The simulation reports kills, rooms, gates, time and floors here; they
 *   feed the bounties (bounties.ts) and the records (records.ts).
 * - The board's town panels (bounties, merchant, Lodge, Trophy Hall) act
 *   through `loopAction`; `openPanel` shows one, for a building's door.
 */
import { SIGIL } from "./config";
import { bountyEvent, claimBounty, countsAsKill, parseBounties, parseStreak, syncBounties } from "./bounties";
import { itemName, rollDrop } from "./items";
import { buyOffer, cycleWear, parseCosmetics, useToken, type WearSlot } from "./merchant";
import { refreshDerived } from "./profile";
import { noteClaim, noteGateClear, parseRecords } from "./records";
import { sfx, type Enemy, type HubTab, type Profile, type World } from "./state";
import { grantXp } from "./world";

/** The town's own panels on the board. Not on the main tab bar: reached from buildings and the town column. */
export const TOWN_TABS = ["bounties", "merchant", "lodge", "trophies"] as const;
export type TownTab = (typeof TOWN_TABS)[number];
export const TOWN_NAMES: Record<TownTab, string> = { bounties: "BOUNTIES", merchant: "MERCHANT", lodge: "HUNTER'S LODGE", trophies: "TROPHY HALL" };

export function isTownTab(tab: HubTab): tab is TownTab {
  return (TOWN_TABS as readonly string[]).includes(tab);
}

/**
 * Show a town panel on the board. A building with no tabs of its own (the
 * Lodge, the Trophy Hall, the merchant) opens its panel; the notice board
 * ("archive") opens the bounties.
 */
export function openPanel(w: World, id: TownTab | "archive"): void {
  w.tab = id === "archive" ? "bounties" : id;
  w.hoverItem = null;
  syncBounties(w);
}

// ---------------------------------------------------------------- simulation hooks

/** A kill: the tally and the bounties. Called from onKill. */
export function loopKill(w: World, e: Enemy): void {
  if (!countsAsKill(e)) return;
  w.tally.kills += 1;
  bountyEvent(w, { e: "kill", kind: e.kind, boss: e.boss });
}

/** A room was entered: the room's own counters start from here. */
export function loopRoomStart(w: World): void {
  const t = w.tally;
  t.roomT = 0;
  t.roomHits = t.hits;
  t.roomDashes = t.dashes;
  t.roomSwings = w.run.swings;
}

/** A room was cleared. */
export function loopRoomClear(w: World): void {
  w.tally.rooms += 1;
  bountyEvent(w, { e: "room" });
}

/** Each step of play in a gate: the clocks, time spent fighting, and floors reached. */
export function loopTick(w: World, dt: number): void {
  const t = w.tally;
  t.t += dt;
  t.roomT += dt;
  // Time counts toward "fight for N minutes" only while something is left to fight.
  if (w.enemies.length > 0) {
    t.carry += dt;
    if (t.carry >= 1) {
      const whole = Math.floor(t.carry);
      t.carry -= whole;
      bountyEvent(w, { e: "time", seconds: whole });
    }
  }
  if ((w.gateKind === "tower" || w.gateKind === "clock") && w.towerFloor > t.floor) {
    t.floor = w.towerFloor;
    bountyEvent(w, { e: "floor", gate: w.gateKind, floor: t.floor });
  }
}

/**
 * The gate is won, before its loot is banked: a heat sigil's extra pay, the
 * records, and what the bounties count. Called at the top of settleClear.
 */
export function loopClear(w: World): void {
  const pr = w.profile;
  const kind = w.gateKind;
  const real = kind === "normal" || kind === "key" || (kind as string) === "rift";
  if (!real) return;
  if (pr.sigils > 0) {
    pr.sigils -= 1;
    const extra = Math.round(w.run.gold * SIGIL.gold);
    w.run.gold += extra;
    const item = rollDrop(w.rank, w.rng);
    w.run.items.push(item);
    w.notices.push({ title: "HEAT SIGIL", body: `+${extra} gold  ·  ${itemName(item)}`, life: 4 });
  }
  noteGateClear(w);
  bountyEvent(w, { e: "gate", kind, sealed: w.sealed });
  bountyEvent(w, { e: "bank", gold: w.run.gold, items: w.run.items.length });
}

/** Left by Return Stone: what was carried out still counts as collected. */
export function loopRetreat(w: World): void {
  bountyEvent(w, { e: "bank", gold: w.run.gold, items: w.run.items.length });
}

// ---------------------------------------------------------------- board actions

/** Board button verbs this file answers. */
export const LOOP_VERBS = new Set(["town", "bounty", "merchant", "token", "wear"]);

/**
 * A town panel's button: switch panel, claim a bounty, buy, spend a token,
 * change what is worn. Plays its own one sound. Returns true when it did something.
 */
export function loopAction(w: World, verb: string, arg: string): boolean {
  const pr = w.profile;
  let done = false;
  let sound = "click";
  if (verb === "town" && (TOWN_TABS as readonly string[]).includes(arg)) {
    openPanel(w, arg as TownTab);
    done = true;
  } else if (verb === "bounty") {
    const b = pr.bounties[Number(arg)];
    const paid = b ? claimBounty(w, b.id) : null;
    if (paid) {
      noteClaim(pr);
      w.notices.push({ title: b.span === "weekly" ? "CONTRACT PAID" : "BOUNTY CLAIMED", body: `+${paid.gold} gold  ·  +${paid.xp} experience  ·  +${paid.marks} Ledger Marks`, life: 4 });
      grantXp(w, paid.xp);
      sound = "marks";
      done = true;
    }
  } else if (verb === "merchant") {
    const what = buyOffer(w, Number(arg));
    if (what) {
      w.notices.push({ title: "BOUGHT", body: what, life: 4 });
      refreshDerived(w);
      sound = "marks";
      done = true;
    }
  } else if (verb === "token") {
    const item = useToken(w);
    if (item) {
      w.notices.push({ title: "PERKS RE-ROLLED", body: itemName(item), life: 4 });
      refreshDerived(w);
      sound = "chime";
      done = true;
    }
  } else if (verb === "wear" && (arg === "glow" || arg === "aura" || arg === "epithet")) {
    cycleWear(pr, arg as WearSlot);
    w.dirty = true;
    done = true;
  }
  sfx(w, done ? sound : "deny");
  return done;
}

/** The daily loop's part of a save, read field by field with bounded defaults. */
export function parseLoop(pr: Profile, rf: Record<string, unknown>): void {
  pr.marks = typeof rf.marks === "number" && Number.isFinite(rf.marks) ? Math.min(1e7, Math.max(0, Math.floor(rf.marks))) : 0;
  pr.bounties = parseBounties(rf.bounties);
  pr.streak = parseStreak(rf.streak);
  pr.tokens = typeof rf.tokens === "number" && Number.isFinite(rf.tokens) ? Math.min(99, Math.max(0, Math.floor(rf.tokens))) : 0;
  pr.sigils = typeof rf.sigils === "number" && Number.isFinite(rf.sigils) ? Math.min(99, Math.max(0, Math.floor(rf.sigils))) : 0;
  pr.records = parseRecords(rf.records);
  parseCosmetics(pr, rf);
}
