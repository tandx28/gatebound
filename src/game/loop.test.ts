import { newPractice } from "./training";
import { describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { makeAlly } from "./allies";
import {
  bountyEvent,
  claimBounty,
  dailyBounties,
  dateKey,
  fitOf,
  newTally,
  objectiveText,
  setGateHeat,
  shapeOf,
  streakMult,
  syncBounties,
  weekStart,
  weeklyBounties,
  type Bounty,
  type Objective,
} from "./bounties";
import { BOUNTY, MERCHANT, STREAK, VIEW_H, VIEW_W } from "./config";
import { makeEnemy } from "./enemies";
import { itemDef, perksOf } from "./items";
import { isTownTab, loopAction, loopKill, loopRoomClear, loopRoomStart, loopTick, openPanel, TOWN_TABS } from "./loop";
import { AURAS, auraTint, buyOffer, cycleWear, glowTint, GLOWS, merchantStock, offerBlock, useToken } from "./merchant";
import { hubAction, newProfile, settleClear, settleRetreat } from "./profile";
import { lodgeRecords, noteRiftClear, trophies } from "./records";
import { parseSave, SAVE_VERSION, toSave } from "./save";
import { hurtPlayer } from "./state";
import { hubButtons, trackerEntries } from "./ui";
import { createWorld, enterGate, enterTower, toSelect, type World } from "./world";

/** 2026-12-16, a Wednesday. */
const DAY = 20803;

const hub = (day = DAY): World => {
  const w = createWorld(seeded(7));
  w.today = day;
  w.profile.introSeen = true;
  toSelect(w);
  syncBounties(w);
  return w;
};

/** A bounty with a hand-made objective, alone on the board. */
function only(w: World, obj: Objective, goal = 3, extra: Partial<Bounty> = {}): Bounty {
  const b: Bounty = { id: `${dateKey(w.today)}:0`, text: objectiveText(obj, goal), goal, have: 0, reward: { gold: 10, xp: 5, marks: 4 }, claimed: false, span: "daily", obj, ...extra };
  w.profile.bounties = [b];
  return b;
}

const obj = (shape: Objective["shape"], twist: Objective["twist"] = null, target = "", arg = ""): Objective => ({ shape, target, twist, arg });
const kill = (w: World, kind: Parameters<typeof makeEnemy>[0] = "swarmer") => loopKill(w, makeEnemy(kind, 100, 100, "E"));

describe("the calendar", () => {
  it("turns day numbers into dates and weeks without a Date", () => {
    expect(dateKey(0)).toBe("1970-01-01");
    expect(dateKey(DAY)).toBe("2026-12-16");
    expect(dateKey(DAY + 16)).toBe("2027-01-01");
    expect(dateKey(19782)).toBe("2024-02-29");
    expect(dateKey(weekStart(DAY))).toBe("2026-12-14");
    expect(weekStart(DAY + 5)).toBe(weekStart(DAY) + 7);
  });
});

describe("the bounty generator", () => {
  const fit = fitOf(newProfile());

  it("gives the same board for the same day, and another the next", () => {
    expect(dailyBounties(DAY, fit)).toEqual(dailyBounties(DAY, fit));
    expect(weeklyBounties(DAY, fit)).toEqual(weeklyBounties(DAY + 2, fit));
    expect(dailyBounties(DAY, fit).map((b) => b.text)).not.toEqual(dailyBounties(DAY + 1, fit).map((b) => b.text));
  });

  it("over 100 days draws many shapes, and never two alike on one day", () => {
    const pr = newProfile();
    pr.hunterRank = "B";
    pr.keys = 2;
    pr.gatesCleared = 20;
    pr.classUnlocked = true;
    pr.echoes = [{ kind: "brute", rank: "C", active: true }];
    pr.inventory = ["iron_fang", "militia_sword", "short_bow"];
    const f = fitOf(pr);
    const shapes = new Set<string>();
    const twists = new Set<string>();
    const texts = new Set<string>();
    for (let d = 0; d < 100; d++) {
      const day = dailyBounties(DAY + d, f);
      expect(day.length).toBe(BOUNTY.daily);
      expect(new Set(day.map((b) => b.obj!.shape.split("_")[0])).size).toBe(BOUNTY.daily);
      expect(new Set(day.map((b) => shapeOf(b.obj!))).size).toBe(BOUNTY.daily);
      for (const b of day) {
        shapes.add(shapeOf(b.obj!));
        if (b.obj!.twist) twists.add(b.obj!.twist);
        texts.add(b.text);
        expect(b.goal).toBeGreaterThan(0);
        expect(b.reward.marks).toBeGreaterThan(0);
      }
    }
    expect(shapes.size).toBeGreaterThan(80);
    expect(twists.size).toBe(8);
    expect(texts.size).toBeGreaterThan(150);
  });

  it("offers only what a new hunter can do", () => {
    for (let d = 0; d < 60; d++) {
      for (const b of [...dailyBounties(DAY + d, fit), ...weeklyBounties(DAY + 7 * d, fit)]) {
        const o = b.obj!;
        expect(["reach_tower", "reach_clock", "clear_key", "clear_sealed", "slay_rank"]).not.toContain(o.shape);
        expect(["heat", "echo", "weapon"]).not.toContain(o.twist);
        if (o.shape === "slay_kind") expect(["swarmer", "charger", "shooter"]).toContain(o.target);
        if (o.shape === "defeat_kind") expect(o.target).toBe("warden");
      }
    }
  });

  it("the weekly contract is three chained steps from one citizen, the last paying most", () => {
    const week = weeklyBounties(DAY, fit);
    expect(week.map((b) => b.step)).toEqual([0, 1, 2]);
    const who = week[0].note!.split(":")[0];
    for (const b of week) expect(b.note!.startsWith(who)).toBe(true);
    expect(week[2].reward.marks).toBeGreaterThan(week[0].reward.marks);
    expect(["defeat", "reach"]).toContain(week[2].obj!.shape.split("_")[0]);
  });

  it("the board turns over with the day and the week, keeping today's progress", () => {
    const w = hub();
    expect(w.profile.bounties.length).toBe(BOUNTY.daily + 3);
    w.profile.bounties[0].have = 1;
    syncBounties(w);
    expect(w.profile.bounties[0].have).toBe(1);
    w.today = DAY + 1;
    syncBounties(w);
    expect(w.profile.bounties[0].id.startsWith("2026-12-17")).toBe(true);
    expect(w.profile.bounties[0].have).toBe(0);
    expect(w.profile.bounties.filter((b) => b.span === "weekly")[0].id).toBe("W2026-12-14:0");
    w.today = DAY + 5;
    syncBounties(w);
    expect(w.profile.bounties.filter((b) => b.span === "weekly")[0].id).toBe("W2026-12-21:0");
  });
});

describe("bounty progress", () => {
  it("slay counts kills, by kind and by rank; summoned minions do not count", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("slay_kind", null, "charger"));
    kill(w, "swarmer");
    kill(w, "charger");
    expect(b.have).toBe(1);
    const any = only(w, obj("slay_any"));
    const egg = makeEnemy("egg", 0, 0, "E");
    loopKill(w, egg);
    kill(w);
    expect(any.have).toBe(1);
    const ranked = only(w, obj("slay_rank", null, "D"));
    kill(w);
    expect(ranked.have).toBe(0);
  });

  it("without dashing: a dash in the room stops kills there from counting until the next room", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("slay_any", "nodash"));
    kill(w);
    w.tally.dashes += 1;
    kill(w);
    expect(b.have).toBe(1);
    loopRoomStart(w);
    kill(w);
    expect(b.have).toBe(2);
  });

  it("without being hit, and without a potion", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("clear_rooms", "unhit"));
    loopRoomClear(w);
    w.player.iframes = 0;
    hurtPlayer(w, 1);
    loopRoomClear(w);
    expect(b.have).toBe(1);
    const p = only(w, obj("slay_any", "nopotion"));
    kill(w);
    w.run.usedPotion = true;
    kill(w);
    expect(p.have).toBe(1);
  });

  it("skills only: a basic attack in the room spoils it", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("defeat_any", "skills"));
    kill(w, "warden");
    w.run.swings += 1;
    kill(w, "warden");
    expect(b.have).toBe(1);
  });

  it("fast: a room or boss counts only inside the time", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("clear_rooms", "fast", "", "30"));
    loopTick(w, 10);
    loopRoomClear(w);
    loopRoomStart(w);
    loopTick(w, 31);
    loopRoomClear(w);
    expect(b.have).toBe(1);
  });

  it("heat, an echo on the field, a weapon type", () => {
    const w = hub();
    enterGate(w, "E");
    const h = only(w, obj("slay_any", "heat"));
    kill(w);
    setGateHeat(w, 2);
    kill(w);
    expect(h.have).toBe(1);
    const e = only(w, obj("slay_any", "echo"));
    kill(w);
    w.allies.push(makeAlly({ kind: "brute", rank: "E", active: true }, 0, 0, 10));
    kill(w);
    expect(e.have).toBe(1);
    const wp = only(w, obj("slay_any", "weapon", "", "bow"));
    w.player.weapon = "sword";
    kill(w);
    w.player.weapon = "bow";
    kill(w);
    expect(wp.have).toBe(1);
  });

  it("survive counts whole seconds while enemies stand", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("survive"), 120);
    w.enemies = [makeEnemy("swarmer", 0, 0, "E")];
    for (let i = 0; i < 25; i++) loopTick(w, 0.1);
    expect(b.have).toBe(2);
    w.enemies = [];
    loopTick(w, 5);
    expect(b.have).toBe(2);
  });

  it("clear and collect count when a gate is won; collect also when leaving by stone", () => {
    const w = hub();
    enterGate(w, "E");
    w.profile.bounties = [];
    const gates = only(w, obj("clear_gates", null, "E"), 2);
    const gold = { ...gates, id: "x:1", obj: obj("collect_gold"), goal: 500, have: 0 };
    const items = { ...gates, id: "x:2", obj: obj("collect_items"), goal: 5, have: 0 };
    w.profile.bounties.push(gold, items);
    w.run.gold = 120;
    w.run.items = ["iron_fang"];
    settleClear(w);
    expect(gates.have).toBe(1);
    expect(gold.have).toBe(120);
    expect(items.have).toBe(1);
    enterGate(w, "E");
    w.run.gold = 30;
    settleRetreat(w);
    expect(gates.have).toBe(1);
    expect(gold.have).toBe(150);
  });

  it("reach: the tower floor and the rooms of one gate are bests, not sums", () => {
    const w = hub();
    w.profile.hunterRank = "C";
    enterTower(w);
    const b = only(w, obj("reach_tower"), 3);
    w.towerFloor = 2;
    loopTick(w, 0.01);
    expect(b.have).toBe(2);
    w.towerFloor = 3;
    loopTick(w, 0.01);
    expect(b.have).toBe(3);
    enterGate(w, "E");
    const deep = only(w, obj("reach_deep"), 4);
    loopRoomClear(w);
    loopRoomClear(w);
    enterGate(w, "E");
    loopRoomClear(w);
    expect(deep.have).toBe(2);
  });

  it("a weekly step counts only once the one before is claimed", () => {
    const w = hub();
    enterGate(w, "E");
    const a: Bounty = { id: "W:0", text: "", goal: 1, have: 0, reward: { gold: 1, xp: 1, marks: 1 }, claimed: false, span: "weekly", obj: obj("slay_any"), step: 0 };
    const b: Bounty = { ...a, id: "W:1", step: 1, goal: 5 };
    w.profile.bounties = [a, b];
    kill(w);
    expect(a.have).toBe(1);
    expect(b.have).toBe(0);
    claimBounty(w, "W:0");
    kill(w);
    expect(b.have).toBe(1);
  });

  it("the tracker leaves out a weekly step still waiting on the one before", () => {
    const w = hub();
    w.profile.quests.main = 999;
    for (const b of w.profile.bounties) if (b.span === "daily") b.claimed = true;
    const texts = trackerEntries(w.profile).map((e) => e.text);
    const week = w.profile.bounties.filter((b) => b.span === "weekly");
    expect(texts).toEqual([week[0].text]);
  });

  it("the ultimate showcase counts nothing", () => {
    const w = hub();
    enterGate(w, "E");
    const b = only(w, obj("slay_any"));
    w.practice = newPractice("ledgers_favour", 0, 0);
    bountyEvent(w, { e: "kill", kind: "swarmer", boss: false });
    expect(b.have).toBe(0);
  });
});

