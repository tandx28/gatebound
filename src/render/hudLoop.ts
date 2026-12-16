/**
 * The town's panels on the board: bounties, the wandering merchant, the
 * Hunter's Lodge and the Trophy Hall, and the Marks and streak under the town
 * column. Drawn from state only; the buttons come from uiLoop.ts and are drawn
 * by hud.ts on top of what is drawn here. Uses hud.ts's own window and text
 * helpers (passed in), so these panels match every other window.
 */
import { STREAK } from "../game/config";
import { claimable, bountyOpen, liveStreak, progressText, streakMult, weeklyClient, type Bounty } from "../game/bounties";
import { EQUIP_SLOTS, itemDef, itemName, MYTHICS, TITLES } from "../game/items";
import { isTownTab } from "../game/loop";
import { AURAS, GLOWS, merchantStock, rerollTarget, wornName, type WearSlot } from "../game/merchant";
import { lodgeRecords, trophies } from "../game/records";
import type { World } from "../game/state";
import { BOUNTY_ROWS, bountyRect, LODGE, MERCHANT_ROWS, offerRect, TOWN_AREA, TOWN_SIDE, TROPHY_ROWS } from "../game/uiLoop";

type Ctx = CanvasRenderingContext2D;

/** hud.ts's helpers, handed in so the panels look like the rest of the board. */
export interface HudKit {
  panel: (ctx: Ctx, x: number, y: number, w: number, h: number, edge?: string) => void;
  fit: (ctx: Ctx, text: string, max: number) => string;
  bar: (ctx: Ctx, x: number, y: number, w: number, h: number, frac: number, color: string) => void;
  heading: (ctx: Ctx, text: string, x: number, y: number, max?: number) => void;
}

// The board's palette (hud.ts).
const BLUE = "#3aa0ff";
const CYAN = "#5ee6ff";
const GOLD = "#ffd84a";
const GREEN = "#6dff9c";
const TEXT = "#cfe4ff";
const TEXT2 = "#9fc8ff";
const MUTED = "#7a96c4";
const DIM = "#5a6f96";
const EPIC = "#c58bff";
const MYTHIC = "#ff5a8a";
const FONT = '"SF Mono", Menlo, Consolas, monospace';

const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

/** Draw the town column's extras and the current town panel, before the board's buttons. */
export function drawLoop(ctx: Ctx, w: World, kit: HudKit): void {
  if (w.tab !== "quests" && !isTownTab(w.tab)) return;
  ctx.save();
  drawPurse(ctx, w);
  if (w.tab === "bounties") drawBounties(ctx, w, kit);
  else if (w.tab === "merchant") drawMerchant(ctx, w, kit);
  else if (w.tab === "lodge") drawLodge(ctx, w, kit);
  else if (w.tab === "trophies") drawTrophies(ctx, w, kit);
  ctx.restore();
}

/** Under the town column: Ledger Marks, the streak, tokens and sigils held. */
function drawPurse(ctx: Ctx, w: World): void {
  const pr = w.profile;
  const x = TOWN_SIDE.x;
  let y = TOWN_SIDE.y + 4 * (TOWN_SIDE.h + TOWN_SIDE.gap) + 22;
  ctx.textAlign = "left";
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText("LEDGER MARKS", x, y);
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillStyle = CYAN;
  ctx.fillText(String(pr.marks), x, y + 26);
  y += 52;
  const streak = liveStreak(pr, w.today);
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`STREAK  ${streak} / ${STREAK.cap} DAYS`, x, y);
  // Seven pips: one lit per day in a row.
  for (let i = 0; i < STREAK.cap; i++) {
    ctx.fillStyle = i < streak ? GOLD : "rgba(58,160,255,0.25)";
    ctx.fillRect(x + i * 27, y + 8, 22, 6);
  }
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = TEXT2;
  ctx.fillText(`Marks x${streakMult(Math.max(1, streak)).toFixed(1)} on claims`, x, y + 32);
  ctx.fillStyle = MUTED;
  ctx.fillText(`Tokens ${pr.tokens}   ·   Sigils ${pr.sigils}`, x, y + 50);
}

function drawBounty(ctx: Ctx, w: World, kit: HudKit, b: Bounty, i: number): void {
  const pr = w.profile;
  const r = bountyRect(w, i);
  const done = claimable(b);
  const live = bountyOpen(pr, b);
  kit.panel(ctx, r.x, r.y, r.w, r.h, done ? GOLD : BLUE);
  const room = r.w - 170;
  const x = r.x + 14;
  const weekly = b.span === "weekly";
  ctx.textAlign = "left";
  ctx.font = `${weekly ? 13 : 14}px ${FONT}`;
  ctx.fillStyle = b.claimed ? DIM : done ? GOLD : live ? TEXT : MUTED;
  const head = weekly ? `${(b.step ?? 0) + 1}.  ${b.text}` : b.text;
  ctx.fillText(kit.fit(ctx, head, room), x, r.y + (weekly ? 17 : 22));
  if (weekly && b.note) {
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = b.claimed ? DIM : TEXT2;
    // The client is named in the heading above; the row shows only what they said.
    const said = b.note.includes(": ") ? b.note.slice(b.note.indexOf(": ") + 2) : b.note;
    ctx.fillText(kit.fit(ctx, said, room), x, r.y + 31);
  }
  kit.bar(ctx, x, r.y + (weekly ? 37 : 31), room - 10, weekly ? 4 : 5, b.have / b.goal, done || b.claimed ? GREEN : weekly ? GOLD : CYAN);
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  const reward = `+${b.reward.gold} gold   ·   +${b.reward.xp} experience   ·   +${b.reward.marks} Marks`;
  const status = b.claimed ? "claimed" : live ? progressText(b) : done ? "done: claim it" : "opens when the step before is claimed";
  ctx.fillText(kit.fit(ctx, `${reward}   ·   ${status}`, room), x, r.y + (weekly ? 51 : 50));
}

