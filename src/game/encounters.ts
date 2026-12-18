import type { Controls } from "../engine/input";
import { pick } from "../engine/rng";
import { clamp, norm } from "../engine/vec";
import { affixDeath, makeElite } from "./affixes";
import { clampToRoom } from "./combat";
import { ELITE, ENCOUNTER, HEAT_TUNE, KNIGHT, PACT, RANK_IDS, RANKS, ROOM, type Rank } from "./config";
import type { RoomNode, Side } from "./dungeon";
import { spawnEnemy, spawnPoint } from "./enemies";
import { heatOn, killHeal, PACT_IDS, PACTS, type PactId } from "./heat";
import { DROP_WEIGHT, rollDrop } from "./items";
import { found } from "./profile";
import { insidePillar } from "./rooms";
import { burst, floatText, healPlayer, sfx, type Enemy, type World } from "./state";

/**
 * In-gate encounters: about one gate in three holds a surprise in one of its
 * ordinary rooms, each with its own rules and reward. They never appear in
 * the first gate, in sealed gates, or in any special gate (penalty, rite,
 * tower, practice and the rest). Every damaging thing is warned first: the
 * collapsing floor's tiles crack before they fall, a mimic stirs before it
 * bites, a vault's waves arrive in their spawning burst like any pack.
 * The vault is the hunter's choice: its waves start only when its seal is
 * broken with E, so a hunter low on health can walk past it.
 */

export type EncounterKind = "thief" | "altar" | "vault" | "rival" | "collapse" | "cart" | "chest";
export const ENCOUNTER_KINDS: EncounterKind[] = ["thief", "altar", "vault", "rival", "collapse", "cart", "chest"];

export const ENCOUNTERS: Record<EncounterKind, { name: string; about: string }> = {
  thief: { name: "Ledger Thief", about: "Catch it before it slips out through a door." },
  altar: { name: "Cursed Altar", about: "A pact for the rest of the gate: a gift and its price." },
  vault: { name: "Sealed Vault", about: `Break its seal and hold out ${ENCOUNTER.vault.time} seconds of waves; then it opens.` },
  rival: { name: "Rival Hunter", about: "An echo of another hunter wants a duel." },
  collapse: { name: "Collapsing Floor", about: "The floor gives way, a line at a time. Watch the cracks." },
  cart: { name: "Peddler's Cart", about: "Old Wick sells one thing, for gold, while he stays." },
  chest: { name: "Iron Chest", about: "Treasure, or teeth. A true chest glints steady; a mimic stirs." },
};

/** Rivals: other hunters' echoes, kept in the Ledger's margins. Original to Veyra. */
export const RIVALS = ["Kestrel Vane", "Ilse Marrow", "Corin Ashdown", "Tamsin Reed"];

/** The peddler's wares: what each does, and its price as a multiple of the base. */
export const WARES: { name: string; about: string; price: number }[] = [
  { name: "Mending draught", about: "full health, and the flask refilled", price: 1 },
  { name: "Sealed parcel", about: "an item from the rank above", price: 3 },
  { name: "Spare key", about: "a key for a key dungeon", price: 2 },
];

/** A floor tile giving way: warned while `t` > 0, then a pit for `pit` seconds. */
export interface Tile {
  x: number;
  y: number;
  t: number;
  pit: number;
}

export interface Encounter {
  kind: EncounterKind;
  /** The room it waits in. */
  roomId: number;
  /**
   * "waiting" until its room is first entered; "active" while it runs (the
   * thief flees, the vault's waves come, the floor falls, or the room is
   * still being cleared before an object appears); "offer" while an object
   * waits for E; "waking" for a mimic about to bite; "hold" while a
   * vault's broken seal sends its waves; "done" once over.
   */
  stage: "waiting" | "active" | "offer" | "waking" | "hold" | "done";
  /** A timer whose meaning depends on the stage: the vault's clock, the next fall, the cart's stay. */
  t: number;
  /** Seconds to the vault's next wave. */
  wave: number;
  /** Where its object stands (altar, chest, cart, vault), or the thief's way out. */
  x: number;
  y: number;
  /** Which pact the altar offers, or which ware the cart sells. */
  offer: number;
  /** The pact taken at the altar, in force for the rest of the gate. */
  pact: PactId | null;
  /** The chest is a mimic. The view gives it away to sharp eyes. */
  mimic: boolean;
  /** The rival's name. */
  name: string;
  tiles: Tile[];
}

