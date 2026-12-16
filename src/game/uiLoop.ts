/**
 * Layout of the town's panels on the board (bounties, merchant, Hunter's
 * Lodge, Trophy Hall) and the town column beside them. Shared by the HUD
 * (src/render/hudLoop.ts) and the click handling, so they agree; the fit at
 * 1280 × 720 is checked in loop.test.ts.
 */
import { VIEW_W } from "./config";
import { bountyOpen, claimable, progressText } from "./bounties";
import { isTownTab, TOWN_NAMES, TOWN_TABS } from "./loop";
import { merchantStock, offerBlock, rerollTarget } from "./merchant";
import type { World } from "./state";
import type { Button, Rect } from "./ui";

/** The town column: one button per panel, right of the board's content. */
export const TOWN_SIDE = { x: VIEW_W - 216, y: 250, w: 196, h: 36, gap: 10 };
/** Where the panels' own content goes: left of the town column. */
export const TOWN_AREA = { x: 40, w: TOWN_SIDE.x - 64 };
/** Bounty rows: three dailies, then the weekly contract's three steps. */
export const BOUNTY_ROWS = { dailyTop: 262, dailyH: 62, dailyStep: 70, weekTop: 496, weekH: 56, weekStep: 62 };
/** The merchant's offers, then the re-roll token's row. */
export const MERCHANT_ROWS = { top: 262, h: 46, step: 52 };
/** The Lodge: records on the left, the hunter's things on the right, the wardrobe at the bottom right. */
export const LODGE = { left: 40, right: 560, top: 262, rowH: 28, wardrobeTop: 590, wardrobeStep: 32 };
/** The Trophy Hall: one plaque per boss kind. */
export const TROPHY_ROWS = { top: 262, h: 50, step: 56 };

/** A button at the right of a panel row. */
function rowButton(y: number, h: number): Rect {
  const w = 128;
  return { x: TOWN_AREA.x + TOWN_AREA.w - w - 12, y: y + (h - 30) / 2, w, h: 30 };
}

/** The rectangle of bounty `i` (its index in the profile's list), daily or weekly. */
export function bountyRect(w: World, i: number): Rect {
  const b = w.profile.bounties[i];
  if (b.span === "weekly") {
    const step = b.step ?? 0;
    return { x: TOWN_AREA.x, y: BOUNTY_ROWS.weekTop + step * BOUNTY_ROWS.weekStep, w: TOWN_AREA.w, h: BOUNTY_ROWS.weekH };
  }
  const n = w.profile.bounties.slice(0, i).filter((x) => x.span === "daily").length;
  return { x: TOWN_AREA.x, y: BOUNTY_ROWS.dailyTop + n * BOUNTY_ROWS.dailyStep, w: TOWN_AREA.w, h: BOUNTY_ROWS.dailyH };
}

export function offerRect(i: number): Rect {
  return { x: TOWN_AREA.x, y: MERCHANT_ROWS.top + i * MERCHANT_ROWS.step, w: TOWN_AREA.w, h: MERCHANT_ROWS.h };
}

/** The buttons the town panels add to the board: the town column (also on the Quests tab) and the current panel's own. */
export function loopButtons(w: World): Button[] {
  if (w.tab !== "quests" && !isTownTab(w.tab)) return [];
  const pr = w.profile;
  const out: Button[] = [];
  const ready = pr.bounties.filter(claimable).length;
  TOWN_TABS.forEach((tab, i) => {
    out.push({
      rect: { x: TOWN_SIDE.x, y: TOWN_SIDE.y + i * (TOWN_SIDE.h + TOWN_SIDE.gap), w: TOWN_SIDE.w, h: TOWN_SIDE.h },
      id: `town:${tab}`,
      label: tab === "bounties" && ready > 0 ? `BOUNTIES · ${ready} READY` : TOWN_NAMES[tab],
      enabled: true,
      kind: "plain",
      on: w.tab === tab,
    });
  });

  if (w.tab === "bounties") {
    pr.bounties.forEach((b, i) => {
      const r = bountyRect(w, i);
      const done = claimable(b);
      const label = b.claimed ? "CLAIMED" : done ? "CLAIM" : bountyOpen(pr, b) ? progressText(b) : "LATER";
      out.push({ rect: rowButton(r.y, r.h), id: `bounty:${i}`, label, enabled: done, kind: "plain", on: done });
    });
  } else if (w.tab === "merchant") {
    merchantStock(w.today).forEach((o, i) => {
      const r = offerRect(i);
      const block = offerBlock(w, i);
      out.push({ rect: rowButton(r.y, r.h), id: `merchant:${i}`, label: block ?? `BUY · ${o.price} M`, enabled: block === null, kind: "plain" });
    });
    const r = offerRect(merchantStock(w.today).length);
    out.push({ rect: rowButton(r.y, r.h), id: "token:use", label: pr.tokens > 0 ? "USE A TOKEN" : "NO TOKENS", enabled: pr.tokens > 0 && rerollTarget(pr) !== null, kind: "plain" });
  } else if (w.tab === "lodge") {
    (["glow", "aura", "epithet"] as const).forEach((slot, i) => {
      out.push({
        rect: { x: TOWN_AREA.x + TOWN_AREA.w - 112, y: LODGE.wardrobeTop + i * LODGE.wardrobeStep - 18, w: 100, h: 26 },
        id: `wear:${slot}`,
        label: "CHANGE",
        enabled: pr.cosmetics.some((c) => c.startsWith(`${slot}:`)),
        kind: "plain",
      });
    });
  }
  return out;
}