function drawBounties(ctx: Ctx, w: World, kit: HudKit): void {
  const pr = w.profile;
  const right = TOWN_AREA.x + TOWN_AREA.w;
  kit.heading(ctx, "DAILY BOUNTIES   ·   new ones at midnight   ·   claim here for gold, experience and Marks", TOWN_AREA.x, BOUNTY_ROWS.dailyTop - 14, TOWN_AREA.w);
  if (pr.bounties.length === 0) {
    ctx.textAlign = "left";
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = DIM;
    ctx.fillText("The notice board is bare. Come back once the city has a calendar.", TOWN_AREA.x, BOUNTY_ROWS.dailyTop + 24);
    return;
  }
  pr.bounties.forEach((b, i) => drawBounty(ctx, w, kit, b, i));
  const client = weeklyClient(pr);
  kit.heading(ctx, `WEEKLY CONTRACT   ·   ${client || "nobody yet"}   ·   new each Monday`, TOWN_AREA.x, BOUNTY_ROWS.weekTop - 12, right - TOWN_AREA.x);
}

function drawMerchant(ctx: Ctx, w: World, kit: HudKit): void {
  const pr = w.profile;
  kit.heading(ctx, "THE WANDERING MERCHANT   ·   new stock at midnight   ·   takes only Ledger Marks", TOWN_AREA.x, MERCHANT_ROWS.top - 14, TOWN_AREA.w);
  const stock = merchantStock(w.today);
  const bought = pr.merchant.day === w.today ? pr.merchant.bought : [];
  stock.forEach((o, i) => {
    const r = offerRect(i);
    const gone = bought.includes(i) || (o.id !== "" && pr.cosmetics.includes(o.id));
    kit.panel(ctx, r.x, r.y, r.w, r.h);
    let x = r.x + 14;
    // A swatch for a colour, so it can be judged before buying.
    const tint = o.kind === "glow" ? GLOWS.find((t) => `glow:${t.id}` === o.id) : o.kind === "aura" ? AURAS.find((t) => `aura:${t.id}` === o.id) : undefined;
    if (tint) {
      ctx.fillStyle = css(tint.color);
      ctx.fillRect(x, r.y + 10, 26, 26);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.strokeRect(x + 0.5, r.y + 10.5, 25, 25);
      x += 38;
    }
    const room = r.x + r.w - 160 - x;
    ctx.textAlign = "left";
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = gone ? DIM : o.kind === "epic" ? EPIC : o.kind === "rare" ? "#5aa8ff" : TEXT;
    ctx.fillText(kit.fit(ctx, o.name, room), x, r.y + 19);
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = gone ? DIM : MUTED;
    ctx.fillText(kit.fit(ctx, o.desc, room), x, r.y + 36);
  });
  const r = offerRect(stock.length);
  kit.panel(ctx, r.x, r.y, r.w, r.h, CYAN);
  const target = rerollTarget(pr);
  ctx.textAlign = "left";
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(`Re-roll tokens held: ${pr.tokens}`, r.x + 14, r.y + 19);
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(kit.fit(ctx, target ? `Weapon in hand: ${itemName(target)}. A token rolls its perks anew.` : "The weapon in hand has no perks to re-roll.", r.w - 170), r.x + 14, r.y + 36);
}