describe("claiming and the streak", () => {
  it("claiming pays gold, experience and Marks once, at the board", () => {
    const w = hub();
    const b = only(w, obj("slay_any"), 1);
    b.reward = { gold: 50, xp: 30, marks: 10 };
    const gold = w.profile.gold;
    expect(hubAction(w, "bounty:0")).toBe(null);
    expect(w.profile.marks).toBe(0);
    b.have = 1;
    hubAction(w, "bounty:0");
    expect(w.profile.gold).toBe(gold + 50);
    expect(w.profile.marks).toBe(10);
    expect(w.player.prog.xp + w.player.prog.level).toBeGreaterThan(1);
    hubAction(w, "bounty:0");
    expect(w.profile.marks).toBe(10);
    expect(w.profile.records.bounties).toBe(1);
  });

  it("consecutive days raise the streak to 7 and the Marks with it; a missed day starts again", () => {
    const w = hub();
    for (let d = 0; d < 9; d++) {
      w.today = DAY + d;
      const b = only(w, obj("slay_any"), 1, { have: 1 });
      b.reward.marks = 10;
      claimBounty(w, b.id);
      expect(w.profile.streak.count).toBe(Math.min(STREAK.cap, d + 1));
    }
    expect(streakMult(7)).toBeCloseTo(1 + STREAK.perDay * 6);
    const before = w.profile.marks;
    w.today = DAY + 8;
    const again = only(w, obj("slay_any"), 1, { have: 1, id: "second" });
    again.reward.marks = 10;
    claimBounty(w, "second");
    expect(w.profile.marks - before).toBe(Math.round(10 * streakMult(7)));
    expect(w.profile.streak.count).toBe(7);
    w.today = DAY + 11;
    const late = only(w, obj("slay_any"), 1, { have: 1 });
    claimBounty(w, late.id);
    expect(w.profile.streak.count).toBe(1);
  });
});