/** A gate may hold one: rolled when it is entered. */
export function encounterAllowed(w: World): boolean {
  return w.gateKind === "normal" && !w.sealed && !w.profile.tips && w.practice === null;
}

/**
 * Pick an encounter and the ordinary room it waits in. `rng` is the gate's
 * dice, or the day's for the Daily Rift; `kind` forces one.
 */
export function rollEncounter(w: World, rng: () => number, kind?: EncounterKind): Encounter | null {
  const rooms = w.dungeon?.rooms.filter((r) => r.kind === "normal") ?? [];
  if (rooms.length === 0) return null;
  const k = kind ?? ENCOUNTER_KINDS[pick(rng, ENCOUNTER_KINDS.length)];
  const room = rooms[pick(rng, rooms.length)];
  const enc: Encounter = {
    kind: k,
    roomId: room.id,
    stage: "waiting",
    t: 0,
    wave: 0,
    x: ROOM.w / 2,
    y: ROOM.h / 2,
    offer: k === "altar" ? pick(rng, PACT_IDS.length) : k === "cart" ? pick(rng, WARES.length) : 0,
    pact: null,
    mimic: k === "chest" && rng() < ENCOUNTER.chest.mimic,
    name: RIVALS[pick(rng, RIVALS.length)],
    tiles: [],
  };
  w.encounter = enc;
  return enc;
}

/** Gold scaled to the gate's rank. */
function gold(w: World, base: number): number {
  return Math.round(base * RANKS[w.rank].xpMult);
}

/** An item rolled as if from the rank above (or two above). */
function upItem(w: World, steps = 1): string {
  const up: Rank = RANK_IDS[Math.min(RANK_IDS.length - 1, RANK_IDS.indexOf(w.rank) + steps)];
  return rollDrop(w.rank, w.rng, DROP_WEIGHT[up]);
}

function pay(w: World, amount: number, title: string, at: { x: number; y: number }, item: string | null): void {
  w.run.gold += amount;
  w.notices.push({ title, body: `+${amount} gold`, life: 4 });
  floatText(w, at.x, at.y, `+${amount} G`, "#ffd84a", true);
  if (item) found(w, item, at);
  sfx(w, "quest");
}

/** The middle of the room, or the nearest spot to it clear of pillars. */
function openSpot(w: World): { x: number; y: number } {
  for (const [dx, dy] of [[0, 0], [120, 0], [-120, 0], [0, 110], [0, -110], [200, 120], [-200, -120]]) {
    const x = ROOM.w / 2 + dx;
    const y = ROOM.h / 2 + dy;
    if (!insidePillar(x, y, w.pillars) && !w.pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.radius + 50)) return { x, y };
  }
  return { x: ROOM.w / 2, y: ROOM.h / 2 };
}

/** Just inside a door on this side. */
function doorPoint(side: Side): { x: number; y: number } {
  const inset = 36;
  return { n: { x: ROOM.w / 2, y: inset }, s: { x: ROOM.w / 2, y: ROOM.h - inset }, w: { x: inset, y: ROOM.h / 2 }, e: { x: ROOM.w - inset, y: ROOM.h / 2 } }[side];
}

/**
 * A room has just filled with its pack: heat's extra enemies and elites, an
 * elite by chance, the woken boss, and the encounter if this is its room.
 */
