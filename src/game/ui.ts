import { RIFT, BINDABLE, bossEchoCap, CLASS_IDS, CLASSES, CLOCK, echoCap, NGPLUS, KINDS, RANK_IDS, RUSH, RUSH_WEEK, SKILL_GROUPS, SKILL_RANK, SKILL_SLOTS, SKILLS, VIEW_H, VIEW_W, type EnemyKind, type Rank } from "./config";
import {
  ALL_RARITIES,
  BAG,
  describeBonus,
  describeItem,
  EQUIP_SLOTS,
  FLASK,
  type EquipSlot,
  itemDef,
  itemName,
  perksOf,
  POTION,
  STONE,
  SUPPLY_IDS,
  TITLES,
  ULTIMATES,
  WEAPONS,
  type PerkId,
  type Rarity,
  type SupplyId,
} from "./items";
import { CUTSCENES, seenScenes } from "./cutscenes";
import { BEAST_ORDER, BEAST_PAGE } from "./bestiary";
import { activeEchoes, boundKey, canActivate, canNewGamePlus, classOpen, fitsSlot, keyName, owns, redGateOpen, riteOpen, rushOpen, slotOpen, towerOpen, ultimateOf, wornUltimates } from "./profile";
import { MAIN } from "./quests";
import { loopButtons } from "./uiLoop";
import { flaskPrice, goldText, itemPrice, resetPrice, restockPrice, sellPrice, supplyPrice } from "./economy";
import { progressText, stepLocked } from "./bounties";
import { CHAPTERS } from "./story";
import { weekOf, weeklyRounds, weekStart } from "./rushWeek";
import { isCaller, sectionOf, SECTIONS, sectionTabs, TAB_NAMES, visibleSections, type BagKind, type BagSort, type Profile, type World } from "./state";
import { BASE_STAT, STAT_KEYS } from "./stats";
import { clock, HEAT_IDS, HEATS, heatTotal } from "./heat";
import { riftBonusOpen, riftPlan, riftUnlocked } from "./rift";
import { ENCOUNTERS } from "./encounters";

/** Layout shared by the renderer and the click handling, so they agree. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const STATUS_PANEL: Rect = { x: VIEW_W / 2 - 280, y: VIEW_H / 2 - 230, w: 560, h: 460 };

/** Vertical position of stat row `i` inside the status window. */
export function statRowY(i: number): number {
  return STATUS_PANEL.y + 190 + i * 40;
}

/** The [+] button on stat row `i`. */
export function statButton(i: number): Rect {
  return { x: STATUS_PANEL.x + 300, y: statRowY(i) - 19, w: 28, h: 26 };
}

