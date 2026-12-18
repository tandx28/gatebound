/**
 * The wandering merchant: what Ledger Marks buy. The stock turns over each
 * day, drawn from a generator seeded by the date (never `w.rng`), so everyone
 * sees the same shelf. Cosmetics change only how the hunter looks: the glow
 * of the weapon in hand, the motes around the hunter, an epithet on the
 * Lodge's wall. The render reads them through `glowTint` and `auraTint`.
 */
import { pick } from "../engine/rng";
import { dayRng, dateKey } from "./bounties";
import { MERCHANT, RANK_IDS, SKILL_IDS, SKILL_RANK, SKILLS, type Rank, type SkillId } from "./config";
import { DROPS, itemDef, itemName, makeItem, perksOf, rollDrop, rollPerks, type Rarity } from "./items";
import type { Profile, World } from "./state";

/** A colour the hunter can buy for their weapon's glow or their aura. */
export interface Tint {
  id: string;
  name: string;
  color: number;
}

/** Weapon glows: replace the weapon's own glow colour while worn. */
export const GLOWS: Tint[] = [
  { id: "ember", name: "Ember", color: 0xff7a3a },
  { id: "verdigris", name: "Verdigris", color: 0x4affc0 },
  { id: "duskrose", name: "Dusk Rose", color: 0xff6aa8 },
  { id: "palegold", name: "Pale Gold", color: 0xffe39a },
  { id: "violet", name: "Deep Violet", color: 0x9a6aff },
  { id: "frost", name: "Frost White", color: 0xe8f6ff },
  { id: "ledger", name: "Ledger Blue", color: 0x3aa0ff },
  { id: "bloodmoon", name: "Blood Moon", color: 0xff3a3a },
];

/** Aura colours: motes that drift round the hunter, in the plaza and in gates. */
export const AURAS: Tint[] = [
  { id: "lantern", name: "Lantern Glow", color: 0xffc46a },
  { id: "cistern", name: "Cistern Blue", color: 0x6ac8ff },
  { id: "moss", name: "Moss Light", color: 0x8aff7a },
  { id: "ash", name: "Ash Grey", color: 0xb8b0a8 },
  { id: "rose", name: "Rosewater", color: 0xff9ac8 },
  { id: "inkblot", name: "Inkblot", color: 0x7a6aff },
  { id: "dawn", name: "Dawnbreak", color: 0xffe0a0 },
  { id: "verdant", name: "Verdant", color: 0x3affa0 },
];

/** Epithets: words after the hunter's name on the Lodge's wall. Nothing else. */
export const EPITHETS: { id: string; name: string }[] = [
  { id: "lamplit", name: "the Lamplit" },
  { id: "ferryfriend", name: "Friend of the Ferry" },
  { id: "boardsworn", name: "Board-Sworn" },
  { id: "lanternbearer", name: "Lantern-Bearer" },
  { id: "unhurried", name: "the Unhurried" },
  { id: "ashwalker", name: "Ash-Walker" },
  { id: "wellwarden", name: "Warden of the Well" },
  { id: "lastbell", name: "of the Last Bell" },
];

export type OfferKind = "glow" | "aura" | "epithet" | "token" | "book" | "rare" | "epic" | "sigil";

export interface Offer {
  kind: OfferKind;
  /** The cosmetic's id ("glow:ember"); "" for anything used up. */
  id: string;
  name: string;
  desc: string;
  price: number;
}

/** Everything else the merchant may carry, beside the day's two cosmetics. */
const GOODS: OfferKind[] = ["epithet", "token", "book", "rare", "epic", "sigil"];

function cosmetic(kind: "glow" | "aura" | "epithet", rng: () => number): Offer {
  if (kind === "epithet") {
    const e = EPITHETS[pick(rng, EPITHETS.length)];
    return { kind, id: `epithet:${e.id}`, name: `Epithet: ${e.name}`, desc: "Written after your name on the Lodge's wall. Pure vanity.", price: MERCHANT.price.epithet };
  }
  const list = kind === "glow" ? GLOWS : AURAS;
  const t = list[pick(rng, list.length)];
  return kind === "glow"
    ? { kind, id: `glow:${t.id}`, name: `Weapon glow: ${t.name}`, desc: "Your weapon in hand glows this colour, whatever it is. Change it at the Lodge.", price: MERCHANT.price.glow }
    : { kind, id: `aura:${t.id}`, name: `Aura: ${t.name}`, desc: "Motes of this colour drift off your weapon, in town and in gates. Change it at the Lodge.", price: MERCHANT.price.aura };
}