export function roomEntered(w: World, room: RoomNode): void {
  if (w.gateKind !== "normal" && w.gateKind !== "key") return;
  if (room.kind === "boss" && heatOn(w, "woken")) {
    for (const e of w.enemies) if (e.boss && e.phase < 2) e.phase = 2;
  }
  if (room.kind !== "normal") return;
  if (heatOn(w, "swarm")) {
    const extra = Math.round(room.spawns.length * HEAT_TUNE.swarm.more);
    for (let i = 0; i < extra; i++) {
      const at = spawnPoint(w);
      const e = spawnEnemy(w, room.spawns[pick(w.rng, room.spawns.length)], at.x, at.y);
      e.t = 0.7 + w.rng() * 0.4;
      w.enemies.push(e);
      burst(w, at.x, at.y, "#e5484d", 8, 140);
    }
  }
  const enc = w.encounter;
  const mine = enc !== null && enc.stage === "waiting" && enc.roomId === room.id;
  // A rival duels alone; anything else may bring an elite.
  if (!(mine && enc.kind === "rival") && !w.profile.tips) {
    // A sealed gate is hard enough already: only heat brings elites into it.
    const elites = (heatOn(w, "elites") ? 1 : 0) + (!w.sealed && w.rng() < ELITE.chance ? 1 : 0);
    const plain = w.enemies.filter((e) => !e.boss && e.affixes.length === 0);
    for (let i = 0; i < elites && plain.length > 0; i++) makeElite(w, plain.splice(pick(w.rng, plain.length), 1)[0]);
  }
  if (mine) startEncounter(w, enc);
}

function startEncounter(w: World, enc: Encounter): void {
  enc.stage = "active";
  const p = w.player;
  if (enc.kind === "thief") {
    // It makes for the door farthest from the hunter, by way of the room.
    const room = w.dungeon!.rooms[enc.roomId];
    const sides = (Object.keys(room.doors) as Side[]).map(doorPoint);
    let out = sides[0] ?? doorPoint("n");
    for (const s of sides) if (Math.hypot(s.x - p.x, s.y - p.y) > Math.hypot(out.x - p.x, out.y - p.y)) out = s;
    enc.x = out.x;
    enc.y = out.y;
    const at = openSpot(w);
    const e = spawnEnemy(w, "assassin", at.x, at.y);
    e.role = "thief";
    e.label = "Ledger Thief";
    e.dmg = 0;
    e.maxHp = Math.round(e.maxHp * ENCOUNTER.thief.hp);
    e.hp = e.maxHp;
    e.state = "taunt";
    e.t = 1.2;
    e.cd = ENCOUNTER.thief.flee;
    w.enemies.push(e);
    w.notices.push({ title: "A LEDGER THIEF", body: "It carries stolen pages. Catch it before it slips out through a door.", life: 5 });
    sfx(w, "alarm");
  } else if (enc.kind === "rival") {
    w.enemies = [];
    const at = openSpot(w);
    const e = spawnEnemy(w, "knight", at.x, at.y - 80);
    e.role = "rival";
    e.label = enc.name;
    e.maxHp = Math.round(e.maxHp * ENCOUNTER.rival.hp);
    e.hp = e.maxHp;
    e.guard = Math.round(e.maxHp * KNIGHT.guard);
    e.dmg *= ENCOUNTER.rival.dmg;
    e.xp = Math.round(e.xp * ENCOUNTER.rival.hp);
    e.t = 1.5;
    w.enemies.push(e);
    w.notices.push({ title: `RIVAL  ·  ${enc.name.toUpperCase()}`, body: "An echo of another hunter blocks the way. A duel: just the two of you.", life: 5 });
    sfx(w, "alarm");
  } else if (enc.kind === "collapse") {
    enc.t = ENCOUNTER.collapse.grace;
    w.notices.push({ title: "THE FLOOR IS GIVING WAY", body: "Cracked tiles fall a moment later. Keep off them.", life: 5 });
    sfx(w, "alarm");
  } else {
    const at = openSpot(w);
    enc.x = at.x;
    enc.y = at.y;
  }
}