export function pointIn(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/** Gate card `i` on the gate board: six ranks, three to a row. */
export function gateCard(i: number): Rect {
  const w = 280;
  const h = 128;
  const gap = 24;
  const x0 = VIEW_W / 2 - (w * 3 + gap * 2) / 2;
  return { x: x0 + (i % 3) * (w + gap), y: 240 + Math.floor(i / 3) * (h + 14), w, h };
}

/** The board's two navigation rows: the sections, and under them the pages of the one on show. */
export const SECTION_BAR = { y: 166, h: 28, maxW: 168, gap: 6 };
// The pages are real tabs, big enough to find at a glance (the owner missed GATES / TRIALS when
// they were small grey words); the section bar above stays the louder of the two.
export const PAGE_ROW = { y: 200, h: 26, w: 156, gap: 8 };

/** The section buttons, then the page buttons of the section on show (none when it has only one page). */
function navButtons(w: World): Button[] {
  const out: Button[] = [];
  const open = visibleSections(w);
  const here = sectionOf(w.tab);
  const sw = Math.min(SECTION_BAR.maxW, Math.floor((VIEW_W - 60 - SECTION_BAR.gap * (open.length - 1)) / open.length));
  const sx = VIEW_W / 2 - (sw * open.length + SECTION_BAR.gap * (open.length - 1)) / 2;
  open.forEach((id, i) => {
    const name = SECTIONS.find((s) => s.id === id)!.name;
    out.push({ rect: { x: sx + i * (sw + SECTION_BAR.gap), y: SECTION_BAR.y, w: sw, h: SECTION_BAR.h }, id: `section:${id}`, label: name, enabled: true, kind: "tab", on: id === here });
  });
  const pages = sectionTabs(here);
  if (pages.length < 2) return out;
  const pw = Math.min(PAGE_ROW.w, Math.floor((VIEW_W - 60 - PAGE_ROW.gap * (pages.length - 1)) / pages.length));
  const px = VIEW_W / 2 - (pw * pages.length + PAGE_ROW.gap * (pages.length - 1)) / 2;
  pages.forEach((tab, i) => {
    out.push({ rect: { x: px + i * (pw + PAGE_ROW.gap), y: PAGE_ROW.y, w: pw, h: PAGE_ROW.h }, id: `tab:${tab}`, label: TAB_NAMES[tab], enabled: true, kind: "page", on: tab === w.tab });
  });
  return out;
}

/**
 * A clickable thing on the gate board. `id` is the action it performs.
 * Rows carry the text drawn to the left of their button.
 */
export interface Button {
  rect: Rect;
  id: string;
  label: string;
  enabled: boolean;
  kind: "tab" | "page" | "card" | "row" | "plain" | "setting" | "slot";
  text?: string;
  sub?: string;
  /** A third line under `sub`, for rows that need it (classes, trials). */
  sub2?: string;
  textX?: number;
  /** Highlighted: the current tab, an active title. */
  on?: boolean;
  /** Drawn in red: a sealed gate. */
  danger?: boolean;
  /** Item rarity, which colours the row's name. */
  rarity?: Rarity;
  rank?: Rank;
  /** The owned item this row stands for, so hovering it can show it. */
  item?: string;
}

const LEFT = 150;
const RIGHT = 680;
const ROW_H = 36;
const TOP = 250;

function row(col: number, i: number, id: string, label: string, enabled: boolean, text: string, sub: string, on = false): Button {
  const x = col + 370;
  return { rect: { x, y: TOP + i * ROW_H, w: 90, h: 28 }, id, label, enabled, kind: "row", text, sub, textX: col, on };
}

/** A row for an owned item, named in its rarity colour, with its perks. */
function itemRow(col: number, i: number, id: string, owned: string, label: string, enabled: boolean): Button {
  const b = row(col, i, id, label, enabled, itemName(owned), describeItem(owned));
  b.rarity = itemDef(owned)?.rarity;
  b.item = owned;
  return b;
}

/**
 * The turning weapon preview on the shop and gear tabs: under the left
 * column, clear of every row. The 3D view draws into it; the board leaves
 * the inside clear.
 */
export const PREVIEW: Rect = { x: LEFT, y: 524, w: 460, h: 160 };
/** The part of the preview the weapon turns in; the name and make sit to its left. */
export const PREVIEW_VIEW: Rect = { x: LEFT + 190, y: 530, w: 264, h: 148 };

/**
 * The board is on screen: the select mode, no menu over it, and in the
 * plaza only while it is open. Anything drawn for the board alone (the
 * turning weapon, the item card) checks this, so nothing outlives closing it.
 */
export function boardShowing(w: World): boolean {
  return w.mode === "select" && w.menu === "none" && !w.cutscene && (!w.town || w.town.boardOpen);
}

/** The item row under the cursor, anywhere along the row and not only on its button. */
export function hoveredItem(w: World, x: number, y: number): string | null {
  if ((w.tab !== "shop" && w.tab !== "gear") || !boardShowing(w)) return null;
  for (const b of hubButtons(w)) {
    if (!b.item) continue;
    const left = b.textX ?? b.rect.x;
    if (x >= left && x <= b.rect.x + b.rect.w && y >= b.rect.y - 4 && y <= b.rect.y + b.rect.h + 4) return b.item;
  }
  return null;
}

/**
 * What the preview shows: the last row pointed at if it is a weapon or
 * carries an ultimate, else the weapon in hand.
 */
export function previewItem(w: World): string | null {
  // Only while the board is on screen (boardShowing): in the plaza that means
  // open, so the page it was left on never keeps the 3D preview over the town.
  if (!boardShowing(w) || (w.tab !== "shop" && w.tab !== "gear") || w.dialogue) return null;
  const pr = w.profile;
  // Only something still on this board: a sold or replaced item stops showing.
  const there = (o: string) => pr.inventory.includes(o) || EQUIP_SLOTS.some((s) => pr.equipped[s] === o) || (w.tab === "shop" && pr.shop.stock.includes(o));
  const def = w.hoverItem && there(w.hoverItem) ? itemDef(w.hoverItem) : undefined;
  if (w.hoverItem && (def?.weapon || def?.power)) return w.hoverItem;
  const held = pr.equipped[pr.activeWeapon === 1 ? "weapon2" : "weapon"];
  return held && itemDef(held)?.weapon ? held : null;
}

/** The weapon model the preview turns, if what it shows has one. */
export function previewWeapon(w: World): string | null {
  const owned = previewItem(w);
  return owned && itemDef(owned)?.weapon ? owned : null;
}

/** The button in the preview that takes a mythic's ultimate to the practice room. */
export const ULT_BUTTON: Rect = { x: PREVIEW.x + 12, y: PREVIEW.y + 130, w: 166, h: 24 };

/** "See ultimate", when the preview shows a mythic. */
function ultButton(w: World): Button[] {
  const owned = previewItem(w);
  const power = owned ? itemDef(owned)?.power : undefined;
  return power ? [{ rect: ULT_BUTTON, id: `ultsee:${power}`, label: "SEE ULTIMATE", enabled: true, kind: "plain" }] : [];
}

/** How many bag items the board shows at once. */
export const BAG_PAGE = 7;

const KIND_LABEL: Record<BagKind, string> = { all: "ALL KINDS", weapon: "WEAPONS", armour: "ARMOUR", accessory: "ACCESSORIES" };
const SLOT_ORDER: Record<string, number> = { weapon: 0, armour: 1, accessory: 2 };
const WEAPON_ORDER: Record<string, number> = { dagger: 0, sword: 1, spear: 2, bow: 3, staff: 4 };

/** The bag as the board shows it: filtered and sorted, each item with its true position. */
export function bagView(w: World): { owned: string; index: number }[] {
  const tier = (o: string) => ALL_RARITIES.indexOf(itemDef(o)?.rarity ?? "common");
  const list = w.profile.inventory
    .map((owned, index) => ({ owned, index }))
    .filter(({ owned }) => {
      const def = itemDef(owned);
      // The Equipment page lists only what fits the slot picked on the figure.
      if (w.tab === "gear") return !!def && fitsSlot(def.slot, w.dollSlot) && tier(owned) >= w.bagRarity;
      if (!def) return w.bagKind === "all" && w.bagRarity === 0;
      return (w.bagKind === "all" || def.slot === w.bagKind) && tier(owned) >= w.bagRarity;
    });
  const newest = (a: { index: number }, b: { index: number }) => b.index - a.index;
  const by: Record<BagSort, (a: { owned: string; index: number }, b: { owned: string; index: number }) => number> = {
    newest,
    rarity: (a, b) => tier(b.owned) - tier(a.owned) || newest(a, b),
    name: (a, b) => itemName(a.owned).localeCompare(itemName(b.owned)) || newest(a, b),
    kind: (a, b) => {
      const da = itemDef(a.owned);
      const db = itemDef(b.owned);
      const slot = (SLOT_ORDER[da?.slot ?? ""] ?? 3) - (SLOT_ORDER[db?.slot ?? ""] ?? 3);
      const weapon = (WEAPON_ORDER[da?.weapon ?? ""] ?? 0) - (WEAPON_ORDER[db?.weapon ?? ""] ?? 0);
      return slot || weapon || tier(b.owned) - tier(a.owned) || newest(a, b);
    },
  };
  return list.sort(by[w.bagSort]);
}

/** The slice of the bag on show, with each item's true position. */
export function bagPage(w: World): { items: { owned: string; index: number }[]; page: number; pages: number; shown: number } {
  const all = bagView(w);
  const pages = Math.max(1, Math.ceil(all.length / BAG_PAGE));
  const page = Math.min(w.invPage, pages - 1);
  const items = all.slice(page * BAG_PAGE, (page + 1) * BAG_PAGE);
  return { items, page, pages, shown: all.length };
}

/**
 * Rows for the bag in the right column, each with one action, and under
 * them one strip: page back, the three filter and sort switches, page on.
 */
function bagRows(w: World, verb: string, label: (owned: string) => string, enabled: (owned: string) => boolean): Button[] {
  const { items, page, pages } = bagPage(w);
  const out = items.map(({ owned, index }, i) => itemRow(RIGHT, i, `${verb}:${index}`, owned, label(owned), enabled(owned)));
  if (w.profile.inventory.length === 0) return out;
  out.push(...bagStrip(w, page, pages, true));
  return out;
}

/** Under the bag: page back, the filter and sort switches (no kind filter on the Equipment page: the slot is the filter), page on. */
function bagStrip(w: World, page: number, pages: number, kinds: boolean): Button[] {
  const out: Button[] = [];
  const y = TOP + BAG_PAGE * ROW_H + 6;
  out.push({ rect: { x: RIGHT, y, w: 44, h: 26 }, id: "page:-", label: "<", enabled: page > 0, kind: "plain" });
  const rarity = w.bagRarity === 0 ? "ANY RARITY" : `${ALL_RARITIES[w.bagRarity].toUpperCase()}+`;
  const switches: [string, string, boolean][] = [
    ...(kinds ? [["bag:kind", KIND_LABEL[w.bagKind], w.bagKind !== "all"] as [string, string, boolean]] : []),
    ["bag:rarity", rarity, w.bagRarity !== 0],
    ["bag:sort", `SORT ${w.bagSort.toUpperCase()}`, w.bagSort !== "newest"],
  ];
  const sw = kinds ? 112 : 172;
  switches.forEach(([id, text, on], i) => out.push({ rect: { x: RIGHT + 50 + i * (sw + 6), y, w: sw, h: 26 }, id, label: text, enabled: true, kind: "plain", on }));
  out.push({ rect: { x: RIGHT + 416, y, w: 44, h: 26 }, id: "page:+", label: ">", enabled: page < pages - 1, kind: "plain" });
  return out;
}

/** The Equipment page's figure: where it stands, and each slot's box round it. */
export const DOLL: Rect = { x: LEFT, y: 240, w: 460, h: 274 };
/** The figure's middle, between the two columns of slots. */
export const DOLL_FIGURE = { x: DOLL.x + DOLL.w / 2, top: DOLL.y + 30, bottom: DOLL.y + 226 };
const SLOT_BOX = { w: 150, h: 52 };
/** Each slot's box: hands on the left, body and charm on the right. */
export const DOLL_SLOTS: Record<EquipSlot, Rect> = {
  weapon: { x: DOLL.x + 12, y: DOLL.y + 44, ...SLOT_BOX },
  weapon2: { x: DOLL.x + 12, y: DOLL.y + 128, ...SLOT_BOX },
  armour: { x: DOLL.x + DOLL.w - 12 - SLOT_BOX.w, y: DOLL.y + 44, ...SLOT_BOX },
  accessory: { x: DOLL.x + DOLL.w - 12 - SLOT_BOX.w, y: DOLL.y + 128, ...SLOT_BOX },
};
/** What each slot is called on the figure. */
export const SLOT_NAMES: Record<EquipSlot, string> = { weapon: "MAIN HAND", weapon2: "OFF HAND", armour: "BODY", accessory: "CHARM" };

/** The Equipment page: a slot per box on the figure, the swap and the ultimate under it, and the bag of what fits the slot picked. */
function gearButtons(w: World): Button[] {
  const pr = w.profile;
  const out: Button[] = [];
  const hand = pr.activeWeapon === 1 ? "weapon2" : "weapon";
  EQUIP_SLOTS.forEach((slot) => {
    const owned = pr.equipped[slot];
    const def = owned ? itemDef(owned) : undefined;
    out.push({
      rect: DOLL_SLOTS[slot],
      id: `doll:${slot}`,
      label: owned ? itemName(owned) : "empty",
      text: `${SLOT_NAMES[slot]}${slot === hand && owned ? "  ·  in hand" : ""}`,
      enabled: true,
      kind: "slot",
      on: w.dollSlot === slot,
      rarity: def?.rarity,
      item: owned,
    });
  });
  // Under the figure: the swap, and which worn mythic's ultimate Y uses.
  const y = DOLL.y + DOLL.h - 40;
  const other = pr.equipped[pr.activeWeapon === 1 ? "weapon" : "weapon2"];
  out.push({ rect: { x: DOLL.x + 12, y, w: 150, h: 28 }, id: "weapon:swap", label: "SWAP HANDS", enabled: !!other, kind: "plain" });
  const ult = ultimateOf(pr);
  if (ult) {
    const worn = wornUltimates(pr);
    out.push({ rect: { x: DOLL.x + 174, y, w: DOLL.w - 186, h: 28 }, id: "ultpick:next", label: `Y  ${ULTIMATES[ult].name.toUpperCase()}${worn.length > 1 ? "  ·  CHANGE" : ""}`, enabled: worn.length > 1, kind: "plain" });
  }
  // Take off what is in the picked slot: at the heading of the bag beside it.
  const worn = pr.equipped[w.dollSlot];
  out.push({ rect: { x: RIGHT + 460 - 100, y: TOP - 30, w: 100, h: 22 }, id: `unequip:${w.dollSlot}`, label: "TAKE OFF", enabled: !!worn, kind: "plain" });
  // The bag, only what fits: wear it here, or sell it.
  const { items, page, pages } = bagPage(w);
  items.forEach(({ owned, index }, i) => {
    const b = row(RIGHT, i, `equipto:${w.dollSlot}:${index}`, "EQUIP", true, itemName(owned), describeItem(owned));
    b.rect = { x: RIGHT + 268, y: TOP + i * ROW_H, w: 90, h: 28 };
    b.rarity = itemDef(owned)?.rarity;
    b.item = owned;
    out.push(b);
    const value = sellPrice(w, owned);
    out.push({ rect: { x: RIGHT + 366, y: TOP + i * ROW_H, w: 94, h: 28 }, id: `sell:${index}`, label: value > 0 ? `SELL +${goldText(value)}` : "KEEP", enabled: value > 0, kind: "plain" });
  });
  if (bagView(w).length > 0 || w.bagRarity !== 0) out.push(...bagStrip(w, page, pages, false));
  out.push(...ultButton(w));
  return out;
}

function supplyRow(w: World, id: SupplyId, i: number): Button[] {
  const pr = w.profile;
  const have = id === "potion" ? pr.potions : id === "stone" ? pr.stones : pr.bag[id];
  const def =
    id === "potion"
      ? { name: "Health Potion", about: "restores half health   [F]", max: POTION.max, rank: undefined }
      : id === "stone"
        ? { name: "Return Stone", about: "leave a gate with your loot; not sealed ones   [T]", max: STONE.max, rank: undefined }
        : { ...BAG[id], about: `${BAG[id].about}   [${id === "mana" ? "V" : "B"}]` };
  const price = supplyPrice(w, id);
  const locked = !!def.rank && RANK_IDS.indexOf(pr.hunterRank) < RANK_IDS.indexOf(def.rank);
  const full = have >= def.max;
  const label = locked ? `RANK ${def.rank}` : full ? "FULL" : `${goldText(price)} G`;
  const buy = row(LEFT, i, `buy:${id}`, label, !locked && !full && pr.gold >= price, `${def.name}  (${have}/${def.max})`, def.about);
  const auto: Button = {
    rect: { x: LEFT + 470, y: TOP + i * ROW_H, w: 96, h: 28 },
    id: `auto:${id}`,
    label: pr.autoBuy[id] ? "AUTO ON" : "AUTO OFF",
    enabled: true,
    kind: "plain",
    on: pr.autoBuy[id],
  };
  return [buy, auto];
}

/** The Play button on the title screen. */
export function titleButton(): Rect {
  return { x: VIEW_W / 2 - 130, y: 400, w: 260, h: 52 };
}

/** Where a column of settings rows draws: the row's name at `labelX`, its controls at `ctlX`. */
export interface SettingsColumn {
  labelX: number;
  ctlX: number;
}

/** Spacing between settings rows. */
const SET_ROW = 40;

/**
 * The settings rows in two groups: sound and picture, then help and
 * access. With a second column the help group stands beside the first;
 * without one it follows under it.
 */
export function settingsButtons(w: World, labelX: number, ctlX: number, top: number, second?: SettingsColumn): Button[] {
  const s = w.settings;
  const pr = w.profile;
  const out: Button[] = [];
  const toggle = (col: SettingsColumn, y: number, id: string, text: string, on: boolean) =>
    out.push({ rect: { x: col.ctlX, y, w: 144, h: 28 }, id, label: on ? "ON" : "OFF", enabled: true, kind: "setting", text, textX: col.labelX, on });
  const first: SettingsColumn = { labelX, ctlX };
  const volumes: ["sfx" | "music", string][] = [
    ["sfx", "EFFECTS VOLUME"],
    ["music", "MUSIC VOLUME"],
  ];
  volumes.forEach(([key, name], i) => {
    const y = top + i * SET_ROW;
    const value = `${Math.round(s[key] * 100)}%`;
    out.push({ rect: { x: ctlX, y, w: 34, h: 28 }, id: `set:${key}-`, label: "-", enabled: s[key] > 0, kind: "setting", text: name, sub: value, textX: labelX });
    out.push({ rect: { x: ctlX + 110, y, w: 34, h: 28 }, id: `set:${key}+`, label: "+", enabled: s[key] < 1, kind: "plain" });
  });
  toggle(first, top + 2 * SET_ROW, "set:shake", "SCREEN SHAKE", s.shake);
  out.push({ rect: { x: ctlX, y: top + 3 * SET_ROW, w: 144, h: 28 }, id: "set:quality", label: s.quality.toUpperCase(), enabled: true, kind: "setting", text: "GRAPHICS", textX: labelX });
  toggle(first, top + 4 * SET_ROW, "set:autoq", "LOWER IF SLOW", s.autoQuality);
  out.push({ rect: { x: ctlX, y: top + 5 * SET_ROW, w: 144, h: 28 }, id: "set:keys", label: "CHANGE KEYS", enabled: true, kind: "setting", text: "CONTROLS", textX: labelX });
  // The help and access group.
  const col = second ?? first;
  const top2 = second ? top : top + 6 * SET_ROW;
  toggle(col, top2, "set:tips", "FIRST-GATE TIPS", pr.tips);
  toggle(col, top2 + SET_ROW, "set:hints", "HINTS", pr.hints);
  out.push({ rect: { x: col.ctlX, y: top2 + 2 * SET_ROW, w: 144, h: 28 }, id: "set:text", label: `${Math.round(s.textSize * 100)}%`, enabled: true, kind: "setting", text: "TEXT SIZE", textX: col.labelX });
  toggle(col, top2 + 3 * SET_ROW, "set:flash", "REDUCE FLASHING", s.reduceFlash);
  toggle(col, top2 + 4 * SET_ROW, "set:patterns", "COLOUR-SAFE MARKS", s.patterns);
  return out;
}

/** The System tab's two settings columns and the save buttons beside them. */
export const SYSTEM = { top: 268, a: { labelX: 120, ctlX: 320 }, b: { labelX: 520, ctlX: 730 }, saveX: 950 };

export const KEYS_PANEL: Rect = { x: VIEW_W / 2 - 380, y: 50, w: 760, h: 620 };

/** The controls window: every action that can be moved, in two columns. */
export function keysButtons(w: World): Button[] {
  const p = KEYS_PANEL;
  const half = Math.ceil(BINDABLE.length / 2);
  const out: Button[] = BINDABLE.map(([action, name], i) => {
    const col = i < half ? 0 : 1;
    const x = p.x + 40 + col * 360;
    const waiting = w.rebinding === action;
    return {
      rect: { x: x + 180, y: p.y + 80 + (i % half) * 42, w: 130, h: 30 },
      id: `keys:${action}`,
      label: waiting ? "PRESS A KEY" : keyName(boundKey(w, action)),
      enabled: true,
      kind: "setting",
      text: name.toUpperCase(),
      textX: x,
      on: waiting,
    };
  });
  out.push({ rect: { x: p.x + 40, y: p.y + p.h - 60, w: 220, h: 34 }, id: "keys:reset", label: "RESET TO DEFAULT", enabled: Object.keys(w.settings.keys).length > 0, kind: "plain" });
  out.push({ rect: { x: p.x + p.w - 260, y: p.y + p.h - 60, w: 220, h: 34 }, id: "keys:close", label: "DONE", enabled: true, kind: "plain" });
  return out;
}

export const PAUSE_PANEL: Rect = { x: VIEW_W / 2 - 380, y: 60, w: 760, h: 600 };

/** The pause menu's two settings columns, under its actions. */
export const PAUSE_SETTINGS = { top: 362, a: { labelX: PAUSE_PANEL.x + 40, ctlX: PAUSE_PANEL.x + 216 }, b: { labelX: PAUSE_PANEL.x + 400, ctlX: PAUSE_PANEL.x + 576 } };

/** The pause menu's actions, in the order the arrow keys step through them. */
export const PAUSE_ACTIONS = ["resume", "save", "exit"] as const;

/** Buttons of the pause menu: actions on top, settings below. */
export function pauseButtons(w: World): Button[] {
  // The training ground saves nothing: its menu resets the dummies and leaves instead.
  const labels: Record<(typeof PAUSE_ACTIONS)[number], string> = w.training
    ? { resume: "RESUME", save: "RESET DUMMIES AND METER", exit: "LEAVE TRAINING" }
    : { resume: "RESUME", save: "SAVE GAME", exit: "SAVE AND EXIT" };
  const actions: Button[] = PAUSE_ACTIONS.map((id, i) => ({
    rect: { x: VIEW_W / 2 - 150, y: 150 + i * 52, w: 300, h: 40 },
    id: `pause:${id}`,
    label: labels[id],
    enabled: true,
    kind: "plain" as const,
    // The keyboard's pick is lit like a hovered button.
    on: w.pauseFocus === i,
  }));
  const ps = PAUSE_SETTINGS;
  return [...actions, ...settingsButtons(w, ps.a.labelX, ps.a.ctlX, ps.top, ps.b)];
}

/** Section headings on the current tab, positioned to match the rows. */
export function hubHeadings(w: World): { x: number; y: number; text: string }[] {
  // Low enough to stand clear of the page tabs above, high enough to clear the rows below.
  const y = TOP - 10;
  const view = bagPage(w);
  const total = w.profile.inventory.length;
  const count = view.shown === total ? `${total} items` : `${view.shown} of ${total} items`;
  const bag = `YOUR BAG   ·   ${count}${view.pages > 1 ? `   ·   page ${view.page + 1} of ${view.pages}` : ""}`;
  if (w.tab === "shop") return [{ x: LEFT, y, text: "TODAY'S STOCK" }, { x: RIGHT, y, text: bag }];
  if (w.tab === "supplies") {
    return [
      { x: LEFT, y, text: "SUPPLIES   ·   AUTO refills that item each time you return here" },
      { x: 760, y, text: "AUTOMATION" },
    ];
  }
  if (w.tab === "echoes") {
    const level = w.player.prog.level;
    return [{ x: LEFT, y, text: `YOUR ECHOES   ·   fighting ${activeEchoes(w.profile)} of ${echoCap(level)}   ·   boss echoes at once: ${bossEchoCap(level)}` }];
  }
  if (w.tab === "story") {
    return [
      { x: STORY.chapterX, y, text: "THE STORY" },
      { x: STORY.sceneX, y, text: "SCENES   ·   replay any you have reached" },
    ];
  }
  if (w.tab === "skills") {
    const open = SKILL_SLOTS.filter((_, i) => slotOpen(w.profile, i)).length;
    return [
      { x: SLOT_X0, y, text: `SKILL SLOTS   ·   ${open} of ${SKILL_SLOTS.length} open   ·   pick a slot, then click a skill below to put it there` },
      { x: GROUP_X + SKILL_GROUPS.length * (GROUP_W + 10) + 10, y: GROUP_Y + 19, text: SKILL_GROUPS[w.skillPage]?.about.toUpperCase() ?? "" },
    ];
  }
  if (w.tab === "gear") {
    const fit = bagView(w).length;
    return [{ x: RIGHT, y, text: `${SLOT_NAMES[w.dollSlot]}   ·   ${fit === 0 ? "nothing" : fit} fit${view.pages > 1 ? `   ·   page ${view.page + 1} of ${view.pages}` : ""}` }];
  }
  if (w.tab === "hunter") {
    return [
      { x: HUNTER.classX, y, text: w.profile.classUnlocked ? "CLASS   ·   H uses its power   ·   change it here at any time" : "CLASS   ·   opens with the Rite of Echoes" },
      { x: HUNTER.titleX, y, text: `TITLES   ·   ${w.profile.titles.length} of ${TITLES.length}   ·   one in use at a time` },
    ];
  }
  if (w.tab === "trials") return [{ x: LEFT, y, text: "TRIALS   ·   ways to keep climbing once the gates are behind you" }];
  if (w.tab === "bestiary") {
    const known = BEAST_ORDER.filter((k) => (w.profile.kills[k] ?? 0) > 0).length;
    return [{ x: BEAST.x, y, text: `BESTIARY   ·   ${known} of ${BEAST_ORDER.length} kinds met   ·   lore at 10 kills; +10%, +20%, +30% damage at 50, 150, 500 (bosses: a tenth)` }];
  }
  return [];
}

/**
 * Whether a click at this point is on the board's export or import button.
 * Browsers only open a file dialog from inside the click itself, so the shell
 * asks this in its click handler instead of waiting for the next step.
 */
export function fileButtonAt(w: World, x: number, y: number): "export" | "import" | null {
  if (w.mode !== "select" || w.menu !== "none" || w.dialogue || w.cutscene || w.tab !== "system") return null;
  const hit = hubButtons(w).find((b) => b.enabled && pointIn(b.rect, x, y));
  return hit?.id === "save:export" ? "export" : hit?.id === "save:import" ? "import" : null;
}

/** Where the Story tab draws: chapters on the left, scenes on the right. */
export const STORY = { chapterX: 150, sceneX: 660, top: TOP + 10, rowH: 58, sceneRow: 34, perColumn: 9, columnW: 290 };

/** Where the struck lines are listed on the Story tab, under the scenes. */
export const LINES_AT = { x: 660, y: 590 };

/** Buttons on the Story tab: replay each scene reached, and the last choice. */
function storyButtons(w: World): Button[] {
  const pr = w.profile;
  const out: Button[] = [];
  seenScenes(pr).forEach((id, i) => {
    const col = Math.floor(i / STORY.perColumn);
    const x = STORY.sceneX + col * STORY.columnW;
    out.push({
      // Two columns end inside the board's right edge (1240), level with the other pages.
      rect: { x: x + 196, y: STORY.top + (i % STORY.perColumn) * STORY.sceneRow, w: 80, h: 26 },
      id: `scene:${id}`,
      label: "REPLAY",
      enabled: true,
      kind: "setting",
      text: CUTSCENES[id].title,
      textX: x,
    });
  });
  if (pr.nightmareUnlocked) {
    const y = STORY.top + CHAPTERS.length * STORY.rowH + 36;
    out.push({
      rect: { x: STORY.chapterX, y, w: 480, h: 36 },
      id: "nightmare",
      label: pr.nightmare ? "NIGHTMARE IS ON   ·   click to end it" : "NIGHTMARE   ·   stronger enemies, angrier bosses, double pay",
      enabled: true,
      kind: "plain",
      danger: true,
    });
  }
  if (canNewGamePlus(pr)) {
    const y = STORY.top + CHAPTERS.length * STORY.rowH + 36;
    out.push({
      rect: { x: STORY.chapterX, y, w: 480, h: 36 },
      id: "ngplus",
      label: `NEW GAME+  ${pr.cycle + 1} of ${NGPLUS.max}   ·   keep everything, face stronger gates`,
      enabled: true,
      kind: "plain",
    });
  }
  if (!pr.ending && MAIN[pr.quests.main]?.id === "m10") {
    const y = STORY.top + CHAPTERS.length * STORY.rowH + 12;
    out.push({ rect: { x: STORY.chapterX, y, w: 230, h: 40 }, id: "ending:keeper", label: "SIGN THE LEDGER", enabled: true, kind: "plain" });
    out.push({ rect: { x: STORY.chapterX + 250, y, w: 230, h: 40 }, id: "ending:unwritten", label: "BURN THE LEDGER", enabled: true, kind: "plain" });
  }
  return out;
}

/** The skills tab: slot strip on top, group pages, then the group's skills. */
const SLOT_W = 146;
const SLOT_X0 = VIEW_W / 2 - (SLOT_W * SKILL_SLOTS.length + 10 * (SKILL_SLOTS.length - 1)) / 2;
const GROUP_X = 150;
const GROUP_Y = 306;
const GROUP_W = 130;
export const SKILL_ROWS = { top: 356, rowH: 50 };

function skillButtons(w: World): Button[] {
  const pr = w.profile;
  const level = w.player.prog.level;
  const out: Button[] = [];
  // Never leave the pick on a locked slot.
  const pick = slotOpen(pr, w.slotPick) ? w.slotPick : 0;
  const pk = SKILL_SLOTS[pick].key;
  SKILL_SLOTS.forEach((slot, j) => {
    const open = slotOpen(pr, j);
    const id = pr.loadout[j];
    out.push({
      rect: { x: SLOT_X0 + j * (SLOT_W + 10), y: 248, w: SLOT_W, h: 40 },
      id: `pick:${j}`,
      label: open ? `${slot.key}  ${id ? SKILLS[id].name : "empty"}` : `${slot.key}  NG+ ${slot.cycle}`,
      enabled: open,
      kind: "plain",
      on: open && j === pick,
    });
  });
  SKILL_GROUPS.forEach((g, i) => {
    out.push({ rect: { x: GROUP_X + i * (GROUP_W + 10), y: GROUP_Y, w: GROUP_W, h: 28 }, id: `skillpage:${i}`, label: g.name, enabled: true, kind: "plain", on: w.skillPage === i });
  });
  const group = SKILL_GROUPS[w.skillPage] ?? SKILL_GROUPS[0];
  group.skills.forEach((id, i) => {
    const s = SKILLS[id];
    const open = level >= s.level;
    const rank = pr.skillRanks[id];
    const at = pr.loadout.indexOf(id);
    const label = !open ? `LEVEL ${s.level}` : at === pick ? `IN ${pk}  ·  CLEAR` : at >= 0 ? `${SKILL_SLOTS[at].key} TO ${pk}` : `SET ${pk}`;
    const echoOnly = group.name === "ECHO" && !isCaller(pr);
    out.push({
      rect: { x: 1000, y: SKILL_ROWS.top + i * SKILL_ROWS.rowH, w: 140, h: 30 },
      id: `slot:${pick}:${id}`,
      label,
      enabled: open,
      kind: "row",
      text: `${s.name}${rank > 1 ? `  ${"I".repeat(rank)}` : ""}${at >= 0 ? `   ·   on ${SKILL_SLOTS[at].key}` : ""}${echoOnly ? "   ·   Echo Caller only" : ""}`,
      sub: open ? `${s.about}   ·   ${s.mana} mana   ·   ${s.cooldown} s   ·   rank ${rank} of ${SKILL_RANK.max}` : `${s.about}   ·   unlocks at level ${s.level}`,
      textX: GROUP_X,
      on: at === pick,
    });
  });
  return out;
}

/** Where the Hunter tab draws: classes on the left, titles on the right. */
export const HUNTER = { classX: 60, classH: 66, titleX: 660, titleH: 28 };

function hunterButtons(w: World): Button[] {
  const pr = w.profile;
  const out: Button[] = [];
  CLASS_IDS.forEach((id, i) => {
    const c = CLASSES[id];
    const open = classOpen(pr, id);
    const on = pr.classUnlocked && pr.cls === id;
    out.push({
      rect: { x: HUNTER.classX + 440, y: TOP + i * HUNTER.classH, w: 110, h: 28 },
      id: `class:${id}`,
      label: on ? "IN USE" : open ? "TAKE UP" : pr.classUnlocked ? `NG+ ${c.cycle}` : "AFTER RITE",
      enabled: open && !on,
      kind: "row",
      text: `${c.name.toUpperCase()}   ·   H  ${c.power}`,
      sub: c.powerAbout,
      sub2: c.passive,
      textX: HUNTER.classX,
      on,
    });
  });
  TITLES.forEach((t, i) => {
    const have = pr.titles.includes(t.id);
    const on = pr.title === t.id;
    // One line a title: its name and what it gives once earned, how to earn it until then.
    const b = row(HUNTER.titleX, i, `title:${t.id}`, on ? "ACTIVE" : have ? "USE" : "LOCKED", have, have ? `${t.name}  ·  ${describeBonus(t.bonus)}` : `?  ${t.how}`, "", on);
    if (!have) b.rarity = undefined;
    b.rect = { x: HUNTER.titleX + 440, y: TOP + i * HUNTER.titleH, w: 90, h: 24 };
    out.push(b);
  });
  return out;
}

/** Where the bestiary draws: two columns of six kinds a page, with page buttons. */
export const BEAST = { x: 60, colW: 600, top: TOP + 6, rowH: 66 };

/** The kinds on the bestiary's current page, each with its spot. */
export function beastRows(w: World): { kind: (typeof BEAST_ORDER)[number]; x: number; y: number }[] {
  const pages = Math.ceil(BEAST_ORDER.length / BEAST_PAGE);
  const page = Math.min(w.beastPage, pages - 1);
  return BEAST_ORDER.slice(page * BEAST_PAGE, (page + 1) * BEAST_PAGE).map((kind, i) => ({
    kind,
    x: BEAST.x + Math.floor(i / (BEAST_PAGE / 2)) * BEAST.colW,
    y: BEAST.top + (i % (BEAST_PAGE / 2)) * BEAST.rowH,
  }));
}

/** The Trials tab: the tower, the time trial and the boss rush. */
export const TRIALS = { top: TOP + 6, rowH: 80 };

function trialButtons(w: World): Button[] {
  const pr = w.profile;
  const rush = pr.rushBest > 0 ? `${Math.floor(pr.rushBest / 60)}:${String(pr.rushBest % 60).padStart(2, "0")}` : "none yet";
  const rows: [string, string, boolean, string, string, string, string][] = [
    ["train:enter", "TRAINING GROUND", true, "", "Dummies that never fall: one stands, one walks, one strikes to dodge. A damage meter.", "Free cooldowns, potions put back, no death. Nothing earned, nothing lost.", "Always open"],
    ["gate:tower", "THE TOWER", towerOpen(pr), "RANK C", "Climb floor after floor until you fall or leave. Every fifth floor a master holds, and pays.", "Nothing is restocked on the way up. A Return Stone takes you out with what you found.", `Best floor ${pr.towerBest}`],
    ["gate:clock", "TIME TRIAL", towerOpen(pr), "RANK C", `The tower against a clock: ${CLOCK.start} s to start, +${CLOCK.perFloor} s a floor, +${CLOCK.perBoss} s a master's floor.`, "When the clock runs out the climb ends, and everything found is kept.", `Best floor ${pr.clockBest}   ·   floor ${CLOCK.title} earns a title`],
    riftRow(w),
    ["gate:rush", "BOSS RUSH", rushOpen(pr), "END THE STORY", `Every rank's master in turn, then two at once, then three: ${RUSH.rounds.length} rounds.`, `A breath and ${RUSH.heal * 100}% health between them. ${RUSH.gold} gold and a Rank S prize at the end.`, `Best time ${rush}`],
    weeklyRow(w),
  ];
  if (pr.marginFound) {
    rows.push(["gate:margin", "THE MARGIN", true, "", "The Redactor waits where struck lines go. The hardest fight there is.", "Stand in the circles when the page is erased; cross the line before it crosses you.", pr.titles.includes("unstruck") ? "Struck out" : "Not yet beaten"]);
  }
  // Rows close up when there are more of them, so the last still fits above the bottom.
  const rowH = Math.min(TRIALS.rowH, Math.floor((VIEW_H - 40 - TRIALS.top) / rows.length));
  return rows.map(([id, name, open, need, sub, sub2, record], i) => ({
    rect: { x: 980, y: TRIALS.top + i * rowH + 6, w: 150, h: 36 },
    id,
    label: open ? "ENTER" : need,
    enabled: open,
    kind: "row" as const,
    text: `${name}   ·   ${record}`,
    sub,
    sub2,
    textX: LEFT,
  }));
}

/** The weekly rush's row on the Trials tab: this week's masters, in order. */
function weeklyRow(w: World): [string, string, boolean, string, string, string, string] {
  const pr = w.profile;
  const week = w.today > 0 ? weekOf(w.today) : 0;
  const rounds = week > 0 ? weeklyRounds(week) : [];
  const short = (k: EnemyKind) => (k === "lumen" ? "Twins" : KINDS[k].name.replace(/^The /, "").replace(/,.*$/, ""));
  const order = rounds.length ? rounds.map((r) => r.map(short).join(" + ")).join(" · ") : "Ten masters met nowhere else, in a new order each week.";
  const mine = pr.rushWeek.week === week && pr.rushWeek.best > 0 ? `This week ${clock(pr.rushWeek.best)}` : "Not yet beaten this week";
  const marks = pr.rushWeek.week === week && pr.rushWeek.paid ? "This week's Marks are claimed." : `First clear this week: +${RUSH_WEEK.marks} Ledger Marks.`;
  return ["gate:rushweek", "WEEKLY RUSH", rushOpen(pr) && week > 0, "END THE STORY", order, `Week of ${week > 0 ? weekStart(week) : "?"}. ${RUSH_WEEK.gold} gold and a Rank S prize. ${marks}`, mine];
}

/** The Daily Rift's row on the Trials tab. */
function riftRow(w: World): [string, string, boolean, string, string, string, string] {
  const pr = w.profile;
  const plan = w.today > 0 ? riftPlan(w.today, w.player.prog.level) : null;
  const today = plan ? `Today, Rank ${plan.rank}: ${plan.heat.map((h) => HEATS[h].name).join(" + ")}, and a ${ENCOUNTERS[plan.encounter].name.toLowerCase()}.` : "A new rift opens every day.";
  const bonus = riftBonusOpen(pr, w.today) ? `First clear today: +${RIFT.marks} Ledger Marks and gold.` : "Today's bonus is claimed; times still count.";
  const best = `Best ${pr.records.rift > 0 ? clock(pr.records.rift) : "none yet"}${pr.rift.day === w.today && pr.rift.dayBest > 0 ? `   ·   today ${clock(pr.rift.dayBest)}` : ""}`;
  return ["gate:rift", "DAILY RIFT", riftUnlocked(pr) && plan !== null, `${RIFT.unlock} GATES`, today, `The same gate for every hunter today, timed. ${bonus}`, best];
}

/** The row under the gate cards: key dungeon, rite, margin, heat. */
export const GATE_ROW = { y: 540 };

/**
 * The heat picker: a window over the gate cards, opened by the HEAT button.
 * One row per modifier in two columns, then NONE and DONE.
 */
export const HEAT_PANEL: Rect = { x: 190, y: 240, w: 900, h: 360 };
export const HEAT_ROWS = { top: HEAT_PANEL.y + 62, h: 46, colW: 430, button: 96 };
export function heatButtons(w: World): Button[] {
  const p = HEAT_PANEL;
  const half = Math.ceil(HEAT_IDS.length / 2);
  const out: Button[] = HEAT_IDS.map((id, i) => {
    const col = Math.floor(i / half);
    const x = p.x + 24 + col * HEAT_ROWS.colW;
    const on = w.profile.heatPick.includes(id);
    return {
      rect: { x: x + HEAT_ROWS.colW - 40 - HEAT_ROWS.button, y: HEAT_ROWS.top + (i % half) * HEAT_ROWS.h, w: HEAT_ROWS.button, h: 28 },
      id: `heat:${id}`,
      label: on ? `ON  +${HEATS[id].heat}` : `ADD +${HEATS[id].heat}`,
      enabled: true,
      kind: "row" as const,
      text: HEATS[id].name,
      sub: HEATS[id].about,
      textX: x,
      on,
    };
  });
  const by = p.y + p.h - 46;
  out.push({ rect: { x: p.x + 24, y: by, w: 120, h: 30 }, id: "heat:clear", label: "NONE", enabled: w.profile.heatPick.length > 0, kind: "plain" });
  out.push({ rect: { x: p.x + p.w - 24 - 120, y: by, w: 120, h: 30 }, id: "heatpanel", label: "DONE", enabled: true, kind: "plain" });
  return out;
}

/** Every button on the gate board for the current tab. */
export function hubButtons(w: World): Button[] {
  const pr = w.profile;
  const out: Button[] = [];

  out.push(...navButtons(w));

  if (w.tab === "gates" && w.heatOpen) {
    out.push(...heatButtons(w));
  } else if (w.tab === "gates") {
    RANK_IDS.forEach((rank, i) => {
      out.push({ rect: gateCard(i), id: `gate:${rank}`, label: rank, enabled: true, kind: "card", rank });
    });
    // Under the cards, one row: the key dungeon, the rite or the margin when they are open, and the heat button.
    const row: [string, string, boolean, boolean?][] = [["gate:key", `KEY DUNGEON  ·  ${pr.keys} KEY${pr.keys === 1 ? "" : "S"}`, pr.keys > 0]];
    if (riteOpen(pr)) row.push(["gate:rite", "RITE OF ECHOES", true, true]);
    if (pr.marginFound) row.push(["gate:margin", "THE MARGIN", true]);
    const heat = heatTotal(pr.heatPick);
    row.push(["heatpanel", heat > 0 ? `HEAT ${heat}` : "HEAT 0", true, heat > 0]);
    const bw = 200;
    const gap = 12;
    const x0 = VIEW_W / 2 - (bw * row.length + gap * (row.length - 1)) / 2;
    row.forEach(([id, label, enabled, on], i) => out.push({ rect: { x: x0 + i * (bw + gap), y: GATE_ROW.y, w: bw, h: 34 }, id, label, enabled, kind: "plain", on }));
    if (redGateOpen(w)) {
      out.push({
        rect: { x: VIEW_W / 2 - 310, y: GATE_ROW.y + 46, w: 620, h: 34 },
        id: "gate:sealed",
        label: `SEALED GATE  ·  RANK ${pr.redGate.rank}  ·  no way out, double reward  ·  today only`,
        enabled: true,
        kind: "plain",
        danger: true,
      });
    }
  } else if (w.tab === "shop") {
    pr.shop.stock.forEach((owned, i) => {
      const def = itemDef(owned)!;
      const have = owns(pr, def.id);
      const price = itemPrice(w, owned);
      out.push(itemRow(LEFT, i, `buy:${i}`, owned, have ? "OWNED" : `${goldText(price)} G`, !have && pr.gold >= price));
    });
    // The first reset each day is free; after that each costs more, up to a daily limit.
    const reset = restockPrice(w);
    out.push({
      rect: { x: LEFT, y: TOP + pr.shop.stock.length * ROW_H + 8, w: 460, h: 32 },
      id: "shop:reroll",
      label: reset === null ? "NO MORE RESETS TODAY  ·  new stock tomorrow" : reset === 0 ? "RESET STOCK  ·  free, once a day" : `RESET STOCK AGAIN  ·  ${goldText(reset)} G`,
      enabled: reset !== null && pr.gold >= reset,
      kind: "plain",
    });
    out.push(...bagRows(w, "sell", (o) => (sellPrice(w, o) > 0 ? `+${goldText(sellPrice(w, o))} G` : "KEEP"), (o) => sellPrice(w, o) > 0));
    out.push(...ultButton(w));
  } else if (w.tab === "supplies") {
    SUPPLY_IDS.forEach((id, i) => out.push(...supplyRow(w, id, i)));
    const n = SUPPLY_IDS.length;
    const cost = flaskPrice(w) ?? 0;
    const maxed = pr.flask.size >= FLASK.max;
    out.push(
      row(LEFT, n, "flask:upgrade", maxed ? "MAX" : `${goldText(cost)} G`, !maxed && pr.gold >= cost, `Flask  (${pr.flask.charges}/${pr.flask.size} sips)`, `a sip restores ${FLASK.heal * 100}% health; refills free here   [B]`),
    );
    const spent = STAT_KEYS.reduce((sum, k) => sum + w.player.prog.stats[k] - BASE_STAT, 0);
    out.push(
      row(LEFT, n + 1, "buy:reset", spent > 0 ? `${goldText(resetPrice(w))} G` : "NO NEED", spent > 0 && pr.gold >= resetPrice(w), "Blank Page", "refunds every spent stat point"),
    );
    // Right column: how auto-buy and auto-drink behave.
    const ax = 760;
    const cx = 1010;
    out.push({ rect: { x: cx, y: TOP, w: 34, h: 28 }, id: "floor:-", label: "-", enabled: pr.goldFloor > 0, kind: "setting", text: "KEEP AT LEAST (gold)", sub: goldText(pr.goldFloor), textX: ax });
    out.push({ rect: { x: cx + 110, y: TOP, w: 34, h: 28 }, id: "floor:+", label: "+", enabled: true, kind: "plain" });
    out.push({ rect: { x: cx, y: TOP + 44, w: 144, h: 28 }, id: "drink:toggle", label: pr.autoDrink.on ? "ON" : "OFF", enabled: true, kind: "setting", text: "AUTO-DRINK POTION", textX: ax, on: pr.autoDrink.on });
    out.push({ rect: { x: cx, y: TOP + 88, w: 34, h: 28 }, id: "drink:-", label: "-", enabled: pr.autoDrink.at > 0.1, kind: "setting", text: "WHEN HEALTH BELOW", sub: `${Math.round(pr.autoDrink.at * 100)}%`, textX: ax });
    out.push({ rect: { x: cx + 110, y: TOP + 88, w: 34, h: 28 }, id: "drink:+", label: "+", enabled: pr.autoDrink.at < 0.6, kind: "plain" });
  } else if (w.tab === "gear") {
    out.push(...gearButtons(w));
  } else if (w.tab === "skills") {
    out.push(...skillButtons(w));
  } else if (w.tab === "hunter") {
    out.push(...hunterButtons(w));
  } else if (w.tab === "trials") {
    out.push(...trialButtons(w));
  } else if (w.tab === "bestiary") {
    const pages = Math.ceil(BEAST_ORDER.length / BEAST_PAGE);
    out.push({ rect: { x: BEAST.x, y: BEAST.top + 6 * BEAST.rowH + 4, w: 110, h: 28 }, id: "beast:-", label: "< PREV", enabled: w.beastPage > 0, kind: "plain" });
    out.push({ rect: { x: VIEW_W - BEAST.x - 110, y: BEAST.top + 6 * BEAST.rowH + 4, w: 110, h: 28 }, id: "beast:+", label: "NEXT >", enabled: w.beastPage < pages - 1, kind: "plain" });
  } else if (w.tab === "echoes") {
    // Two columns of ten.
    pr.echoes.forEach((e, i) => {
      const boss = KINDS[e.kind].boss;
      const col = i < 10 ? 60 : 660;
      const r = i % 10;
      const b = row(col, r, `echo:toggle:${i}`, e.active ? "FIGHTING" : "RESERVE", e.active || canActivate(w, e.kind), `${KINDS[e.kind].name} echo`, `Rank ${e.rank}${boss ? "  ·  boss" : ""}`, e.active);
      b.rect = { x: col + 330, y: TOP + r * ROW_H, w: 90, h: 28 };
      if (boss) b.rarity = "epic";
      out.push(b);
      out.push({ rect: { x: col + 430, y: TOP + r * ROW_H, w: 90, h: 28 }, id: `echo:release:${i}`, label: w.releaseAsk === i ? "SURE?" : "RELEASE", enabled: true, kind: "plain" });
    });
  } else if (w.tab === "story") {
    out.push(...storyButtons(w));
  } else if (w.tab === "system") {
    const labels: [string, string][] = [
      ["export", "EXPORT SAVE"],
      ["import", "IMPORT SAVE"],
      ["reset", "RESET PROGRESS"],
    ];
    labels.push(["exit", "EXIT TO TITLE"]);
    labels.forEach(([id, label], i) => {
      out.push({ rect: { x: SYSTEM.saveX, y: 262 + i * 54, w: 260, h: 40 }, id: `save:${id}`, label, enabled: true, kind: "plain" });
    });
    out.push(...settingsButtons(w, SYSTEM.a.labelX, SYSTEM.a.ctlX, SYSTEM.top, SYSTEM.b));
  }
  // The town's panels and the column that reaches them (uiLoop.ts).
  out.push(...loopButtons(w));
  return out;
}

/** One line of an item's card: a number, and how it differs from what is worn. */
export interface CompareRow {
  label: string;
  /** The hovered item's value, as shown. */
  value: string;
  /** Change against the worn item, as shown ("+3", "-0.10 s"); empty when there is none. */
  delta: string;
  /** Whether the change helps: true green, false red, null no change. */
  better: boolean | null;
}

/** What the item card shows: its numbers against the worn item of the same slot, and the perks gained and lost. */
export interface Comparison {
  /** The worn item it is measured against; null when the slot is empty or it is the worn item itself. */
  worn: string | null;
  /** The hovered item is the one worn. */
  isWorn: boolean;
  rows: CompareRow[];
  gained: PerkId[];
  lost: PerkId[];
  kept: PerkId[];
}

/** The worn item an owned item would stand in for: the weapon in hand for a weapon, else the slot's. */
export function wornFor(pr: Profile, owned: string): string | null {
  const def = itemDef(owned);
  if (!def) return null;
  if (def.slot !== "weapon") return pr.equipped[def.slot] ?? null;
  const hand = pr.equipped[pr.activeWeapon === 1 ? "weapon2" : "weapon"];
  return hand ?? pr.equipped[pr.activeWeapon === 1 ? "weapon" : "weapon2"] ?? null;
}

/** An item's numbers beside the worn one's (or the one in `against`): damage, speed, crit, health and the rest, and its perks. */
export function compareItem(pr: Profile, owned: string, against?: EquipSlot): Comparison | null {
  const def = itemDef(owned);
  if (!def) return null;
  const isWorn = EQUIP_SLOTS.some((s) => pr.equipped[s] === owned);
  // `against`: the slot picked on the Equipment page's figure, which is where it would go.
  const wornItem = isWorn ? null : against && fitsSlot(def.slot, against) ? (pr.equipped[against] ?? null) : wornFor(pr, owned);
  const other = wornItem ? itemDef(wornItem) : undefined;
  const a = def.bonus;
  const b = other?.bonus ?? {};
  const rows: CompareRow[] = [];
  /** `lower` marks numbers where less is better (time between swings). */
  const add = (label: string, mine: number, theirs: number, show: (n: number) => string, lower = false) => {
    if (mine === 0 && theirs === 0) return;
    const d = mine - theirs;
    const same = Math.abs(d) < 1e-9 || !wornItem;
    rows.push({ label, value: show(mine), delta: same ? "" : `${d > 0 ? "+" : "-"}${show(Math.abs(d))}`, better: same ? null : lower ? d < 0 : d > 0 });
  };
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  if (def.weapon) {
    const wa = WEAPONS[def.weapon];
    const wb = other?.weapon ? WEAPONS[other.weapon] : undefined;
    add("Hit", wa.damage, wb?.damage ?? wa.damage, (n) => `x${n.toFixed(1)}`);
    add("Swing", wa.cooldown, wb?.cooldown ?? wa.cooldown, (n) => `${n.toFixed(2)} s`, true);
    add("Reach", wa.range, wb?.range ?? wa.range, (n) => String(Math.round(n)));
  }
  add("Damage", a.damage ?? 0, b.damage ?? 0, (n) => String(n));
  add("Damage %", a.damagePct ?? 0, b.damagePct ?? 0, pct);
  add("Crit", (a.crit ?? 0) + (def.weapon ? WEAPONS[def.weapon].crit : 0), (b.crit ?? 0) + (other?.weapon ? WEAPONS[other.weapon].crit : 0), pct);
  add("Speed", a.speedPct ?? 0, b.speedPct ?? 0, pct);
  add("Health", a.hp ?? 0, b.hp ?? 0, (n) => String(n));
  add("Mana", a.mana ?? 0, b.mana ?? 0, (n) => String(n));
  const mine = perksOf(owned);
  const theirs = wornItem ? perksOf(wornItem) : [];
  return {
    worn: wornItem,
    isWorn,
    rows,
    gained: mine.filter((p) => !theirs.includes(p)),
    lost: theirs.filter((p) => !mine.includes(p)),
    kept: mine.filter((p) => theirs.includes(p)),
  };
}

/** One line of the quest tracker: what to do and how far along it is. */
export interface TrackerEntry {
  /** "main" for the story's next step, "bounty" for a daily or weekly bounty. */
  kind: "main" | "bounty";
  /** Small heading over the line: "MAIN QUEST", "DAILY BOUNTY", "WEEKLY CONTRACT". */
  head: string;
  text: string;
  have: number;
  goal: number;
  /** The counter as shown: "12 / 30", or "1:20 / 5:00" for time. */
  count: string;
}

/** The tracker shows the main quest's next step and at most this many bounties. */
export const TRACKER_BOUNTIES = 2;

/** The tracker's lines: the main quest's step, then the first unclaimed bounties, unfinished before finished. */
export function trackerEntries(pr: Profile): TrackerEntry[] {
  const out: TrackerEntry[] = [];
  const q = pr.quests;
  const main = MAIN[q.main];
  if (main) out.push({ kind: "main", head: `MAIN QUEST  ${q.main + 1} / ${MAIN.length}`, text: main.title, have: Math.min(main.goal, q.progress[main.id] ?? 0), goal: main.goal, count: `${Math.min(main.goal, q.progress[main.id] ?? 0)} / ${main.goal}` });
  // A weekly step waiting on the one before it is not yet something to work on.
  const open = pr.bounties.filter((b) => !b.claimed && !stepLocked(pr, b));
  // Unfinished first: those are what the hunter is working on; a finished one still shows, to be claimed.
  const order = [...open.filter((b) => b.have < b.goal), ...open.filter((b) => b.have >= b.goal)];
  for (const b of order.slice(0, TRACKER_BOUNTIES)) {
    out.push({ kind: "bounty", head: b.span === "weekly" ? "WEEKLY CONTRACT" : "DAILY BOUNTY", text: b.text, have: Math.min(b.have, b.goal), goal: Math.max(1, b.goal), count: progressText({ ...b, have: Math.min(b.have, b.goal) }) });
  }
  return out;
}
