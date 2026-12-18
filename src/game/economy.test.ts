import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { ECONOMY, MERCHANT, RANK_IDS, RANKS, RESET, type Rank } from "./config";
import { flaskPrice, goldText, itemPrice, priceScale, resetPrice, restockPrice, sellPrice, sellScale, shelfRank, supplyPrice } from "./economy";
import { FLASK, ITEMS, makeItem, PERK_COUNT, PERK_IDS, PERKS, POTION, PRICE, SELL, SHOP_POOL, type Rarity } from "./items";
import { hubAction } from "./profile";
import { hubButtons } from "./ui";
import { createWorld, type World } from "./world";

/**
 * Gold a sharp hunter late in each rank earns from one cleared gate, kills
 * and loot sold, heat 0: economy.test.ts in balance/ measured it (docs/ECONOMY.md).
 * The bands below are in these gates, so a change to rewards shows up here.
 */
const GATE: Record<Rank, number> = { E: 540, D: 1470, C: 4200, B: 7300, A: 20000, S: 31000 };
/** Ledger Marks a week for a hunter who plays most days (docs/ECONOMY.md). */
const MARKS_WEEK = 430;

/** A world whose hunter is at this rank and the rank's first level, in this New Game+ cycle. */
function hunter(rank: Rank, cycle = 0): World {
  const w = createWorld(seeded(3));
  w.profile.hunterRank = rank;
  w.player.prog.level = RANKS[rank].minLevel;
  w.profile.cycle = cycle;
  w.today = 20800;
  return w;
}
const base = (r: Rarity) => SHOP_POOL.find((id) => ITEMS[id].rarity === r)!;

describe("gold prices follow the hunter", () => {
  it("take the rank's scale from the table, and the higher of rank and level", () => {
    for (const r of RANK_IDS) expect(priceScale(hunter(r))).toBe(ECONOMY.scale[r]);
    const w = hunter("E");
    w.player.prog.level = RANKS.B.minLevel;
    expect(shelfRank(w.profile, w.player.prog.level)).toBe("B");
    expect(itemPrice(w, "iron_fang")).toBe(PRICE.common * ECONOMY.scale.B);
    expect(supplyPrice(w, "potion")).toBe(POTION.price * ECONOMY.scale.B);
    expect(resetPrice(w)).toBe(RESET.price * ECONOMY.scale.B);
    expect(flaskPrice(w)).toBe(FLASK.cost[0] * ECONOMY.scale.B);
  });

  it("rise with each New Game+ cycle as its pay does", () => {
    expect(priceScale(hunter("S", 3))).toBe(ECONOMY.scale.S * (1 + 3 * ECONOMY.cycle));
  });

  it("cost about the same share of a gate at every rank", () => {
    // Shelf gear in gates of the rank it is bought at: a rare one or two, an epic two to four.
    for (const r of RANK_IDS) {
      const w = hunter(r);
      const gates = (rarity: Rarity) => itemPrice(w, base(rarity)) / GATE[r];
      expect(gates("common")).toBeLessThan(0.35);
      expect(gates("rare")).toBeGreaterThan(0.5);
      expect(gates("rare")).toBeLessThan(2.5);
      expect(gates("epic")).toBeGreaterThan(1.2);
      expect(gates("epic")).toBeLessThan(5.5);
      // A health potion stays a small part of a gate.
      expect(supplyPrice(w, "potion") / GATE[r]).toBeLessThan(0.1);
    }
    // A legendary (Rank A and S shelves) is about an hour: fifteen to thirty gates.
    for (const r of ["A", "S"] as Rank[]) {
      const g = itemPrice(hunter(r), base("legendary")) / GATE[r];
      expect(g).toBeGreaterThan(15);
      expect(g).toBeLessThan(30);
    }
  });

  it("make the late game's hoard mean something", () => {
    // The owner's level 60 hunter in the third New Game+ cycle holds about 970,000 gold.
    expect(itemPrice(hunter("S", 3), base("legendary"))).toBeGreaterThan(970000);
  });
});

describe("selling never pays more than buying", () => {
  it("at any rank and cycle, even with every perk", () => {
    for (const r of RANK_IDS) {
      for (const cycle of [0, 3]) {
        const w = hunter(r, cycle);
        expect(sellScale(w)).toBeLessThanOrEqual(priceScale(w));
        for (const id of SHOP_POOL) {
          const pool = PERK_IDS.filter((p) => PERKS[p].slots.includes(ITEMS[id].slot));
          const owned = makeItem(id, pool.slice(0, PERK_COUNT[ITEMS[id].rarity]));
          expect(sellPrice(w, owned)).toBeLessThan(itemPrice(w, owned));
        }
      }
    }
  });

  it("buying and selling back loses gold", () => {
    const w = hunter("C");
    w.profile.shop.stock = [makeItem(base("epic"), [])];
    w.profile.gold = 1e6;
    hubAction(w, "buy:0");
    hubAction(w, "sell:0");
    expect(w.profile.gold).toBeLessThan(1e6);
    expect(w.profile.gold).toBe(1e6 - PRICE.epic * ECONOMY.scale.C + SELL.epic * ECONOMY.sell.C);
  });

  it("loot sells for more as the hunter climbs", () => {
    expect(sellPrice(hunter("S"), "iron_fang")).toBe(SELL.common * ECONOMY.sell.S);
  });
});

describe("stock resets", () => {
  it("the first each day is free, then each costs more, up to a limit", () => {
    const w = hunter("B");
    w.profile.gold = 0;
    expect(restockPrice(w)).toBe(0);
    hubAction(w, "shop:reroll");
    expect(w.profile.shop.rerolls).toBe(1);
    const second = ECONOMY.restock.price * ECONOMY.scale.B;
    expect(restockPrice(w)).toBe(second);
    // Not without the gold.
    hubAction(w, "shop:reroll");
    expect(w.profile.shop.rerolls).toBe(1);
    w.profile.gold = 1e7;
    hubAction(w, "shop:reroll");
    expect(w.profile.gold).toBe(1e7 - second);
    expect(restockPrice(w)).toBe(second * 2);
    while (restockPrice(w) !== null) hubAction(w, "shop:reroll");
    expect(w.profile.shop.rerolls).toBe(ECONOMY.restock.perDay);
    const button = hubButtons({ ...w, tab: "shop" } as World).find((b) => b.id === "shop:reroll")!;
    expect(button.enabled).toBe(false);
  });
});

describe("the merchant's Marks", () => {
  it("cosmetics take one to two weeks of bounties; goods a few days", () => {
    expect(MERCHANT.price.glow / MARKS_WEEK).toBeGreaterThanOrEqual(1);
    expect(MERCHANT.price.glow / MARKS_WEEK).toBeLessThanOrEqual(2);
    expect(MERCHANT.price.aura).toBe(MERCHANT.price.glow);
    for (const k of ["token", "book", "rare", "epic", "sigil"] as const) expect(MERCHANT.price[k]).toBeLessThan(MARKS_WEEK / 2);
  });
});

describe("price text", () => {
  it("stays short enough for a button", () => {
    expect(goldText(950)).toBe("950");
    expect(goldText(62500)).toBe("62,500");
    expect(goldText(625000)).toBe("625k");
    expect(goldText(1562500)).toBe("1.56M");
  });
});

describe("the auto-buy gold floor", () => {
  it("moves by a step that follows prices", () => {
    const w = hunter("S");
    hubAction(w, "floor:+");
    expect(w.profile.goldFloor).toBe(ECONOMY.floorStep * ECONOMY.scale.S);
    hubAction(w, "floor:-");
    expect(w.profile.goldFloor).toBe(0);
  });
});