/** The thief's own steps in place of an enemy's: it never attacks, only runs. */
export function stepRole(w: World, e: Enemy, dt: number): boolean {
  if (e.role !== "thief") return false;
  const enc = w.encounter;
  e.x += e.kx * dt;
  e.y += e.ky * dt;
  const decay = Math.exp(-10 * dt);
  e.kx *= decay;
  e.ky *= decay;
  e.flash = Math.max(0, e.flash - dt);
  e.inv = Math.max(0, e.inv - dt);
  const p = w.player;
  if (e.state === "taunt") {
    e.facing = Math.atan2(p.y - e.y, p.x - e.x);
    e.t -= dt;
    if (e.t <= 0) e.state = "flee";
  } else if (e.state === "flee" || e.state === "escape") {
    e.cd -= dt;
    let dir: { x: number; y: number };
    if (e.cd > 0 || !enc) {
      // Away from the hunter, turned off the walls, with a weave so a chase gains on it.
      const away = norm(e.x - p.x, e.y - p.y);
      const edge = 170;
      const wallX = e.x < edge ? 1 : e.x > ROOM.w - edge ? -1 : 0;
      const wallY = e.y < edge ? 1 : e.y > ROOM.h - edge ? -1 : 0;
      const weave = Math.sin(e.cd * 3) * 0.6;
      dir = norm(away.x + wallX * 1.4 - away.y * weave, away.y + wallY * 1.4 + away.x * weave);
    } else {
      e.state = "escape";
      dir = norm(enc.x - e.x, enc.y - e.y);
      if (Math.hypot(enc.x - e.x, enc.y - e.y) < ENCOUNTER.thief.reach) {
        // Out through the door: it is gone, and so is what it carried.
        e.state = "escaped";
        burst(w, e.x, e.y, "#ffd84a", 14, 220);
        return true;
      }
    }
    e.x += dir.x * ENCOUNTER.thief.speed * dt;
    e.y += dir.y * ENCOUNTER.thief.speed * dt;
    e.facing = Math.atan2(dir.y, dir.x);
    e.dirX = dir.x;
    e.dirY = dir.y;
  }
  clampToRoom(e, ROOM.w, ROOM.h);
  return true;
}

/** Keep the room's doors shut: a broken vault's clock is still running. */
export function encounterHolds(w: World): boolean {
  const enc = w.encounter;
  return enc !== null && enc.kind === "vault" && enc.stage === "hold" && enc.roomId === w.roomId;
}

/** Whether the hunter is close enough to the encounter's object to use it. */
function inReach(w: World, enc: Encounter): boolean {
  const reach = enc.kind === "altar" ? ENCOUNTER.altar.reach : enc.kind === "cart" ? ENCOUNTER.cart.reach : enc.kind === "vault" ? ENCOUNTER.vault.reach : ENCOUNTER.chest.reach;
  return Math.hypot(w.player.x - enc.x, w.player.y - enc.y) <= reach + w.player.radius;
}

/** What E does here, for the prompt over the object; null if nothing. */
export function encounterPrompt(w: World): { x: number; y: number; text: string; near: boolean } | null {
  const enc = w.encounter;
  if (!enc || enc.roomId !== w.roomId || w.mode !== "gate" || enc.stage !== "offer") return null;
  const near = inReach(w, enc);
  if (enc.kind === "altar") {
    const pact = PACTS[PACT_IDS[enc.offer]];
    return { x: enc.x, y: enc.y, text: near ? `Accept the ${pact.name}: ${pact.about}` : "Cursed Altar", near };
  }
  if (enc.kind === "cart") {
    const ware = WARES[enc.offer];
    return { x: enc.x, y: enc.y, text: near ? `Buy ${ware.name} (${ware.about}): ${warePrice(w, enc.offer)} gold` : "Peddler's Cart", near };
  }
  if (enc.kind === "vault") return { x: enc.x, y: enc.y, text: near ? `Break the seal: hold ${ENCOUNTER.vault.time} s of waves, and it opens` : "Sealed Vault", near };
  return { x: enc.x, y: enc.y, text: near ? "Open the chest" : "Iron Chest", near };
}

export function warePrice(w: World, i: number): number {
  return gold(w, ENCOUNTER.cart.price * WARES[i].price);
}

/**
 * One step of the encounter: the Daily Rift's clock, the thief's escape, the
 * vault's waves, the falling floor, and E at an altar, cart or chest. Runs
 * before the hunter moves, so E here is not also a skill.
 */