function drawLodge(ctx: Ctx, w: World, kit: HudKit): void {
  const pr = w.profile;
  const leftW = LODGE.right - LODGE.left - 24;
  kit.heading(ctx, "PERSONAL RECORDS", LODGE.left, LODGE.top - 14, leftW);
  const rows = lodgeRecords(pr);
  kit.panel(ctx, LODGE.left, LODGE.top - 2, leftW, rows.length * LODGE.rowH + 12);
  rows.forEach(([label, value], i) => {
    const y = LODGE.top + 18 + i * LODGE.rowH;
    ctx.textAlign = "left";
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(label, LODGE.left + 14, y);
    ctx.textAlign = "right";
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = value === "—" ? DIM : TEXT;
    ctx.fillText(kit.fit(ctx, value, leftW - 230), LODGE.left + leftW - 14, y);
  });

  // The hunter: name line, title, the mythics they wear.
  const x = LODGE.right;
  const rw = TOWN_AREA.x + TOWN_AREA.w - x;
  const epithet = pr.epithet ? `, ${wornName(pr, "epithet")}` : "";
  kit.heading(ctx, "THE HUNTER", x, LODGE.top - 14, rw);
  kit.panel(ctx, x, LODGE.top - 2, rw, 270);
  ctx.textAlign = "left";
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText(kit.fit(ctx, `Rank ${pr.hunterRank} hunter${epithet}`, rw - 28), x + 14, LODGE.top + 20);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = TEXT2;
  const title = TITLES.find((t) => t.id === pr.title);
  ctx.fillText(kit.fit(ctx, `Level ${w.player.prog.level}   ·   title: ${title ? title.name : "none"}   ·   ${pr.titles.length} of ${TITLES.length} titles`, rw - 28), x + 14, LODGE.top + 40);
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`WORN MYTHICS   ·   ${pr.mythics.length} of ${MYTHICS.length} earned`, x + 14, LODGE.top + 66);
  const worn = EQUIP_SLOTS.map((s) => pr.equipped[s]).filter((o): o is string => !!o && itemDef(o)?.rarity === "mythic");
  ctx.font = `12px ${FONT}`;
  if (worn.length === 0) {
    ctx.fillStyle = DIM;
    ctx.fillText("None worn. The great masters drop them, in time.", x + 14, LODGE.top + 86);
  }
  worn.slice(0, 3).forEach((o, i) => {
    ctx.fillStyle = MYTHIC;
    ctx.fillText(kit.fit(ctx, itemName(o), rw - 28), x + 14, LODGE.top + 86 + i * 18);
  });
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText("TITLES EARNED", x + 14, LODGE.top + 158);
  ctx.font = `11px ${FONT}`;
  const names = pr.titles.map((id) => TITLES.find((t) => t.id === id)?.name ?? id);
  const lines = wrapNames(ctx, names.length ? names : ["none yet"], rw - 28);
  lines.slice(0, 5).forEach((line, i) => {
    ctx.fillStyle = names.length ? TEXT2 : DIM;
    ctx.fillText(line, x + 14, LODGE.top + 176 + i * 16);
  });

  // The wardrobe: what was bought from the merchant, and what is worn.
  kit.heading(ctx, "WARDROBE   ·   bought from the wandering merchant", x, LODGE.wardrobeTop - 40, rw);
  const slots: [WearSlot, string][] = [
    ["glow", "Weapon glow"],
    ["aura", "Aura"],
    ["epithet", "Epithet"],
  ];
  kit.panel(ctx, x, LODGE.wardrobeTop - 24, rw, slots.length * LODGE.wardrobeStep + 14);
  slots.forEach(([slot, label], i) => {
    const y = LODGE.wardrobeTop + i * LODGE.wardrobeStep;
    const tint = slot === "glow" ? GLOWS.find((t) => t.id === pr.glow) : slot === "aura" ? AURAS.find((t) => t.id === pr.aura) : undefined;
    ctx.textAlign = "left";
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(`${label}:`, x + 14, y);
    if (tint) {
      ctx.fillStyle = css(tint.color);
      ctx.fillRect(x + 130, y - 11, 14, 14);
    }
    ctx.fillStyle = pr[slot] ? TEXT : DIM;
    ctx.fillText(kit.fit(ctx, wornName(pr, slot), rw - 290), x + (tint ? 152 : 130), y);
  });
}

/** Comma-separated names broken into lines that fit. */
function wrapNames(ctx: Ctx, names: string[], max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const n of names) {
    const next = line ? `${line}, ${n}` : n;
    if (line && ctx.measureText(next).width > max) {
      lines.push(`${line},`);
      line = n;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function drawTrophies(ctx: Ctx, w: World, kit: HudKit): void {
  const list = trophies(w.profile);
  kit.heading(ctx, `TROPHY HALL   ·   one plaque for every master you have felled   ·   ${list.length} hung`, TOWN_AREA.x, TROPHY_ROWS.top - 14, TOWN_AREA.w);
  if (list.length === 0) {
    ctx.textAlign = "left";
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = DIM;
    ctx.fillText("The walls are bare. Fell a gate's master and its plaque goes up here.", TOWN_AREA.x, TROPHY_ROWS.top + 24);
    return;
  }
  list.forEach((t, i) => {
    const y = TROPHY_ROWS.top + i * TROPHY_ROWS.step;
    kit.panel(ctx, TOWN_AREA.x, y, TOWN_AREA.w, TROPHY_ROWS.h, GOLD);
    ctx.textAlign = "left";
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillStyle = EPIC;
    ctx.fillText(t.name, TOWN_AREA.x + 14, y + 20);
    ctx.textAlign = "right";
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(`felled ${t.count} time${t.count === 1 ? "" : "s"}`, TOWN_AREA.x + TOWN_AREA.w - 14, y + 20);
    ctx.textAlign = "left";
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = TEXT2;
    ctx.fillText(kit.fit(ctx, t.lore, TOWN_AREA.w - 28), TOWN_AREA.x + 14, y + 39);
  });
}
