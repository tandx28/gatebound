/**
 * What things cost in gold, for this hunter. Gate gold grows about
 * twenty-fold from Rank E to Rank S and again with New Game+, so fixed prices
 * would be out of reach early and meaningless late. Every gold price in town
 * is a base (config.ts, items.ts) times `priceScale`; selling uses the
 * flatter `sellScale`. The measured income behind the numbers is in
 * docs/ECONOMY.md (economy.test.ts prints it again).
 */
import { ECONOMY, RANK_IDS, rankForLevel, RESET, type Rank } from "./config";
import { BAG, FLASK, itemDef, POTION, sellValue, STONE, type BagId } from "./items";
import type { Profile, World } from "./state";

/** The rank the shop serves: the higher of the hunter's rank and the rank their level suits. */
export function shelfRank(pr: Profile, level: number): Rank {
  const byLevel = rankForLevel(level);
  return RANK_IDS.indexOf(byLevel) > RANK_IDS.indexOf(pr.hunterRank) ? byLevel : pr.hunterRank;
}

/** The multiplier on every gold price in town for this hunter. */
export function priceScale(w: World): number {
  return ECONOMY.scale[shelfRank(w.profile, w.player.prog.level)] * (1 + ECONOMY.cycle * w.profile.cycle);
}

/** The multiplier on what selling pays: never above `priceScale`, so buying to sell back never pays. */
export function sellScale(w: World): number {
  return ECONOMY.sell[shelfRank(w.profile, w.player.prog.level)];
}

/** A base price as this hunter pays it. */
export function priced(w: World, base: number): number {
  return Math.round(base * priceScale(w));
}

/** What an owned item costs on the shelf. */
export function itemPrice(w: World, owned: string): number {
  const def = itemDef(owned);
  return def ? priced(w, def.price) : 0;
}

/** What selling an owned item pays this hunter. */
export function sellPrice(w: World, owned: string): number {
  return sellValue(owned, sellScale(w));
}

/** Supplies the shop sells for gold, by id. */
export function supplyPrice(w: World, id: "potion" | "stone" | BagId): number {
  return priced(w, id === "potion" ? POTION.price : id === "stone" ? STONE.price : BAG[id].price);
}

/** The next flask upgrade's price, or undefined when the flask is full. */
export function flaskPrice(w: World): number | undefined {
  const base = FLASK.cost[w.profile.flask.size - FLASK.start];
  return base === undefined ? undefined : priced(w, base);
}

/** A Blank Page's price. */
export function resetPrice(w: World): number {
  return priced(w, RESET.price);
}

/**
 * The next stock reset's price: 0 for the day's free one, then the restock
 * price doubling each time (up to its cap), or null when no more are allowed today.
 */
export function restockPrice(w: World): number | null {
  const n = w.profile.shop.rerolls;
  if (n < 1) return 0;
  if (n >= ECONOMY.restock.perDay) return null;
  return priced(w, ECONOMY.restock.price * Math.min(ECONOMY.restock.maxDouble, 2 ** (n - 1)));
}

/** How far one press of + or − moves the auto-buy gold floor: 100 at Rank E, scaled like prices. */
export function floorStep(w: World): number {
  return priced(w, ECONOMY.floorStep);
}

/** A gold amount short enough for a price button: 950, 12,400, 625k, 1.56M. */
export function goldText(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M`;
  if (v >= 1e5) return `${Math.round(v / 1e3)}k`;
  return v.toLocaleString("en-US");
}