export function stepVariety(w: World, input: Controls, dt: number): void {
  if (w.rift) w.rift.time += dt;
  if (w.enemies.some((e) => e.state === "escaped")) {
    w.enemies = w.enemies.filter((e) => e.state !== "escaped");
    const enc = w.encounter;
    if (enc) enc.stage = "done";
    w.notices.push({ title: "THE THIEF GOT AWAY", body: "Out through the door, and what it carried with it.", life: 4 });
    sfx(w, "fail");
  }
  const enc = w.encounter;
  if (!enc) return;
  for (const t of enc.tiles) {
    if (t.t > 0) t.t -= dt;
    else t.pit -= dt;
  }
  if (enc.tiles.length > 0) enc.tiles = enc.tiles.filter((t) => t.t > 0 || t.pit > 0);
  if (enc.roomId !== w.roomId || enc.stage === "done" || enc.stage === "waiting") return;
  const room = w.dungeon!.rooms[enc.roomId];

  if (enc.kind === "vault" && enc.stage === "hold") return stepVault(w, enc, dt);
  if (enc.kind === "collapse" && enc.stage === "active") return stepCollapse(w, enc, dt, room.cleared);
  if ((enc.kind === "altar" || enc.kind === "cart" || enc.kind === "chest" || enc.kind === "vault") && enc.stage === "active" && room.cleared) {
    enc.stage = "offer";
    enc.t = ENCOUNTER.cart.stay;
    const say: Record<string, [string, string]> = {
      altar: ["A CURSED ALTAR", "It offers a pact for the rest of this gate. E to accept, or walk away."],
      cart: ["A PEDDLER'S CART", "Old Wick sells one thing, and does not wait long. E to buy."],
      chest: ["AN IRON CHEST", "Treasure, or teeth. A true chest glints steady. E to open."],
      vault: ["A SEALED VAULT", `E breaks its seal: the doors shut and waves come for ${ENCOUNTER.vault.time} seconds. Then it opens.`],
    };
    const [title, body] = say[enc.kind];
    w.notices.push({ title, body, life: 5 });
    sfx(w, "chime");
    return;
  }
  if (enc.kind === "chest" && enc.stage === "waking") {
    enc.t -= dt;
    if (enc.t <= 0) wakeMimic(w, enc);
    return;
  }
  if (enc.stage !== "offer") return;
  if (enc.kind === "cart") {
    enc.t -= dt;
    if (enc.t <= 0) {
      enc.stage = "done";
      w.notices.push({ title: "THE CART MOVES ON", body: "Old Wick does not wait for anyone.", life: 3 });
      return;
    }
  }
  if (!inReach(w, enc) || !input.consume("KeyE")) return;
  if (enc.kind === "altar") takePact(w, enc);
  else if (enc.kind === "cart") buyWare(w, enc);
  else if (enc.kind === "vault") breakSeal(w, enc);
  else openChest(w, enc);
}

/** The vault's seal is broken: the doors shut and the waves begin. */
function breakSeal(w: World, enc: Encounter): void {
  enc.stage = "hold";
  enc.t = ENCOUNTER.vault.time;
  enc.wave = 1.5;
  w.doorsOpen = false;
  w.notices.push({ title: "THE SEAL BREAKS", body: `Hold this room for ${ENCOUNTER.vault.time} seconds. They are coming.`, life: 4 });
  sfx(w, "alarm");
}

function stepVault(w: World, enc: Encounter, dt: number): void {
  if (enc.t > 0) {
    enc.t -= dt;
    enc.wave -= dt;
    if (enc.wave <= 0 && enc.t > 1) {
      enc.wave = ENCOUNTER.vault.every;
      const kinds = RANKS[w.rank].kinds.filter((k) => k !== "totem");
      for (let i = 0; i < ENCOUNTER.vault.wave; i++) {
        const at = spawnPoint(w);
        const e = spawnEnemy(w, kinds[pick(w.rng, kinds.length)], at.x, at.y);
        // They arrive gathering themselves, like any pack: never a blow on arrival.
        e.t = 1 + w.rng() * 0.4;
        w.enemies.push(e);
        burst(w, at.x, at.y, "#e5484d", 10, 160);
      }
      sfx(w, "door");
    }
    return;
  }
  if (w.enemies.length > 0) return;
  enc.stage = "done";
  w.doorsOpen = true;
  w.fx.push({ kind: "column", x: enc.x, y: enc.y, radius: 50, t: 1, total: 1, color: "#ffd84a" });
  pay(w, gold(w, ENCOUNTER.vault.gold), "THE VAULT OPENS", enc, upItem(w));
}