describe("the wandering merchant", () => {
  it("stocks six offers a day, the same all day, different the next", () => {
    expect(merchantStock(DAY)).toEqual(merchantStock(DAY));
    expect(merchantStock(DAY).length).toBe(MERCHANT.offers);
    expect(merchantStock(DAY).map((o) => o.kind).slice(0, 2)).toEqual(["glow", "aura"]);
    const seen = new Set<string>();
    for (let d = 0; d < 30; d++) seen.add(merchantStock(DAY + d).map((o) => o.name).join("|"));
    expect(seen.size).toBeGreaterThan(25);
  });

  it("selling a glow takes Marks, wears it, and shows in what the render reads; each offer sells once a day", () => {
    const w = hub();
    const glow = merchantStock(DAY)[0];
    expect(offerBlock(w, 0)).toBe(`${glow.price} M`);
    w.profile.marks = 1000;
    hubAction(w, "merchant:0");
    expect(w.profile.marks).toBe(1000 - glow.price);
    expect(w.profile.cosmetics).toContain(glow.id);
    expect(glowTint(w.profile)).toBe(GLOWS.find((t) => `glow:${t.id}` === glow.id)!.color);
    expect(buyOffer(w, 0)).toBe(null);
    cycleWear(w.profile, "glow");
    expect(glowTint(w.profile)).toBe(null);
    expect(auraTint(w.profile)).toBe(null);
    w.profile.aura = AURAS[0].id;
    expect(auraTint(w.profile)).toBe(AURAS[0].color);
  });

  it("every kind of good does what it says", () => {
    for (let d = 0; d < 40; d++) {
      const w = hub(DAY + d);
      w.profile.marks = 5000;
      w.profile.equipped.weapon = "militia_sword+bleed";
      merchantStock(w.today).forEach((o, i) => {
        const before = { ...w.profile, inventory: [...w.profile.inventory], skillRanks: { ...w.profile.skillRanks } };
        expect(buyOffer(w, i)).not.toBe(null);
        if (o.kind === "token") expect(w.profile.tokens).toBe(before.tokens + 1);
        if (o.kind === "sigil") expect(w.profile.sigils).toBe(before.sigils + 1);
        if (o.kind === "rare" || o.kind === "epic") expect(itemDef(w.profile.inventory.at(-1)!)!.rarity).toBe(o.kind);
        if (o.kind === "book") expect(Object.values(w.profile.skillRanks).reduce((a, b) => a + b)).toBe(Object.values(before.skillRanks).reduce((a, b) => a + b) + 1);
      });
    }
  });

  it("a token re-rolls the weapon in hand's perks", () => {
    const w = hub();
    w.profile.equipped.weapon = "gatecleaver+bleed+burn";
    w.profile.tokens = 1;
    expect(useToken(w)).not.toBe(null);
    expect(w.profile.tokens).toBe(0);
    expect(w.profile.equipped.weapon).not.toBe("gatecleaver+bleed+burn");
    expect(perksOf(w.profile.equipped.weapon!).length).toBe(2);
    expect(useToken(w)).toBe(null);
  });

  it("a heat sigil adds gold and an item to the next gate cleared", () => {
    const w = hub();
    w.profile.sigils = 1;
    enterGate(w, "E");
    w.run.gold = 100;
    settleClear(w);
    expect(w.profile.sigils).toBe(0);
    expect(w.run.summary[0]).toBe("+150 gold");
  });
});