const GOODS_TEXT: Record<Exclude<OfferKind, "glow" | "aura" | "epithet">, [string, string]> = {
  token: ["Re-roll token", "Rolls new perks onto the weapon in hand. Used from this stall."],
  book: ["Skill book", "One of your skills that can still improve gains a rank."],
  rare: ["Sealed crate (rare)", "A rare item of your rank's make, perks rolled. Goes to your bag."],
  epic: ["Sealed crate (epic)", "An epic item, perks rolled. Goes to your bag."],
  sigil: ["Heat sigil", "The next gate you clear pays half again in gold, and one more item."],
};

/** The day's stock: a weapon glow, an aura, and four other goods. Same date, same shelf. */
export function merchantStock(day: number): Offer[] {
  const rng = dayRng(dateKey(day), "merchant");
  const out: Offer[] = [cosmetic("glow", rng), cosmetic("aura", rng)];
  const goods = [...GOODS];
  while (out.length < MERCHANT.offers && goods.length > 0) {
    const kind = goods.splice(pick(rng, goods.length), 1)[0];
    if (kind === "epithet") out.push(cosmetic("epithet", rng));
    else {
      const [name, desc] = GOODS_TEXT[kind as keyof typeof GOODS_TEXT];
      out.push({ kind, id: "", name, desc, price: MERCHANT.price[kind] });
    }
  }
  return out;
}

/** Why an offer cannot be bought now, or null if it can. */
export function offerBlock(w: World, i: number): string | null {
  const pr = w.profile;
  const offer = merchantStock(w.today)[i];
  if (!offer || w.today <= 0) return "GONE";
  if (pr.merchant.day === w.today && pr.merchant.bought.includes(i)) return "SOLD";
  if (offer.id && pr.cosmetics.includes(offer.id)) return "OWNED";
  if (offer.kind === "book" && openSkills(pr).length === 0) return "ALL MASTERED";
  if ((offer.kind === "rare" || offer.kind === "epic") && pr.inventory.length >= DROPS.bagSize) return "BAG FULL";
  if (pr.marks < offer.price) return `${offer.price} M`;
  return null;
}

function openSkills(pr: Profile): SkillId[] {
  return SKILL_IDS.filter((id) => pr.skillRanks[id] < SKILL_RANK.max);
}

/** Weights that give only one rarity, for a crate. */
function only(rarity: Rarity): Record<Rarity, number> {
  return { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, mythic: 0, [rarity]: 1 };
}

/** Buy offer `i` of today's stock. Returns a line saying what was bought, or null. Uses `w.rng` for what a crate holds. */
export function buyOffer(w: World, i: number): string | null {
  if (offerBlock(w, i) !== null) return null;
  const pr = w.profile;
  const offer = merchantStock(w.today)[i];
  if (pr.merchant.day !== w.today) pr.merchant = { day: w.today, bought: [] };
  pr.marks -= offer.price;
  pr.merchant.bought.push(i);
  w.dirty = true;
  switch (offer.kind) {
    case "glow":
    case "aura":
    case "epithet":
      pr.cosmetics.push(offer.id);
      // Bought to be worn: put it on at once.
      pr[offer.kind] = offer.id.slice(offer.kind.length + 1);
      return offer.name;
    case "token":
      pr.tokens += 1;
      return "Re-roll token";
    case "sigil":
      pr.sigils += 1;
      return "Heat sigil: the next gate cleared pays more";
    case "book": {
      const open = openSkills(pr);
      const id = open[pick(w.rng, open.length)];
      pr.skillRanks[id] += 1;
      return `${SKILLS[id].name} improved to rank ${pr.skillRanks[id]}`;
    }
    case "rare":
    case "epic": {
      const rank: Rank = RANK_IDS[Math.max(RANK_IDS.indexOf(pr.hunterRank), offer.kind === "epic" ? 2 : 0)];
      const item = rollDrop(rank, w.rng, only(offer.kind));
      pr.inventory.push(item);
      return `Found in the crate: ${itemName(item)}`;
    }
  }
}