/** A row or column of tiles cracks, then falls: a zone per tile, so its warning is the usual ring. */
function stepCollapse(w: World, enc: Encounter, dt: number, cleared: boolean): void {
  if (cleared) {
    enc.stage = "done";
    pay(w, gold(w, ENCOUNTER.collapse.gold), "THE FLOOR HOLDS", w.player, null);
    return;
  }
  enc.t -= dt;
  if (enc.t > 0) return;
  const c = ENCOUNTER.collapse;
  enc.t = c.every;
  const tw = ROOM.w / c.cols;
  const th = ROOM.h / c.rows;
  const p = w.player;
  // The line under the hunter, as often as not, so standing still is never safe.
  const byRow = w.rng() < 0.5;
  const under = byRow ? Math.floor(p.y / th) : Math.floor(p.x / tw);
  const line = w.rng() < 0.5 ? under : pick(w.rng, byRow ? c.rows : c.cols);
  const count = byRow ? c.cols : c.rows;
  for (let i = 0; i < count; i++) {
    const x = (byRow ? i : line) * tw + tw / 2;
    const y = (byRow ? line : i) * th + th / 2;
    enc.tiles.push({ x, y, t: c.warn, pit: 1.2 });
    w.zones.push({ x, y, radius: Math.min(tw, th) / 2, t: c.warn, total: c.warn, damage: c.damage * RANKS[w.rank].dmgMult });
  }
  sfx(w, "block");
}

function takePact(w: World, enc: Encounter): void {
  const id = PACT_IDS[enc.offer];
  enc.pact = id;
  enc.stage = "done";
  // The price applies to what is already here as well as what comes.
  if (id === "blood") for (const e of w.enemies) e.dmg *= PACT.taken;
  w.notices.push({ title: PACTS[id].name.toUpperCase(), body: `${PACTS[id].about}, until this gate ends.`, life: 5 });
  w.fx.push({ kind: "column", x: enc.x, y: enc.y, radius: 46, t: 1, total: 1, color: "#ff3a5a" });
  sfx(w, "heat");
}

function buyWare(w: World, enc: Encounter): void {
  const price = warePrice(w, enc.offer);
  const pr = w.profile;
  if (pr.gold < price) {
    sfx(w, "deny");
    floatText(w, w.player.x, w.player.y, "NOT ENOUGH GOLD", "#ff5a60");
    return;
  }
  pr.gold -= price;
  w.dirty = true;
  enc.stage = "done";
  const p = w.player;
  if (enc.offer === 0) {
    healPlayer(w, p.d.maxHp);
    pr.flask.charges = pr.flask.size;
    floatText(w, p.x, p.y, "MENDED", "#6dff9c", true);
  } else if (enc.offer === 1) found(w, upItem(w), enc);
  else {
    w.run.keys += 1;
    floatText(w, p.x, p.y, "+1 KEY", "#ffd84a", true);
  }
  w.notices.push({ title: "OLD WICK TIPS HIS HAT", body: `${WARES[enc.offer].name} for ${price} gold. The cart moves on.`, life: 4 });
  sfx(w, "buy");
}

function openChest(w: World, enc: Encounter): void {
  if (!enc.mimic) {
    enc.stage = "done";
    pay(w, gold(w, ENCOUNTER.chest.gold), "TREASURE", enc, rollDrop(w.rank, w.rng, DROP_WEIGHT[RANK_IDS[Math.min(5, RANK_IDS.indexOf(w.rank) + 1)]]));
    return;
  }
  // It stirs: a ring where it stands, and a moment to get clear before it moves.
  enc.stage = "waking";
  enc.t = ENCOUNTER.chest.wake;
  w.fx.push({ kind: "ring", x: enc.x, y: enc.y, radius: 90, t: ENCOUNTER.chest.wake, total: ENCOUNTER.chest.wake, color: "#ff3355" });
  floatText(w, enc.x, enc.y, "IT MOVES", "#ff3355", true);
  sfx(w, "alarm");
}