describe("records", () => {
  it("a cleared gate sets its time, heat and kills; the rift hook keeps the fastest", () => {
    const w = hub();
    enterGate(w, "D");
    setGateHeat(w, 3);
    kill(w);
    kill(w);
    loopTick(w, 95);
    settleClear(w);
    const r = w.profile.records;
    expect(r.gate.D).toBe(95);
    expect(r.heat.D).toBe(3);
    expect(r.mostKills).toBe(2);
    expect(noteRiftClear(w, 200)).toBe(true);
    expect(noteRiftClear(w, 300)).toBe(false);
    expect(r.rift).toBe(200);
    expect(lodgeRecords(w.profile).find(([k]) => k === "Fastest Daily Rift")![1]).toBe("3:20");
  });

  it("the trophy hall hangs one plaque per boss kind killed", () => {
    const w = hub();
    w.profile.kills = { warden: 3, swarmer: 40, queen: 1 };
    expect(trophies(w.profile).map((t) => [t.kind, t.count])).toEqual([["warden", 3], ["queen", 1]]);
  });
});

describe("the town panels on the board", () => {
  it("open from a building, and their buttons fit 1280 x 720 without overlapping", () => {
    const w = hub();
    w.profile.marks = 500;
    w.profile.tokens = 1;
    w.profile.equipped.weapon = "gatecleaver+bleed+burn";
    w.profile.cosmetics = ["glow:ember", "aura:moss", "epithet:lamplit"];
    for (const tab of [...TOWN_TABS, "quests" as const]) {
      if (isTownTab(tab)) openPanel(w, tab);
      else w.tab = tab;
      expect(w.tab).toBe(tab);
      const bs = hubButtons(w);
      // The panels are pages of their sections now: the merchant is reached from the Market's page row.
      if (tab === "merchant" || tab === "trophies") expect(bs.some((b) => b.id === `tab:${tab}`)).toBe(true);
      for (const b of bs) {
        expect(b.rect.x).toBeGreaterThanOrEqual(0);
        expect(b.rect.x + b.rect.w).toBeLessThanOrEqual(VIEW_W);
        expect(b.rect.y + b.rect.h).toBeLessThanOrEqual(VIEW_H - 30);
      }
      for (let i = 0; i < bs.length; i++)
        for (let j = i + 1; j < bs.length; j++) {
          const a = bs[i].rect;
          const c = bs[j].rect;
          expect(a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h, `${tab}: ${bs[i].id} / ${bs[j].id}`).toBe(false);
        }
    }
    openPanel(w, "archive");
    expect(w.tab).toBe("bounties");
    expect(loopAction(w, "town", "lodge")).toBe(true);
    expect(w.tab).toBe("lodge");
    expect(loopAction(w, "town", "constructor")).toBe(false);
  });
});