/** The weapon in hand, if a token could re-roll it: it has perks and is not one of a kind. */
export function rerollTarget(pr: Profile): string | null {
  const owned = pr.equipped[pr.activeWeapon === 1 ? "weapon2" : "weapon"];
  const def = owned ? itemDef(owned) : undefined;
  if (!owned || !def || def.unique || perksOf(owned).length === 0) return null;
  return owned;
}

/** Spend a token: new perks on the weapon in hand (never the very same set). Returns the new item, or null. */
export function useToken(w: World): string | null {
  const pr = w.profile;
  const owned = rerollTarget(pr);
  if (pr.tokens <= 0 || !owned) return null;
  const def = itemDef(owned)!;
  let next = owned;
  for (let tries = 0; tries < 8 && next === owned; tries++) next = makeItem(def.id, rollPerks(def.id, w.rng));
  const slot = pr.activeWeapon === 1 ? "weapon2" : "weapon";
  pr.equipped[slot] = next;
  pr.tokens -= 1;
  w.dirty = true;
  return next;
}

export type WearSlot = "glow" | "aura" | "epithet";
const WEAR_TABLE: Record<WearSlot, { id: string; name: string }[]> = { glow: GLOWS, aura: AURAS, epithet: EPITHETS };

/** Owned cosmetics of one slot, in the table's order. */
export function ownedOf(pr: Profile, slot: WearSlot): { id: string; name: string }[] {
  return WEAR_TABLE[slot].filter((t) => pr.cosmetics.includes(`${slot}:${t.id}`));
}

/** Wear the next owned cosmetic of a slot, then none, then round again. */
export function cycleWear(pr: Profile, slot: WearSlot): void {
  const owned = ownedOf(pr, slot).map((t) => t.id);
  const now = pr[slot];
  const i = now === null ? -1 : owned.indexOf(now);
  pr[slot] = i + 1 < owned.length ? owned[i + 1] : null;
}

/** The name of what is worn in a slot, or "none". */
export function wornName(pr: Profile, slot: WearSlot): string {
  return WEAR_TABLE[slot].find((t) => t.id === pr[slot])?.name ?? "none";
}

/** The chosen weapon glow as a colour, or null to keep the weapon's own. Read by the render. */
export function glowTint(pr: Profile): number | null {
  return GLOWS.find((t) => t.id === pr.glow)?.color ?? null;
}

/** The chosen aura as a colour, or null for none. Read by the render. */
export function auraTint(pr: Profile): number | null {
  return AURAS.find((t) => t.id === pr.aura)?.color ?? null;
}

/** Cosmetics from a save: only ids that exist; the worn ones only if owned. */
export function parseCosmetics(pr: Profile, rf: Record<string, unknown>): void {
  const known = new Set([...GLOWS.map((t) => `glow:${t.id}`), ...AURAS.map((t) => `aura:${t.id}`), ...EPITHETS.map((t) => `epithet:${t.id}`)]);
  const raw = Array.isArray(rf.cosmetics) ? rf.cosmetics : [];
  pr.cosmetics = [...new Set(raw.filter((x): x is string => typeof x === "string" && known.has(x)))];
  for (const slot of ["glow", "aura", "epithet"] as WearSlot[]) {
    const v = rf[slot];
    pr[slot] = typeof v === "string" && pr.cosmetics.includes(`${slot}:${v}`) ? v : null;
  }
  const m = rf.merchant;
  if (typeof m === "object" && m !== null && !Array.isArray(m)) {
    const mm = m as Record<string, unknown>;
    const day = typeof mm.day === "number" && Number.isFinite(mm.day) ? Math.max(0, Math.min(1e7, Math.floor(mm.day))) : 0;
    const bought = Array.isArray(mm.bought) ? mm.bought.filter((n): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < MERCHANT.offers) : [];
    pr.merchant = { day, bought: [...new Set(bought)] };
  }
}