function wakeMimic(w: World, enc: Encounter): void {
  enc.stage = "active";
  const e = spawnEnemy(w, "charger", enc.x, enc.y);
  e.role = "mimic";
  e.label = "Mimic";
  e.maxHp = Math.round(e.maxHp * ENCOUNTER.chest.mimicHp);
  e.hp = e.maxHp;
  e.xp = Math.round(e.xp * ENCOUNTER.chest.mimicHp);
  e.state = "recover";
  e.t = 0.6;
  w.enemies.push(e);
  burst(w, enc.x, enc.y, "#ff3355", 18, 240);
  w.shake = Math.max(w.shake, 6);
}

/**
 * Something died: what an elite leaves (returned enemies join the fight at
 * once), what a role pays, and the Hunger Pact's meal.
 */
export function onDeath(w: World, e: Enemy): Enemy[] {
  const heal = killHeal(w);
  if (heal > 0 && e.xp > 0) healPlayer(w, w.player.d.maxHp * heal);
  const enc = w.encounter;
  if (enc && e.role) {
    enc.stage = "done";
    if (e.role === "thief") pay(w, gold(w, ENCOUNTER.thief.gold), "THIEF CAUGHT", e, upItem(w));
    else if (e.role === "rival") pay(w, gold(w, ENCOUNTER.rival.gold), `${enc.name.toUpperCase()} YIELDS`, e, upItem(w));
    else pay(w, gold(w, ENCOUNTER.chest.gold * 2), "THE MIMIC IS DEAD", e, upItem(w, 2));
  }
  return affixDeath(w, e);
}

/** Keep the thief's way out inside the room, for the view. */
export function escapePoint(w: World): { x: number; y: number } | null {
  const enc = w.encounter;
  if (!enc || enc.kind !== "thief" || enc.stage !== "active" || enc.roomId !== w.roomId) return null;
  return { x: clamp(enc.x, 0, ROOM.w), y: clamp(enc.y, 0, ROOM.h) };
}

/**
 * The encounter as a saved gate should carry it: rebuilt field by field from
 * untrusted input, or null. A gate resumes at the start of its room with the
 * room's enemies gone, so anything mid-run starts again: an encounter whose
 * room was already cleared and that was not simply waiting for E is over; one
 * in an uncleared room waits to be met again. A pact taken stays in force.
 */
export function resumeEncounter(raw: unknown, rooms: { id: number; cleared: boolean }[]): Encounter | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.kind !== "string" || !(ENCOUNTER_KINDS as string[]).includes(r.kind)) return null;
  const room = rooms.find((x) => x.id === r.roomId);
  if (!room) return null;
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const kind = r.kind as EncounterKind;
  const was = typeof r.stage === "string" ? r.stage : "done";
  // Saved in the step its room was cleared, an altar, cart, chest or vault had not yet
  // turned to its offer: keep it active so the next step offers it, rather than losing it.
  const offers = kind === "altar" || kind === "cart" || kind === "chest" || kind === "vault";
  const stage: Encounter["stage"] =
    was === "done" ? "done" : was === "offer" ? "offer" : room.cleared ? (was === "active" && offers ? "active" : "done") : "waiting";
  const pact = typeof r.pact === "string" && (PACT_IDS as string[]).includes(r.pact) ? (r.pact as PactId) : null;
  return {
    kind,
    roomId: room.id,
    stage,
    t: 0,
    wave: 0,
    x: num(r.x, 0, ROOM.w, ROOM.w / 2),
    y: num(r.y, 0, ROOM.h, ROOM.h / 2),
    offer: Math.floor(num(r.offer, 0, kind === "altar" ? PACT_IDS.length - 1 : WARES.length - 1, 0)),
    pact,
    mimic: r.mimic === true,
    name: typeof r.name === "string" && RIVALS.includes(r.name) ? r.name : RIVALS[0],
    tiles: [],
  };
}