describe("the save", () => {
  it("round-trips Marks, bounties, the streak, cosmetics and records", () => {
    const w = hub();
    w.profile.marks = 42;
    w.profile.bounties[0].have = 1;
    w.profile.streak = { day: "2026-12-15", count: 3 };
    w.profile.cosmetics = ["glow:ember", "aura:moss"];
    w.profile.glow = "ember";
    w.profile.aura = "moss";
    w.profile.tokens = 2;
    w.profile.sigils = 1;
    w.profile.merchant = { day: DAY, bought: [0, 3] };
    w.profile.records.rift = 99;
    w.profile.records.heat = { C: 4 };
    const back = parseSave(toSave(w))!.profile;
    expect(back.marks).toBe(42);
    expect(back.bounties).toEqual(w.profile.bounties);
    expect(back.streak).toEqual(w.profile.streak);
    expect(back.cosmetics).toEqual(w.profile.cosmetics);
    expect([back.glow, back.aura, back.epithet]).toEqual(["ember", "moss", null]);
    expect([back.tokens, back.sigils]).toEqual([2, 1]);
    expect(back.merchant).toEqual({ day: DAY, bought: [0, 3] });
    expect(back.records).toEqual(w.profile.records);
  });

  it("an old save without any of it loads with empty defaults; nonsense is dropped", () => {
    const old = parseSave({ v: SAVE_VERSION, prog: { level: 3, xp: 0, points: 0, stats: {} }, profile: { gold: 10 } })!;
    expect(old.profile.marks).toBe(0);
    expect(old.profile.bounties).toEqual([]);
    expect(old.profile.streak).toEqual({ day: "", count: 0 });
    expect(old.profile.cosmetics).toEqual([]);
    expect(old.profile.records.gate).toEqual({});
    const bad = parseSave({
      v: SAVE_VERSION,
      prog: { level: 3, xp: 0, points: 0, stats: {} },
      profile: { marks: -5, glow: "ember", cosmetics: ["glow:__proto__", "glow:ember"], bounties: [{ id: "a", span: "daily", obj: { shape: "constructor" } }, { id: "b", span: "daily", goal: 2, have: 9, obj: { shape: "slay_kind", target: "toString", twist: null } }], streak: { day: "yesterday", count: 99 } },
    })!;
    expect(bad.profile.marks).toBe(0);
    expect(bad.profile.cosmetics).toEqual(["glow:ember"]);
    expect(bad.profile.glow).toBe("ember");
    expect(bad.profile.bounties).toEqual([]);
    expect(bad.profile.streak.count).toBe(0);
  });

  it("a tally starts fresh with each gate", () => {
    const w = hub();
    enterGate(w, "E");
    w.tally.kills = 5;
    enterGate(w, "E");
    expect(w.tally).toEqual(newTally());
  });
});

describe("time bounties", () => {
  it("keep whole minutes so the text and the counter agree", async () => {
    const { dailyBounties, weeklyBounties, fitOf } = await import("./bounties");
    const { newProfile } = await import("./profile");
    const pr = newProfile();
    pr.gatesCleared = 30;
    const f = fitOf(pr);
    let seen = 0;
    for (let d = 20000; d < 20400; d++) {
      for (const b of [...dailyBounties(d, f), ...weeklyBounties(d, f)]) {
        if (b.obj?.shape !== "survive") continue;
        seen++;
        expect(b.goal % 60).toBe(0);
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});
