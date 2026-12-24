import { numbers } from "./feel";
import {
  BREAK,
  CLASSES,
  CLOCK,
  dailyGoals,
  NGPLUS,
  ECHO,
  KINDS,
  BINDABLE,
  ORDER_TEXT,
  PENALTY,
  PLAYER,
  RANKS,
  PHASES,
  RITE,
  ULT,
  SKILL_SLOTS,
  STATUS,
  SKILLS,
  VIEW_H,
  TRAIN,
  VIEW_W,
} from "../game/config";
import type { Rank } from "../game/config";
import { isCaller, type Enemy, type GateKind, type World } from "../game/state";
import { isWeekly } from "../game/weekly";
import { STAGES } from "../game/bosses";
import { barName, masterGroups, masterName, masterShort } from "../game/rushWeek";
import { LEAVABLE, NOTICES_SHOWN } from "../game/world";
import { FURY, itemDef, itemName, MYTHICS, PERKS, POTION, POWERS, STONE, TITLES, ULTIMATES, WEAPONS, type Rarity } from "../game/items";
import { glyph, promptKey } from "../game/pad";
import { drawPadFocus, drawPadLayout, padSays } from "./hudPad";
import { BELT, beltCount, slotOpen, STING, STRUCK_LINES, tutorialTip, ultimateOf } from "../game/profile";
import { huntBonus, huntTier, LORE, tierKills } from "../game/bestiary";
import { drawLoop } from "./hudLoop";
import { CUT, CUTSCENES, SKIP_HOLD } from "../game/cutscenes";
import { activeQuests, MAIN, questProgress } from "../game/quests";
import { CHAPTERS } from "../game/story";
import { STAT_KEYS, STAT_NAMES, xpToNext, type StatKey } from "../game/stats";
import { drawDarkness, drawGateTip, drawGateNames, drawGateVariety, drawHeatPanel, heatLine } from "./hudHeat";
import {
  bagPage,
  bagView,
  boardShowing,
  DOLL,
  DOLL_FIGURE,
  DOLL_SLOTS,
  SLOT_NAMES,
  hubButtons,
  hubHeadings,
  BEAST,
  beastRows,
  compareItem,
  hoveredItem,
  LINES_AT,
  HUNTER,
  KEYS_PANEL,
  keysButtons,
  PREVIEW,
  PREVIEW_VIEW,
  previewItem,
  PAUSE_PANEL,
  PAUSE_SETTINGS,
  pauseButtons,
  pointIn,
  STATUS_PANEL,
  statButton,
  statRowY,
  STORY,
  SYSTEM,
  titleButton,
  trackerEntries,
  type Button,
} from "../game/ui";
import { version } from "../../package.json";
import { drawTownHud } from "./hudTown";
import { captionAt, commas, DEMOS, meterDps } from "../game/training";
import { HINT_TIME } from "../game/hints";

/** 2D overlay drawn on top of the 3D view: bars, labels, windows. */

export const BLUE = "#3aa0ff";
export const CYAN = "#5ee6ff";
export const GOLD = "#ffd84a";
/** Sealed gates, and nothing else. */
const RED = "#ff3355";
export const FONT = '"SF Mono", Menlo, Consolas, monospace';
const RANK_CSS: Record<Rank, string> = { E: "#3aa0ff", D: "#35e0a0", C: "#b070ff", B: "#ff9a3c", A: "#ff4f6a", S: "#ffe9a0" };
const RANK_KEY: Record<Rank, number> = { E: 1, D: 2, C: 3, B: 4, A: 5, S: 6 };
/** The game's name as it is shown on the title screen and the board. */
const GAME_NAME = "UNTITLED LEVELLING GAME";

const RARITY_CSS: Record<Rarity, string> = {
  common: "#cfd8e6",
  uncommon: "#6dff9c",
  rare: "#5aa8ff",
  epic: "#c58bff",
  legendary: "#ffb347",
  mythic: "#ff5a8a",
};

export type Ctx = CanvasRenderingContext2D;
/** Sim position and height to view coordinates. */
export type Project = (x: number, y: number, height?: number) => { x: number; y: number };

/** Text colours, brightest first. DIM is still readable on the panels (about 3.5:1). */
export const TEXT = "#cfe4ff";
export const TEXT2 = "#9fc8ff";
export const MUTED = "#7a96c4";
export const DIM = "#5a6f96";
/** Spacing scale: every padding and gap on the overlay is one of these. */
export const PAD = 12;

/** Cursor position in view coordinates, for hover states. */
const mouse = { x: 0, y: 0 };

/**
 * The player's text size (System tab), applied to reading text: notices,
 * hints, dialogue, cutscene lines, tooltips, the item card and the tracker.
 * Board rows keep their size: their layout is fixed to fit 1280 × 720.
 */
let textScale = 1;
/** A reading font size scaled to the player's choice. */
export const px = (n: number): number => Math.round(n * textScale);
/** Fewer flashes and pulses: the player asked for a calmer screen. */
let calm = false;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * A System window: a dark gradient body, a thin edge, a lit top line and
 * bracket corners. Every panel on the overlay uses it, so they read as one set.
 */
export function panel(ctx: Ctx, x: number, y: number, w: number, h: number, edge = BLUE): void {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, "rgba(14,26,52,0.9)");
  g.addColorStop(1, "rgba(5,10,22,0.9)");
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  const a = ctx.globalAlpha;
  ctx.globalAlpha = a * 0.55;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.globalAlpha = a;
  // A faint lit line just inside the top edge, as on a bevelled plate.
  ctx.fillStyle = "rgba(160,210,255,0.08)";
  ctx.fillRect(x + 1, y + 1, w - 2, 1);
  // The corners are a quiet accent, not a light: drawn at a little over half strength.
  ctx.globalAlpha = a * 0.6;
  corners(ctx, x, y, w, h, edge === BLUE ? CYAN : edge);
  ctx.globalAlpha = a;
}

/** Bracket corners: short bright strokes at each corner of a box. */
export function corners(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  const k = Math.min(10, w / 4, h / 4);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ]) {
    ctx.moveTo(cx + dx * k, cy + dy);
    ctx.lineTo(cx + dx, cy + dy);
    ctx.lineTo(cx + dx, cy + dy * k);
  }
  ctx.stroke();
}

/** A gauge: a recessed track, the fill with a sheen on its top half. */
export function bar(ctx: Ctx, x: number, y: number, w: number, h: number, frac: number, color: string): void {
  ctx.fillStyle = "#0c1428";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  const fw = w * clamp01(frac);
  ctx.fillRect(x, y, fw, h);
  if (h >= 4 && fw > 0) {
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(x, y, fw, Math.ceil(h / 2.5));
  }
  ctx.strokeStyle = "rgba(58,160,255,0.28)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
}

/** Cut `text` to `max` pixels in the current font, ending in an ellipsis when it was cut. */
export function fit(ctx: Ctx, text: string, max: number): string {
  if (max <= 0) return "";
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

/** A keycap: the key's name in a small box. Returns its width so text can follow it. */
export function keycap(ctx: Ctx, key: string, x: number, baseline: number, color = TEXT2): number {
  ctx.save();
  ctx.font = `bold 10px ${FONT}`;
  ctx.textAlign = "left";
  const w = Math.max(16, ctx.measureText(key).width + 8);
  ctx.fillStyle = "rgba(4,8,18,0.85)";
  ctx.fillRect(x, baseline - 11, w, 15);
  ctx.strokeStyle = color;
  ctx.globalAlpha *= 0.6;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, baseline - 10.5, w - 1, 14);
  ctx.restore();
  ctx.save();
  ctx.font = `bold 10px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillStyle = color;
  ctx.fillText(key, x + (w - ctx.measureText(key).width) / 2, baseline);
  ctx.restore();
  return w;
}

/** A keycap and a label after it, on one baseline; right-aligned when `right` is set. */
export function keyed(ctx: Ctx, key: string, label: string, x: number, baseline: number, color: string, right = false): void {
  ctx.font = `bold 12px ${FONT}`;
  ctx.save();
  ctx.font = `bold 10px ${FONT}`;
  const kw = Math.max(16, ctx.measureText(key).width + 8);
  ctx.restore();
  const lw = ctx.measureText(label).width;
  const x0 = right ? x - kw - 6 - lw : x;
  keycap(ctx, key, x0, baseline, color);
  ctx.textAlign = "left";
  ctx.fillStyle = color;
  ctx.fillText(label, x0 + kw + 6, baseline);
}

/**
 * What the gauges showed last frame, so they ease toward the state instead of
 * jumping, and a hit leaves a pale chip that drains after it. Drawing only:
 * nothing here feeds back into the game.
 */
const shown = {
  world: null as World | null,
  at: 0,
  hp: 1,
  hpLag: 1,
  mana: 1,
  xp: 0,
  level: 0,
  flash: 0,
  bossHp: 1,
  bossLag: 1,
  boss: null as object | null,
  /** Which side of the door the hunter is on (town, gate, title), and the black that fades out after crossing. */
  side: "" as string,
  fade: 0,
};

/** Seconds the screen takes to come up out of black after crossing between town and gate. */
const FADE_TIME = 0.5;

/** Town and board are one side, a gate and its end screen the other, the title a third. */
function sideOf(w: World): string {
  if (w.mode === "gate" || w.mode === "cleared" || w.mode === "dead") return "gate";
  return w.mode === "title" ? "title" : "town";
}

/** Move `from` toward `to` at a rate that does not depend on the frame rate. */
const ease = (from: number, to: number, dt: number, rate: number) => from + (to - from) * (1 - Math.exp(-dt * rate));

function updateShown(w: World): void {
  const now = performance.now();
  const p = w.player;
  const hp = clamp01(p.hp / p.d.maxHp);
  const mana = clamp01(p.mana / p.d.maxMana);
  const need = xpToNext(p.prog.level);
  const xp = need === Infinity ? 1 : clamp01(p.prog.xp / need);
  if (shown.world !== w) {
    Object.assign(shown, { world: w, hp, hpLag: hp, mana, xp, level: p.prog.level, flash: 0, side: sideOf(w), fade: 0 });
    shown.at = now;
  }
  const dt = Math.min(0.1, (now - shown.at) / 1000);
  shown.at = now;
  // Crossing between town and gate starts from black and fades up.
  const side = sideOf(w);
  if (side !== shown.side) {
    shown.side = side;
    shown.fade = 1;
  }
  shown.fade = Math.max(0, shown.fade - dt / FADE_TIME);
  if (hp < shown.hp - 0.001) shown.flash = 1;
  shown.flash = Math.max(0, shown.flash - dt * 2.5);
  shown.hp = ease(shown.hp, hp, dt, 18);
  // The chip waits a moment, then drains; a heal moves it up at once.
  shown.hpLag = hp > shown.hpLag ? hp : shown.flash > 0.4 ? shown.hpLag : ease(shown.hpLag, hp, dt, 4);
  shown.mana = ease(shown.mana, mana, dt, 14);
  // A new level starts the bar from empty instead of sweeping it backwards.
  if (p.prog.level !== shown.level) {
    shown.level = p.prog.level;
    shown.xp = 0;
  }
  shown.xp = ease(shown.xp, xp, dt, 8);
  const boss = w.enemies.find((e) => e.boss);
  if (boss) {
    const f = clamp01(boss.hp / boss.maxHp);
    if (shown.boss !== boss) Object.assign(shown, { boss, bossHp: f, bossLag: f });
    shown.bossHp = ease(shown.bossHp, f, dt, 16);
    shown.bossLag = f > shown.bossLag ? f : ease(shown.bossLag, f, dt, 2.5);
  } else shown.boss = null;
}

function drawWorldLabels(ctx: Ctx, w: World, project: Project): void {
  for (const e of w.enemies) {
    if (e.boss || e.hp >= e.maxHp) continue;
    const s = project(e.x, e.y, e.radius * 2 + 26);
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(s.x - 17, s.y - 3, 34, 5);
    ctx.fillStyle = "#ff5a60";
    ctx.fillRect(s.x - 16, s.y - 2, 32 * (e.hp / e.maxHp), 3);
  }
  // Remnants: a prompt to bind, with the time and tries left.
  ctx.textAlign = "center";
  for (const r of w.remnants) {
    const s = project(r.x, r.y, 40);
    const near = Math.hypot(r.x - w.player.x, r.y - w.player.y) <= ECHO.bindRange;
    ctx.globalAlpha = Math.min(1, r.life);
    ctx.font = `bold ${near ? 14 : 11}px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(4,6,11,0.8)";
    const label = near ? `[G] BIND${r.tries > 1 ? `  (${r.tries} tries)` : ""}` : "remnant";
    ctx.strokeText(label, s.x, s.y);
    ctx.fillStyle = near ? "#d8ccff" : "#8a6cff";
    ctx.fillText(label, s.x, s.y);
  }
  ctx.globalAlpha = 1;

  // Damage, heal and word numbers: they pop, arc and merge (feel.ts).
  numbers.draw(ctx, project, FONT);
}

function drawVitals(ctx: Ctx, w: World): void {
  const p = w.player;
  const need = xpToNext(p.prog.level);
  const x = 20;
  const y = 20;
  panel(ctx, x, y, 280, 112);
  // A hit flashes the window's edge red for a moment (not on a calm screen).
  if (shown.flash > 0 && !calm) {
    ctx.strokeStyle = `rgba(255,70,90,${shown.flash * 0.9})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, 278, 110);
  }
  const lx = x + 14;
  const bx = x + 46;
  const bw = 220;
  ctx.textAlign = "left";
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(`LV ${p.prog.level}`, lx, y + 21);
  if (p.prog.points > 0) {
    // Pulse so unspent points are hard to miss.
    const k = 0.6 + 0.4 * Math.sin(performance.now() / 180);
    keyed(ctx, promptKey(w, "KeyC"), `${p.prog.points} POINT${p.prog.points > 1 ? "S" : ""}`, x + 266, y + 21, `rgba(255,216,74,${k})`, true);
  }
  const label = (text: string, baseline: number) => {
    ctx.textAlign = "left";
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(text, lx, baseline);
  };
  const value = (text: string, baseline: number) => {
    ctx.textAlign = "right";
    ctx.font = `bold 10px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(4,6,11,0.85)";
    ctx.strokeText(text, bx + bw - 4, baseline);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, bx + bw - 4, baseline);
  };

  // Health: the pale chip is what the last hit took, draining after it.
  const low = p.hp / p.d.maxHp <= 0.34;
  label("HP", y + 42);
  bar(ctx, bx, y + 32, bw, 13, shown.hpLag, "rgba(255,220,220,0.55)");
  ctx.fillStyle = low ? "#ff2030" : "#ff5a60";
  ctx.fillRect(bx, y + 32, bw * shown.hp, 13);
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(bx, y + 32, bw * shown.hp, 5);
  if (shown.flash > 0 && !calm) {
    ctx.fillStyle = `rgba(255,255,255,${shown.flash * 0.35})`;
    ctx.fillRect(bx, y + 32, bw, 13);
  }
  value(`${low ? "LOW  " : ""}${p.hp} / ${p.d.maxHp}`, y + 42);

  label("MP", y + 60);
  bar(ctx, bx, y + 51, bw, 11, shown.mana, "#4f7bff");
  value(`${Math.floor(p.mana)} / ${p.d.maxMana}`, y + 60);

  const dashReady = p.dashCd <= 0;
  label("DASH", y + 74);
  bar(ctx, bx, y + 69, bw, 4, 1 - p.dashCd / PLAYER.dashCooldown, dashReady ? CYAN : "#2f6f8f");

  label("EXP", y + 86);
  bar(ctx, bx, y + 81, bw, 4, shown.xp, GOLD);
  ctx.textAlign = "left";
  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(need === Infinity ? "MAX LEVEL" : `${p.prog.xp.toLocaleString("en-US")} / ${need.toLocaleString("en-US")} to level ${p.prog.level + 1}`, bx, y + 102);
}

/** Ailments on the player, as small labelled chips by the health panel. */
function drawAilments(ctx: Ctx, w: World): void {
  const a = w.player.ail;
  const chips: [string, string][] = [];
  if (a.poison > 0) chips.push([`POISON x${a.poison}`, "#8fe04a"]);
  if (a.burnT > 0) chips.push(["BURN", "#ff8a3c"]);
  if (a.slowT > 0) chips.push([`SLOW -${Math.round((1 - STATUS.slow.speed) * 100)}%`, "#40e0ff"]);
  if (w.turnedT > 0) chips.push(["ECHOES TURNED", "#ff5a60"]);
  if (a.immune > 0) chips.push([`WARDED ${Math.ceil(a.immune)}s`, "#c8e060"]);
  if (w.player.furyT > 0) chips.push([`FURY +${Math.round((FURY.damage - 1) * 100)}%  ${Math.ceil(w.player.furyT)}s`, "#ff8a3c"]);
  if (w.wardReady) chips.push(["MANTLE READY", GOLD]);
  // Under the purse, clear of the boss bar.
  let x = 20;
  ctx.textAlign = "left";
  ctx.font = `bold 11px ${FONT}`;
  for (const [label, color] of chips) {
    const cw = ctx.measureText(label).width + 16;
    panel(ctx, x, 234, cw, 22, color);
    ctx.fillStyle = color;
    ctx.fillText(label, x + 8, 249);
    x += cw + 8;
  }
}

/** One square of the skill bar, as the bar needs it drawn. */
interface Slot {
  key: string;
  name: string;
  /** Edge and key colour when ready. */
  accent: string;
  /** Fraction of the cooldown still to run, 0 when ready. */
  cd: number;
  /** Seconds left, shown while cooling. */
  left: number;
  state: "ready" | "lit" | "poor" | "locked" | "empty";
  /** Top-right corner: skill rank, or the level it opens at. */
  corner?: string;
  /** Pulse the edge: an ultimate that is charged. */
  pulse?: boolean;
}

const SLOT = 60;
const SLOT_GAP = 10;

function drawSlot(ctx: Ctx, x: number, y: number, s: Slot): void {
  const off = s.state === "locked" || s.state === "empty";
  panel(ctx, x, y, SLOT, SLOT, off ? "#2a3a5c" : s.state === "lit" ? GOLD : s.accent === TEXT ? BLUE : s.accent);
  const cx = x + SLOT / 2;
  const cy = y + SLOT / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1, y + 1, SLOT - 2, SLOT - 2);
  ctx.clip();
  if (s.state === "poor") {
    // Not enough mana: a red wash, and the words, not the colour alone.
    ctx.fillStyle = "rgba(255,60,80,0.18)";
    ctx.fillRect(x, y, SLOT, SLOT);
  }
  if (s.cd > 0) {
    // The cooldown sweeps clockwise from twelve o'clock, uncovering the slot.
    ctx.fillStyle = "rgba(2,4,10,0.72)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, SLOT, -Math.PI / 2 + (1 - s.cd) * Math.PI * 2, Math.PI * 1.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  if (s.pulse) {
    ctx.strokeStyle = `rgba(255,90,122,${0.5 + 0.5 * Math.sin(performance.now() / 160)})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1.5, y + 1.5, SLOT - 3, SLOT - 3);
  }

  ctx.textAlign = "center";
  if (s.cd > 0) {
    // Cooling: the seconds in the middle, the key small in the corner.
    keycap(ctx, s.key, x + 4, y + 15, MUTED);
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.textAlign = "center";
    ctx.fillText(s.left >= 10 ? String(Math.ceil(s.left)) : s.left.toFixed(1), cx, cy + 10);
  } else {
    ctx.font = `bold ${s.key.length > 2 ? 14 : 20}px ${FONT}`;
    ctx.fillStyle = off ? DIM : s.state === "lit" ? GOLD : s.state === "poor" ? "#8a9cc0" : s.accent;
    ctx.fillText(fit(ctx, s.key, SLOT - 8), cx, cy + (s.state === "ready" || s.state === "lit" ? 7 : 2));
  }
  if (s.state === "poor" || s.state === "locked" || s.state === "empty") {
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = s.state === "poor" ? "#ff8a96" : DIM;
    ctx.fillText(s.state === "poor" ? "NO MP" : s.state === "locked" ? "LOCKED" : "EMPTY", cx, y + SLOT - 7);
  }
  if (s.corner) {
    ctx.textAlign = "right";
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = s.state === "locked" ? DIM : GOLD;
    ctx.fillText(s.corner, x + SLOT - 5, y + 13);
  }
  // The name under the square, cut to the square and its gap.
  ctx.textAlign = "center";
  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = off ? DIM : s.state === "lit" ? GOLD : MUTED;
  ctx.fillText(fit(ctx, s.name, SLOT + SLOT_GAP - 2), cx, y + SLOT + 13);
}

function drawSkills(ctx: Ctx, w: World): void {
  const p = w.player;
  const slots: Slot[] = [];
  // The open slots, then the class power on H once there is a class, then the ultimate.
  w.profile.loadout.forEach((id, i) => {
    if (!slotOpen(w.profile, i)) return;
    const slot = SKILL_SLOTS[i];
    const key = w.padStyle || BINDABLE.some(([a]) => a === slot.code) ? promptKey(w, slot.code) : slot.key;
    if (!id) {
      slots.push({ key, name: "", accent: TEXT, cd: 0, left: 0, state: "empty" });
      return;
    }
    const s = SKILLS[id];
    const rank = w.profile.skillRanks[id];
    if (p.prog.level < s.level) {
      slots.push({ key, name: s.name, accent: TEXT, cd: 0, left: 0, state: "locked", corner: `LV${s.level}` });
      return;
    }
    const cd = p.skillCd[id];
    const lit = (id === "surge" && p.surgeT > 0) || (id === "rally" && w.rallyT > 0) || (id === "domain" && w.domainT > 0);
    slots.push({
      key,
      name: s.name,
      accent: TEXT,
      cd: cd > 0 ? clamp01(cd / s.cooldown) : 0,
      left: cd,
      state: p.mana < s.mana ? "poor" : lit ? "lit" : "ready",
      corner: rank > 1 ? (rank === 2 ? "II" : "III") : undefined,
    });
  });
  if (w.profile.classUnlocked) {
    const c = CLASSES[w.profile.cls];
    const lit = w.player.bulwarkT > 0 || w.player.overflowT > 0 || w.legionT > 0;
    slots.push({ key: promptKey(w, "KeyH"), name: c.power, accent: "#b9a4ff", cd: w.armyCd > 0 ? clamp01(w.armyCd / c.cooldown) : 0, left: w.armyCd, state: lit ? "lit" : "ready" });
  }
  const ult = w.practice?.power ?? ultimateOf(w.profile);
  if (ult) {
    // The mythic's ultimate: rose-red, and burning when ready.
    const cd = w.player.ultCd;
    slots.push({ key: promptKey(w, "KeyY"), name: ULTIMATES[ult].name, accent: "#ff8fa3", cd: cd > 0 ? clamp01(cd / ULT.charge) : 0, left: cd, state: "ready", pulse: cd <= 0 });
  }
  const x0 = VIEW_W / 2 - (SLOT * slots.length + SLOT_GAP * (slots.length - 1)) / 2;
  slots.forEach((s, n) => drawSlot(ctx, x0 + n * (SLOT + SLOT_GAP), SKILL_BAR_Y, s));
}

/** Top of the skill bar; its names sit under it, the help line under those. */
const SKILL_BAR_Y = VIEW_H - 100;

/** The gate's map, top right. Returns where it ends, so the tracker can sit under it. */
function drawMinimap(ctx: Ctx, w: World): number {
  const d = w.dungeon;
  if (!d || d.rooms.length < 2) return 10;
  const cw = 26;
  const ch = 18;
  const gap = 8;
  const xs = d.rooms.map((r) => r.gx);
  const ys = d.rooms.map((r) => r.gy);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const cols = Math.max(...xs) - minX + 1;
  const rows = Math.max(...ys) - minY + 1;
  const pw = Math.max(132, cols * (cw + gap) - gap + PAD * 2);
  const ph = rows * (ch + gap) - gap + 40 + PAD;
  const px = VIEW_W - 20 - pw;
  const py = 20;
  panel(ctx, px, py, pw, ph);
  ctx.textAlign = "left";
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = RANK_CSS[w.rank];
  ctx.fillText(`RANK ${w.rank} GATE`, px + PAD, py + 20);
  ctx.textAlign = "right";
  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`${d.rooms.filter((r) => r.cleared).length}/${d.rooms.length}`, px + pw - PAD, py + 20);
  ctx.strokeStyle = "rgba(58,160,255,0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px + PAD, py + 28.5);
  ctx.lineTo(px + pw - PAD, py + 28.5);
  ctx.stroke();

  const ox = px + PAD;
  const oy = py + 40;
  // Only rooms seen, or next to one seen, are drawn.
  const known = (id: number) => {
    const r = d.rooms[id];
    return r.visited || Object.values(r.doors).some((n) => d.rooms[n!].visited);
  };
  const at = (r: { gx: number; gy: number }) => ({ x: ox + (r.gx - minX) * (cw + gap), y: oy + (r.gy - minY) * (ch + gap) });
  // Corridors first, so rooms sit on top of them.
  ctx.fillStyle = "#34507f";
  for (const r of d.rooms) {
    if (!known(r.id)) continue;
    const { x, y } = at(r);
    if (r.doors.e !== undefined && known(r.doors.e)) ctx.fillRect(x + cw, y + ch / 2 - 1, gap, 2);
    if (r.doors.s !== undefined && known(r.doors.s)) ctx.fillRect(x + cw / 2 - 1, y + ch, 2, gap);
  }
  const pulse = 0.55 + 0.45 * Math.sin(performance.now() / 220);
  for (const r of d.rooms) {
    if (!known(r.id)) continue;
    const { x, y } = at(r);
    const here = r.id === w.roomId;
    const boss = r.kind === "boss";
    ctx.fillStyle = here ? "rgba(94,230,255,0.35)" : boss ? "rgba(255,51,85,0.28)" : r.visited ? "#1e3358" : "#0c1428";
    ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = here ? CYAN : boss ? RED : r.visited ? "#4a6fa8" : "#2a3a5c";
    ctx.lineWidth = here ? 2 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    ctx.textAlign = "center";
    ctx.font = `bold 11px ${FONT}`;
    if (here) {
      // You are here: a dot as well as the colour.
      ctx.fillStyle = `rgba(230,250,255,${pulse})`;
      ctx.beginPath();
      ctx.arc(x + cw / 2, y + ch / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (boss) {
      ctx.fillStyle = "#ffb0bc";
      ctx.fillText("!", x + cw / 2, y + 13);
    } else if (r.cleared) {
      ctx.fillStyle = "#4a6fa8";
      ctx.fillRect(x + cw / 2 - 4, y + ch / 2 - 1, 8, 2);
    }
  }
  return py + ph;
}

/** A boss's stage now and how many it has: a weekly master's three stages, or its kind's phases. */
function stageOf(e: Enemy): [number, number] {
  return isWeekly(e.kind) ? [e.stage + 1, 3] : [e.phase, PHASES[e.kind] ?? 2];
}

/** Where on a boss's bar its stages change: a weekly master's at 60% and 30% health, others evenly. */
function stageTicks(e: Enemy): number[] {
  const [, n] = stageOf(e);
  return isWeekly(e.kind) ? [...STAGES] : Array.from({ length: n - 1 }, (_, i) => 1 - (i + 1) / n);
}

/** Stage pips, right-aligned to `right` on the line at `y`: one lit for each stage reached. */
function stagePips(ctx: Ctx, right: number, y: number, stage: number, of: number): void {
  for (let i = 0; i < of; i++) {
    const px = right - (of - i) * 14 + 4;
    ctx.fillStyle = i < stage ? "#ff5a60" : "#0c1428";
    ctx.strokeStyle = i < stage ? "#ffb0b4" : "#5a3040";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px + 5, y - 10);
    ctx.lineTo(px + 10, y - 5);
    ctx.lineTo(px + 5, y);
    ctx.lineTo(px, y - 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawBossBar(ctx: Ctx, w: World): void {
  const groups = masterGroups(w.enemies.filter((e) => e.boss && e.hp > 0));
  if (groups.length === 0) return;
  // Two or three masters (or the Twins, two bodies under one name) share the line in columns.
  if (groups.length > 1 || groups[0].length > 1) return drawBossBars(ctx, groups);
  const boss = groups[0][0];
  const bw = 520;
  const x = VIEW_W / 2 - bw / 2;
  const [stage, phases] = stageOf(boss);
  ctx.textAlign = "center";
  ctx.font = `bold 15px ${FONT}`;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(4,6,11,0.85)";
  const name = fit(ctx, KINDS[boss.kind].name.toUpperCase(), bw - 200);
  ctx.strokeText(name, VIEW_W / 2, 36);
  ctx.fillStyle = "#ffd0d4";
  ctx.fillText(name, VIEW_W / 2, 36);
  // Stage pips at the right end of the name line: one lit for each stage reached.
  stagePips(ctx, x + bw, 36, stage, phases);
  // The stage in words too, at the left end.
  ctx.textAlign = "left";
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillStyle = "#c08890";
  ctx.fillText(`STAGE ${stage} / ${phases}`, x, 36);
  ctx.fillStyle = "rgba(4,6,11,0.85)";
  ctx.fillRect(x - 3, 43, bw + 6, 16);
  bar(ctx, x, 46, bw, 10, shown.bossLag, "rgba(255,220,220,0.5)");
  ctx.fillStyle = stage >= 2 ? "#ff2030" : "#ff5a60";
  ctx.fillRect(x, 46, bw * shown.bossHp, 10);
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(x, 46, bw * shown.bossHp, 4);
  corners(ctx, x - 3, 43, bw + 6, 16, "#ff5a60");
  // A tick at each stage change.
  ctx.fillStyle = "#04060b";
  for (const f of stageTicks(boss)) ctx.fillRect(x + bw * f - 1, 46, 2, 10);
  if (boss.guard > 0) {
    ctx.textAlign = "center";
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = "#d0d8e8";
    ctx.fillText("GUARD UP: break it", VIEW_W / 2, 72);
  }
}

/**
 * Several masters at once: one column each, side by side across the top, a
 * short name over a thinner bar. The Eclipse Twins share a column, one bar
 * above the other, under one name.
 */
function drawBossBars(ctx: Ctx, groups: Enemy[][]): void {
  const n = groups.length;
  const gap = 24;
  // Kept between the status panel (right edge 300) and the quest tracker (left edge 990).
  const room = 648;
  const colW = n === 1 ? 520 : Math.min(340, Math.floor((room - gap * (n - 1)) / n));
  const total = colW * n + gap * (n - 1);
  groups.forEach((group, i) => {
    const x = VIEW_W / 2 - total / 2 + i * (colW + gap);
    const lead = group[0];
    const of = stageOf(lead)[1];
    ctx.textAlign = "left";
    ctx.font = `bold 12px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(4,6,11,0.85)";
    // The full name where it fits; in a narrow column the short one, before cutting it.
    const room = colW - of * 14 - 8;
    const full = (n > 1 ? barName(lead.kind) : masterName(lead.kind)).toUpperCase();
    const label = fit(ctx, ctx.measureText(full).width <= room ? full : masterShort(lead.kind).toUpperCase(), room);
    ctx.strokeText(label, x, 32);
    ctx.fillStyle = "#ffd0d4";
    ctx.fillText(label, x, 32);
    stagePips(ctx, x + colW, 33, Math.max(...group.map((e) => stageOf(e)[0])), of);
    const rows = group.length;
    const h = rows > 1 ? 5 : 8;
    ctx.fillStyle = "rgba(4,6,11,0.85)";
    ctx.fillRect(x - 3, 38, colW + 6, rows * (h + 2) + 4);
    group.forEach((e, r) => {
      const y = 40 + r * (h + 2);
      const f = clamp01(e.hp / e.maxHp);
      ctx.fillStyle = "rgba(255,90,96,0.15)";
      ctx.fillRect(x, y, colW, h);
      // The Twins' bars in their own colours, so each can be told apart.
      ctx.fillStyle = e.kind === "lumen" ? "#ffd884" : e.kind === "umbra" ? "#b48cff" : stageOf(e)[0] >= 2 ? "#ff2030" : "#ff5a60";
      ctx.fillRect(x, y, colW * f, h);
      ctx.fillStyle = "#04060b";
      for (const t of stageTicks(e)) ctx.fillRect(x + colW * t - 1, y, 2, h);
    });
    corners(ctx, x - 3, 38, colW + 6, rows * (h + 2) + 4, "#ff5a60");
  });
}

/** When each notice was first drawn, so it can slide in; drawing only. */
const noticeSeen = new WeakMap<object, number>();

/**
 * System notices, newest last, stacked under the boss bar. Each fits its
 * text (wrapping a long body) and the stack moves up smoothly as one goes.
 */
function drawNotices(ctx: Ctx, w: World): void {
  const now = performance.now();
  const nw = 520;
  const x = VIEW_W / 2 - nw / 2;
  let y = w.mode === "select" ? 118 : Math.max(118, alertsBottom + 6);
  // Over the open board one notice at a time takes the title's place above the purse:
  // the board's rows run almost to the keys line, so a notice anywhere lower covered buttons.
  const overBoard = boardShowing(w);
  if (overBoard) return drawBoardNotice(ctx, w, now);
  const heightOf = (body: string): number => {
    ctx.font = `${px(13)}px ${FONT}`;
    return px(44) + wrap(ctx, body, nw - PAD * 4).slice(0, 3).length * px(18);
  };
  const list = w.notices.slice(0, NOTICES_SHOWN);
  for (const n of list) {
    if (!noticeSeen.has(n)) noticeSeen.set(n, now);
    const age = (now - noticeSeen.get(n)!) / 1000;
    const enter = clamp01(age / 0.22);
    ctx.font = `${px(13)}px ${FONT}`;
    const body = wrap(ctx, n.body, nw - PAD * 4).slice(0, 3);
    const h = heightOf(n.body);
    ctx.font = `${px(13)}px ${FONT}`;
    ctx.save();
    ctx.globalAlpha = Math.min(1, n.life * 2) * enter;
    ctx.translate(0, (1 - enter) * -14);
    panel(ctx, x, y, nw, h, GOLD);
    // A short gold rule under the title, as on a System window.
    ctx.fillStyle = "rgba(255,216,74,0.35)";
    ctx.fillRect(VIEW_W / 2 - 60, y + px(34), 120, 1);
    ctx.textAlign = "center";
    ctx.font = `bold ${px(17)}px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(fit(ctx, n.title, nw - PAD * 2), VIEW_W / 2, y + px(26));
    ctx.font = `${px(13)}px ${FONT}`;
    ctx.fillStyle = TEXT;
    body.forEach((t, i) => ctx.fillText(t, VIEW_W / 2, y + px(54) + i * px(18)));
    ctx.restore();
    y += (h + 8) * Math.min(1, n.life * 2);
  }
}

/** The oldest notice, as one slim strip in the title's place over the open board. */
function drawBoardNotice(ctx: Ctx, w: World, now: number): void {
  const n = w.notices[0];
  if (!n) return;
  if (!noticeSeen.has(n)) noticeSeen.set(n, now);
  const enter = clamp01((now - noticeSeen.get(n)!) / 1000 / 0.22);
  const x = 320;
  const nw = VIEW_W - 20 - x;
  ctx.save();
  ctx.globalAlpha = Math.min(1, n.life * 2) * enter;
  panel(ctx, x, 22, nw, 64, GOLD);
  ctx.textAlign = "center";
  ctx.font = `bold ${px(15)}px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText(fit(ctx, n.title, nw - PAD * 2), x + nw / 2, 22 + Math.min(32, px(28)));
  ctx.font = `${px(12)}px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(fit(ctx, n.body, nw - PAD * 2), x + nw / 2, 22 + Math.min(56, px(28) + px(22)));
  ctx.restore();
}

function drawStatus(ctx: Ctx, w: World): void {
  const p = w.player;
  const s = STATUS_PANEL;
  const need = xpToNext(p.prog.level);
  ctx.fillStyle = "rgba(4,6,11,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.shadowColor = BLUE;
  ctx.shadowBlur = 24;
  panel(ctx, s.x, s.y, s.w, s.h);
  ctx.shadowBlur = 0;

  const left = s.x + 36;
  const right = s.x + s.w - 36;
  ctx.textAlign = "center";
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText("STATUS", VIEW_W / 2, s.y + 44);
  ctx.strokeStyle = "rgba(58,160,255,0.4)";
  ctx.beginPath();
  ctx.moveTo(left, s.y + 60);
  ctx.lineTo(right, s.y + 60);
  ctx.stroke();

  ctx.font = `14px ${FONT}`;
  ctx.textAlign = "left";
  ctx.fillStyle = TEXT2;
  // Two columns that never meet: who the hunter is on the left, the gauges on the right.
  const col = s.x + 290;
  ctx.fillText(`LEVEL  ${p.prog.level}`, left, s.y + 92);
  ctx.fillText(`RANK   ${w.profile.hunterRank}`, left, s.y + 116);
  ctx.fillText(`CLASS  ${w.profile.classUnlocked ? CLASSES[w.profile.cls].name.toUpperCase() : "NONE YET"}`, left, s.y + 140);
  ctx.fillText(`HP   ${p.hp} / ${p.d.maxHp}`, col, s.y + 92);
  ctx.fillText(`MP   ${Math.floor(p.mana)} / ${p.d.maxMana}`, col, s.y + 116);
  ctx.fillText(need === Infinity ? "EXP  MAX" : `EXP  ${p.prog.xp} / ${need}`, col, s.y + 140);

  const readouts: Record<StatKey, string> = {
    str: `${Math.round(p.d.damage)} damage`,
    agi: `${Math.round(p.d.moveSpeed)} speed`,
    vit: `${p.d.maxHp} health`,
    // Past the cap, the spill shows as crit damage.
    sen: `${Math.round(p.d.critChance * 100)}% crit  x${p.d.critMult.toFixed(2)}`,
    int: `${p.d.maxMana} mana`,
  };
  STAT_KEYS.forEach((key, i) => {
    const y = statRowY(i);
    ctx.textAlign = "left";
    ctx.font = `10px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(String(i + 1), left, y);
    ctx.font = `15px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(STAT_NAMES[key], left + 20, y);
    ctx.textAlign = "right";
    ctx.font = `bold 16px ${FONT}`;
    ctx.fillText(String(p.prog.stats[key]), s.x + 280, y);
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = MUTED;
    // Speed has a limit (SPEED_LIMIT): say so in gold, and what more Agility still does.
    const capped = key === "agi" && (p.d.agiSpeedFull || p.d.speedMax);
    const tag = capped ? "  MAX" : "";
    ctx.fillText(readouts[key], right - ctx.measureText(tag).width, y);
    if (capped) {
      ctx.fillStyle = GOLD;
      ctx.fillText(tag, right, y);
      ctx.font = `10px ${FONT}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(fit(ctx, p.d.agiSpeedFull ? "more AGI quickens attacks only" : "speed at its limit", 190), right, y + 14);
    }

    if (p.prog.points > 0) {
      const b = statButton(i);
      const hover = pointIn(b, mouse.x, mouse.y);
      ctx.fillStyle = hover ? "rgba(255,216,74,0.25)" : "rgba(58,160,255,0.12)";
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = hover ? GOLD : BLUE;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h);
      ctx.textAlign = "center";
      ctx.font = `bold 16px ${FONT}`;
      ctx.fillStyle = hover ? GOLD : TEXT;
      ctx.fillText("+", b.x + b.w / 2, b.y + 19);
    }
  });

  ctx.textAlign = "left";
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = p.prog.points > 0 ? GOLD : MUTED;
  ctx.fillText(`AVAILABLE POINTS  ${p.prog.points}`, left, s.y + s.h - 56);
  ctx.textAlign = "center";
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = "rgba(159,200,255,0.6)";
  ctx.fillText(padSays(w, "1-5 or click [+] to spend a point   ·   C to close", "{A} on [+] to spend a point   ·   {B} to close"), VIEW_W / 2, s.y + s.h - 24);
}

/** A section heading: a small cyan mark, then the words in bold, cut to `max`. */
function heading(ctx: Ctx, text: string, x: number, y: number, max = VIEW_W - 28 - x): void {
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = CYAN;
  ctx.fillRect(x, y - 9, 3, 10);
  ctx.fillStyle = MUTED;
  ctx.fillText(fit(ctx, text, max), x + 8, y);
}

/** Break text into lines no wider than `max` pixels, using the current font. */
export function wrap(ctx: Ctx, text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A gate card: a muted window with only the rank's letter in its colour.
 * Hovering lifts the edge to the rank's colour; nothing glows at rest.
 */
function drawGateCard(ctx: Ctx, w: World, b: Button, hover: boolean): void {
  const r = b.rect;
  const rank = b.rank!;
  const def = RANKS[rank];
  const over = w.player.prog.level < def.minLevel;
  ctx.fillStyle = hover ? "rgba(16,26,48,0.94)" : "rgba(8,14,28,0.88)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = hover ? RANK_CSS[rank] : "rgba(90,120,170,0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  if (hover) corners(ctx, r.x, r.y, r.w, r.h, RANK_CSS[rank]);

  // The rank letter on the left, the details beside it.
  ctx.textAlign = "center";
  ctx.font = `bold 60px ${FONT}`;
  ctx.fillStyle = RANK_CSS[rank];
  ctx.globalAlpha = over ? 0.45 : 0.9;
  ctx.fillText(rank, r.x + 50, r.y + 84);
  ctx.globalAlpha = 1;
  const x = r.x + 100;
  ctx.textAlign = "left";
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(`RANK ${rank} GATE`, x, r.y + 30);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = TEXT2;
  ctx.fillText(`Level ${def.minLevel}+  ·  ${def.rooms} rooms`, x, r.y + 50);
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  // The kinds met there, on one line, cut to the card.
  const names = [...new Set(def.kinds.map((k) => KINDS[k].name))];
  ctx.fillText(fit(ctx, names.join(", "), r.w - 112), x, r.y + 70);
  ctx.fillStyle = over ? "#d77a80" : DIM;
  ctx.fillText(over ? "above your level" : padSays(w, `key ${RANK_KEY[rank]}`, "{A}"), x, r.y + r.h - 16);
}

function drawButton(ctx: Ctx, w: World, b: Button): void {
  const r = b.rect;
  const hover = b.enabled && pointIn(r, mouse.x, mouse.y);
  if (b.kind === "card") return drawGateCard(ctx, w, b, hover);

  if (b.kind === "setting") {
    // A settings row: its name on the left, its value between - and +.
    ctx.textAlign = "left";
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = TEXT2;
    ctx.fillText(b.text ?? "", b.textX!, r.y + 19);
    if (b.sub) {
      ctx.textAlign = "center";
      ctx.font = `bold 13px ${FONT}`;
      ctx.fillStyle = TEXT;
      ctx.fillText(b.sub, r.x + 72, r.y + 19);
    }
  }

  if (b.kind === "row" && b.text !== undefined) {
    const left = b.textX!;
    const room = r.x - left - PAD;
    // As tall as the row's lines, but never into the next row (titles are packed closer).
    const tall = b.sub2 ? 50 : r.h >= 28 ? 34 : 28;
    // The whole row lights under the cursor, not only its button.
    if (mouse.x >= left - 8 && mouse.x <= r.x + r.w + 4 && mouse.y >= r.y - 6 && mouse.y <= r.y - 6 + tall) {
      ctx.fillStyle = "rgba(58,160,255,0.08)";
      ctx.fillRect(left - 8, r.y - 6, r.x + r.w + 4 - (left - 8), tall);
      ctx.fillStyle = b.enabled ? GOLD : MUTED;
      ctx.fillRect(left - 8, r.y - 6, 2, tall);
    }
    ctx.textAlign = "left";
    const lines: [string, string, string][] = [[b.text, `14px ${FONT}`, b.on ? GOLD : b.rarity ? RARITY_CSS[b.rarity] : b.enabled ? TEXT : MUTED]];
    if (b.sub) lines.push([b.sub, `11px ${FONT}`, MUTED]);
    if (b.sub2) lines.push([b.sub2, `11px ${FONT}`, DIM]);
    // Long names and descriptions end in an ellipsis before the button; the
    // whole text shows in a tooltip while the row is pointed at.
    let cut = false;
    lines.forEach(([text, font, color], i) => {
      ctx.font = font;
      ctx.fillStyle = color;
      const shown = fit(ctx, text, room);
      if (shown !== text) cut = true;
      ctx.fillText(shown, left, r.y + 13 + (i === 0 ? 0 : i === 1 ? 14 : 29));
    });
    if (cut && mouse.x >= left && mouse.x < r.x && mouse.y >= r.y - 6 && mouse.y <= r.y - 6 + tall) tooltip = lines;
  }

  if (b.kind === "tab") return drawTab(ctx, b, hover);
  if (b.kind === "page") return drawPage(ctx, b, hover);
  if (b.kind === "slot") return drawSlotBox(ctx, b, hover);
  const edge = b.danger ? "#c04a5c" : b.on ? GOLD : !b.enabled ? "#24324e" : hover ? GOLD : "rgba(58,140,220,0.55)";
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  const tint = b.danger ? `255,51,85` : b.on || hover ? "255,216,74" : "58,160,255";
  const k = b.danger ? (hover ? 0.22 : 0.1) : b.on ? 0.12 : hover ? 0.16 : b.enabled ? 0.06 : 0.02;
  g.addColorStop(0, `rgba(${tint},${k})`);
  g.addColorStop(1, `rgba(${tint},${k * 0.4})`);
  ctx.fillStyle = "rgba(6,12,26,0.9)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = g;
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  if (hover) corners(ctx, r.x, r.y, r.w, r.h, edge);
  ctx.textAlign = "center";
  // A long label steps down a size or two before it is cut short.
  let size = b.kind === "row" ? 11 : 13;
  ctx.font = `bold ${size}px ${FONT}`;
  while (size > 11 && ctx.measureText(b.label).width > r.w - 10) ctx.font = `bold ${--size}px ${FONT}`;
  ctx.fillStyle = b.danger ? "#ff8a9c" : b.on ? GOLD : !b.enabled ? DIM : hover ? GOLD : TEXT;
  ctx.fillText(fit(ctx, b.label, r.w - 10), r.x + r.w / 2, r.y + r.h / 2 + 4.5);
}

/** A section on the board's top row: plain words, the current one in gold over a gold line. */
function drawTab(ctx: Ctx, b: Button, hover: boolean): void {
  const r = b.rect;
  if (b.on) {
    ctx.fillStyle = "rgba(255,216,74,0.06)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = GOLD;
    ctx.fillRect(r.x + 10, r.y + r.h - 2, r.w - 20, 2);
  } else if (hover) {
    ctx.fillStyle = "rgba(58,160,255,0.08)";
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  ctx.textAlign = "center";
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillStyle = b.on ? GOLD : hover ? TEXT : MUTED;
  ctx.fillText(fit(ctx, b.label, r.w - 8), r.x + r.w / 2, r.y + r.h / 2 + 5);
}

/**
 * A page of the section on show: a framed tab, the current one lit gold and
 * underlined, the others plainly readable. Smaller than a section's name and
 * framed thin, so the section bar above still leads.
 */
function drawPage(ctx: Ctx, b: Button, hover: boolean): void {
  const r = b.rect;
  ctx.fillStyle = b.on ? "rgba(255,216,74,0.11)" : hover ? "rgba(58,160,255,0.14)" : "rgba(12,22,42,0.78)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = b.on ? "rgba(255,216,74,0.75)" : hover ? "rgba(159,200,255,0.75)" : "rgba(110,150,210,0.45)";
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  if (b.on) {
    ctx.fillStyle = GOLD;
    ctx.fillRect(r.x + 1, r.y + r.h - 3, r.w - 2, 2);
  }
  ctx.textAlign = "center";
  ctx.font = `${b.on ? "bold " : ""}13px ${FONT}`;
  ctx.fillStyle = b.on ? GOLD : hover ? TEXT : TEXT2;
  ctx.fillText(fit(ctx, b.label, r.w - 12), r.x + r.w / 2, r.y + r.h / 2 + 4);
}

/** The keys that turn the pages, at either end of the page row: Z and X, or a pad's LT and RT. */
function drawPageKeys(ctx: Ctx, w: World, pages: Button[]): void {
  if (pages.length < 2) return;
  const first = pages[0].rect;
  const last = pages[pages.length - 1].rect;
  const base = first.y + first.h / 2 + 4;
  const back = padSays(w, "Z", "{LT}");
  ctx.font = `bold 10px ${FONT}`;
  const bw = Math.max(16, ctx.measureText(back).width + 8);
  keycap(ctx, back, first.x - bw - 8, base, MUTED);
  keycap(ctx, padSays(w, "X", "{RT}"), last.x + last.w + 8, base, MUTED);
}

/** A slot on the Equipment page's figure: what it is, then what is in it, named in its rarity's colour. */
function drawSlotBox(ctx: Ctx, b: Button, hover: boolean): void {
  const r = b.rect;
  ctx.fillStyle = b.on ? "rgba(26,34,52,0.95)" : hover ? "rgba(16,26,48,0.92)" : "rgba(8,14,28,0.86)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = b.on ? GOLD : hover ? TEXT2 : "rgba(90,120,170,0.4)";
  ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  if (b.on) corners(ctx, r.x, r.y, r.w, r.h, GOLD);
  ctx.textAlign = "left";
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillStyle = b.on ? GOLD : MUTED;
  ctx.fillText(fit(ctx, b.text ?? "", r.w - 20), r.x + 10, r.y + 18);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = b.item && b.rarity ? RARITY_CSS[b.rarity] : DIM;
  // A long name takes a second line rather than losing its end.
  const lines = wrap(ctx, b.label, r.w - 20);
  if (lines.length === 1) ctx.fillText(lines[0], r.x + 10, r.y + 38);
  else {
    ctx.fillText(lines[0], r.x + 10, r.y + 33);
    ctx.fillText(fit(ctx, lines.slice(1).join(" "), r.w - 20), r.x + 10, r.y + 46);
  }
}

/**
 * The figure on the Equipment page: a plain outline of a hunter, with a thin
 * line from each slot to where it is worn. The slots are buttons, drawn after.
 */
function drawDoll(ctx: Ctx, w: World): void {
  const d = DOLL;
  panel(ctx, d.x, d.y, d.w, d.h);
  ctx.textAlign = "left";
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText("EQUIPPED  ·  pick a slot", d.x + 12, d.y + 22);
  const cx = DOLL_FIGURE.x;
  const top = DOLL_FIGURE.top;
  // Head, body, arms and legs, as strokes: a silhouette, not a portrait.
  ctx.strokeStyle = "rgba(159,200,255,0.32)";
  ctx.fillStyle = "rgba(30,44,72,0.55)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, top + 18, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const body = new Path2D();
  body.moveTo(cx - 26, top + 40);
  body.lineTo(cx + 26, top + 40);
  body.lineTo(cx + 20, top + 112);
  body.lineTo(cx - 20, top + 112);
  body.closePath();
  ctx.fill(body);
  ctx.stroke(body);
  ctx.beginPath();
  // Arms out a little, toward the hands' slots and the charm's.
  ctx.moveTo(cx - 26, top + 44);
  ctx.lineTo(cx - 44, top + 104);
  ctx.moveTo(cx + 26, top + 44);
  ctx.lineTo(cx + 44, top + 104);
  // Legs.
  ctx.moveTo(cx - 12, top + 112);
  ctx.lineTo(cx - 16, top + 184);
  ctx.moveTo(cx + 12, top + 112);
  ctx.lineTo(cx + 16, top + 184);
  ctx.stroke();
  // Where each slot is worn, and a thin line out to its box.
  const at: Record<string, [number, number]> = { weapon: [cx - 44, top + 104], weapon2: [cx - 44, top + 104], armour: [cx + 14, top + 70], accessory: [cx + 6, top + 40] };
  for (const [slot, r] of Object.entries(DOLL_SLOTS)) {
    const [px2, py2] = at[slot];
    const left = r.x < cx;
    const on = w.dollSlot === slot;
    ctx.strokeStyle = on ? "rgba(255,216,74,0.6)" : "rgba(159,200,255,0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left ? r.x + r.w : r.x, r.y + r.h / 2);
    ctx.lineTo(px2, py2);
    ctx.stroke();
    ctx.fillStyle = on ? GOLD : "rgba(159,200,255,0.4)";
    ctx.fillRect(px2 - 2, py2 - 2, 4, 4);
  }
}

/** Lines of the row under the cursor whose text was cut short, to show whole. */
let tooltip: [string, string, string][] | null = null;

/** The whole text of a cut-short row, in a box by the cursor, kept on screen. */
function drawTooltip(ctx: Ctx): void {
  if (!tooltip) return;
  const max = 380;
  const lines: [string, string, string][] = [];
  for (const [text, raw, color] of tooltip) {
    // The row's own font, at the player's reading size.
    const font = raw.replace(/(\d+)px/, (_, n: string) => `${px(Number(n))}px`);
    ctx.font = font;
    for (const t of wrap(ctx, text, max)) lines.push([t, font, color === DIM ? MUTED : color]);
  }
  ctx.font = `14px ${FONT}`;
  const tw = Math.min(max, Math.max(...lines.map(([t, f]) => ((ctx.font = f), ctx.measureText(t).width)))) + PAD * 2;
  const lh = px(17);
  const th = lines.length * lh + PAD + 6;
  const x = Math.min(VIEW_W - tw - 8, mouse.x + 16);
  const y = mouse.y + 20 + th > VIEW_H - 8 ? mouse.y - th - 8 : mouse.y + 20;
  panel(ctx, x, y, tw, th);
  ctx.textAlign = "left";
  lines.forEach(([t, f, c], i) => {
    ctx.font = f;
    ctx.fillStyle = c;
    ctx.fillText(t, x + PAD, y + px(20) + i * lh);
  });
}

function drawQuests(ctx: Ctx, w: World): void {
  const q = w.profile.quests;
  const x = 240;
  let y = 262;

  // Daily quest: three goals, all needed, reset at midnight.
  const d = w.profile.daily;
  if (d.day > 0) {
    ctx.textAlign = "left";
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillStyle = d.done ? "#6dff9c" : CYAN;
    ctx.fillText(d.done ? "DAILY QUEST  ·  COMPLETE" : "DAILY QUEST  ·  miss it and the penalty zone follows", x, y - 22);
    const goal = dailyGoals(w.profile.hunterRank);
    const goals: [string, number, number][] = [
      ["Kill enemies", d.kills, goal.kills],
      ["Clear rooms", d.rooms, goal.rooms],
      [goal.gates > 1 ? "Clear gates" : "Clear a gate", d.gates, goal.gates],
    ];
    goals.forEach(([label, got, goal], i) => {
      const gx = x + i * 270;
      ctx.font = `12px ${FONT}`;
      ctx.fillStyle = TEXT2;
      ctx.fillText(`${label}  ${Math.min(got, goal)} / ${goal}`, gx, y);
      bar(ctx, gx, y + 7, 230, 5, got / goal, d.done ? "#6dff9c" : CYAN);
    });
    ctx.fillStyle = MUTED;
    ctx.fillText(`Reward: ${goal.points} stat points, potions refilled`, x, y + 32);
    y += 78;
  }
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`MAIN QUEST  ${Math.min(q.main + 1, MAIN.length)} / ${MAIN.length}`, x, y - 22);
  const open = activeQuests(q);
  if (open.length === 0) {
    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.fillText("Every quest is complete.", x, y + 10);
    return;
  }
  open.forEach((def, i) => {
    const main = MAIN.includes(def);
    if (!main && (i === 0 || MAIN.includes(open[i - 1]))) {
      y += 8;
      ctx.font = `bold 12px ${FONT}`;
      ctx.fillStyle = MUTED;
      ctx.fillText("SIDE QUESTS", x, y);
      y += 22;
    }
    const got = questProgress(q, def);
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = main ? GOLD : TEXT;
    ctx.fillText(def.title, x, y);
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = TEXT2;
    ctx.fillText(def.desc, x, y + 19);
    const r = def.reward;
    const some = (n: number | undefined, word: string) => (n ? `${n} ${word}${n > 1 ? "s" : ""}` : "");
    const reward = [`${r.gold} gold`, some(r.potions, "potion"), some(r.points, "stat point"), some(r.keys, "key")]
      .filter(Boolean)
      .join(", ");
    ctx.fillStyle = MUTED;
    ctx.fillText(`Reward: ${reward}`, x, y + 37);
    bar(ctx, x + 520, y - 8, 200, 8, got / def.goal, main ? GOLD : BLUE);
    ctx.textAlign = "right";
    ctx.fillStyle = TEXT;
    ctx.fillText(`${got} / ${def.goal}`, x + 800, y);
    ctx.textAlign = "left";
    y += 62;
  });
}

/** The Story tab: six chapters, where the player stands in them, and how it ended. */
function drawStory(ctx: Ctx, w: World): void {
  const pr = w.profile;
  const at = pr.quests.main;
  const x = STORY.chapterX;
  ctx.textAlign = "left";
  CHAPTERS.forEach((ch, i) => {
    const y = STORY.top + i * STORY.rowH;
    const index = ch.quests.map((id) => MAIN.findIndex((q) => q.id === id));
    const done = index.every((n) => n < at);
    const current = !done && index.some((n) => n === at);
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(`CHAPTER ${i + 1}`, x, y + 6);
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = current ? GOLD : done ? TEXT : DIM;
    ctx.fillText(done || current ? ch.title : "· · ·", x + 96, y + 7);
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = done ? "#6dff9c" : current ? TEXT2 : DIM;
    const step = MAIN[at];
    const line = done ? "Complete" : current ? `${step.title}:  ${step.desc}` : "Not yet reached";
    // Kept clear of the scene list beside it.
    ctx.fillText(fit(ctx, line, STORY.sceneX - x - 120), x + 96, y + 27);
  });
  const y = STORY.top + CHAPTERS.length * STORY.rowH + 12;
  ctx.font = `13px ${FONT}`;
  if (pr.ending) {
    ctx.fillStyle = GOLD;
    ctx.fillText(pr.ending === "keeper" ? "You signed the last page. You are the Keeper." : "You burnt the last page. You are Unwritten.", x, y + 14);
  } else if (MAIN[at]?.id === "m10") {
    ctx.fillStyle = "#ff9a9a";
    ctx.fillText("One page remains. The choice cannot be undone.", x + 500, y + 25);
  }
}

/**
 * The ultimate showcase: between black bars, the ultimate's name, a caption
 * saying what is happening, the live damage count and the hunter's health;
 * at the end a card with the numbers (training.ts measures them).
 */
function drawShowcase(ctx: Ctx, w: World, project: Project): void {
  const show = w.practice!;
  // The damage numbers first, under the bars: the point of the scene is to see them.
  numbers.draw(ctx, project, FONT);
  const ult = ULTIMATES[show.power];
  const plan = DEMOS[show.power];
  const s = show.stats;
  const top = 64;
  const bottom = 130;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, VIEW_W, top);
  ctx.fillRect(0, VIEW_H - bottom, VIEW_W, bottom);
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText("ULTIMATE", 40, 38);
  ctx.textAlign = "right";
  ctx.font = `11px ${FONT}`;
  ctx.fillText(padSays(w, "SPACE / ENTER / click  back to the board", "{A}  back to the board"), VIEW_W - 40, 38);
  // The live count in the top bar's middle: damage dealt, blows stopped.
  ctx.textAlign = "center";
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = TEXT;
  // Only what this ultimate does: a shield shows blows and damage taken, not "DAMAGE 0".
  const parts: string[] = [];
  if (s.damage > 0) parts.push(`DAMAGE ${commas(s.damage)}`, `FOES HIT ${s.struck.length}/${s.foes}`);
  if (s.blows > 0) parts.push(`BLOWS ${s.blows}`, `TAKEN ${commas(s.landed)}`);
  if (s.healed > 0) parts.push(`HEALED +${commas(s.healed)}`);
  if (s.stunned > 0) parts.push(`STUNNED ${s.stunned}`);
  if (s.held > 0) parts.push(`SWINGS HELD ${s.held}`);
  if (s.echoes > 0) parts.push(`ECHOES ${s.echoes}`);
  ctx.fillText(fit(ctx, parts.join("  ·  "), VIEW_W - 640), VIEW_W / 2, 39);
  // The hunter's health, so a blow that does nothing is seen to do nothing.
  const p = w.player;
  const hx = 40;
  const hy = VIEW_H - bottom + 104;
  ctx.textAlign = "left";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`HEALTH ${Math.round(p.hp)} / ${Math.round(p.d.maxHp)}`, hx, hy - 6);
  bar(ctx, hx, hy, 220, 8, p.hp / p.d.maxHp, p.hp / p.d.maxHp < 0.3 ? "#ff5a60" : "#5ee6a0");
  // The name fades in, then the caption under it.
  const k = Math.min(1, show.age / 0.6);
  ctx.textAlign = "center";
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillStyle = `rgba(255,216,74,${k})`;
  ctx.shadowColor = GOLD;
  ctx.shadowBlur = calm ? 0 : 14 * k;
  ctx.fillText(ult.name.toUpperCase(), VIEW_W / 2, VIEW_H - bottom + 42);
  ctx.shadowBlur = 0;
  ctx.font = `${px(14)}px ${FONT}`;
  ctx.fillStyle = `rgba(207,228,255,${Math.min(1, Math.max(0, (show.age - 0.4) / 0.6))})`;
  // As wide as the bar allows clear of the health gauge on its left, so a caption fits at 130% text.
  ctx.fillText(fit(ctx, captionAt(plan, show.age) || ult.about, VIEW_W - 560), VIEW_W / 2, VIEW_H - bottom + 74);
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = DIM;
  ctx.fillText(fit(ctx, ult.about, VIEW_W - 640), VIEW_W / 2, VIEW_H - bottom + 98);
  if (show.card) drawShowcaseCard(ctx, ult.name, show.card);
}

/** The closing card: what the ultimate did, in numbers. */
function drawShowcaseCard(ctx: Ctx, name: string, lines: string[]): void {
  const pw = 760;
  const ph = 70 + lines.length * 26;
  const x = (VIEW_W - pw) / 2;
  const y = 64 + (VIEW_H - 64 - 130 - ph) / 2;
  panel(ctx, x, y, pw, ph, GOLD);
  ctx.textAlign = "center";
  ctx.font = `bold 15px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText(`${name.toUpperCase()}   ·   WHAT IT DID`, VIEW_W / 2, y + 32);
  ctx.font = `${px(13)}px ${FONT}`;
  ctx.fillStyle = TEXT;
  lines.forEach((line, i) => ctx.fillText(fit(ctx, line, pw - 40), VIEW_W / 2, y + 62 + i * 26));
}

/** The training ground's meter, where the quest tracker would be. */
function drawTraining(ctx: Ctx, w: World): void {
  const t = w.training!;
  const m = t.meter;
  const pw = 280;
  const x = VIEW_W - 20 - pw;
  const y = 20;
  const ph = 268;
  panel(ctx, x, y, pw, ph);
  ctx.textAlign = "left";
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText("TRAINING GROUND", x + 14, y + 22);
  ctx.textAlign = "right";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`DUMMIES RANK ${t.rank}`, x + pw - 14, y + 22);
  ctx.textAlign = "left";
  ctx.fillStyle = MUTED;
  ctx.fillText(`DAMAGE A SECOND (last ${TRAIN.window} s)`, x + 14, y + 46);
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = TEXT;
  const dps = meterDps(m);
  ctx.fillText(commas(dps), x + 14, y + 74);
  const rows: [string, string][] = [
    ["TOTAL", commas(m.total)],
    ["HITS", String(m.hits)],
    ["CRITS", m.hits > 0 ? `${m.crits}  (${Math.round((m.crits / m.hits) * 100)}%)` : "0"],
    ["BIGGEST HIT", commas(m.biggest)],
    ["STRIKER'S BLOWS DODGED", `${t.dodged} of ${t.blows}`],
    ["DAMAGE TAKEN", commas(t.taken)],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 98 + i * 18;
    ctx.textAlign = "left";
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(label, x + 14, ry);
    ctx.textAlign = "right";
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(value, x + pw - 14, ry);
  });
  // What the number means: an ordinary foe of the dummies' rank, felled at this pace.
  ctx.textAlign = "left";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = TEXT2;
  const fell = dps > 0 ? `${(t.foeHp / dps).toFixed(1)} s` : "-";
  ctx.fillText(fit(ctx, `Rank ${t.rank} Colossus, ${commas(t.foeHp)} hp: ${fell}`, pw - 28), x + 14, y + 216);
  ctx.fillStyle = DIM;
  ctx.fillText(fit(ctx, padSays(w, `${promptKey(w, "KeyT")} leave  ·  K reset  ·  L rank`, "{Start}  menu: reset or leave"), pw - 28), x + 14, y + 240);
  ctx.fillText(fit(ctx, padSays(w, "ESC menu  ·  no death, no rewards", "{RB+Up}  leave  ·  no death, no rewards"), pw - 28), x + 14, y + 256);
}

/** A cutscene: the stage between two black bars, with the line being spoken below. */
function drawCutscene(ctx: Ctx, w: World): void {
  const cs = w.cutscene!;
  const scene = CUTSCENES[cs.id];
  const beat = scene.beats[cs.beat];
  const top = 64;
  const bottom = 150;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, VIEW_W, top);
  ctx.fillRect(0, VIEW_H - bottom, VIEW_W, bottom);
  if (cs.flash > 0) {
    // A calm screen dims the cutscene's white flash to a soft lift.
    ctx.fillStyle = `rgba(220,240,255,${(cs.flash / CUT.flash) * (calm ? 0.2 : 0.85)})`;
    ctx.fillRect(0, top, VIEW_W, VIEW_H - top - bottom);
  }

  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`CHAPTER ${scene.chapter}   ·   ${scene.title.toUpperCase()}`, 40, 38);
  ctx.textAlign = "right";
  ctx.font = `11px ${FONT}`;
  ctx.fillText(padSays(w, "SPACE  next   ·   hold ESC  skip", "{A}  next   ·   hold {B}  skip"), VIEW_W - 40, 38);
  if (cs.hold > 0) bar(ctx, VIEW_W - 250, 46, 210, 4, cs.hold / SKIP_HOLD, GOLD);

  const system = beat.speaker === "THE LEDGER";
  const y = VIEW_H - bottom + 40;
  ctx.textAlign = "center";
  if (beat.speaker) {
    ctx.font = `bold ${px(13)}px ${FONT}`;
    ctx.fillStyle = system ? CYAN : GOLD;
    ctx.fillText(beat.speaker.toUpperCase(), VIEW_W / 2, y);
  }
  ctx.font = `${system ? "bold " : ""}${px(17)}px ${FONT}`;
  ctx.fillStyle = system ? CYAN : "#e6efff";
  wrap(ctx, beat.text, 1100).forEach((t, i) => ctx.fillText(t, VIEW_W / 2, y + (beat.speaker ? px(30) : 12) + i * px(23)));
}

function drawDialogue(ctx: Ctx, w: World): void {
  const d = w.dialogue;
  if (!d) return;
  const line = d.lines[d.i];
  ctx.fillStyle = "rgba(4,6,11,0.78)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const x = VIEW_W / 2 - 400;
  const y = VIEW_H - 250;
  ctx.shadowColor = BLUE;
  ctx.shadowBlur = 20;
  panel(ctx, x, y, 800, 180);
  ctx.shadowBlur = 0;
  ctx.textAlign = "left";
  const system = line.speaker === "THE LEDGER";
  if (line.speaker) {
    // The speaker on a tab at the window's top edge.
    ctx.font = `bold ${px(13)}px ${FONT}`;
    const sw = ctx.measureText(line.speaker).width + PAD * 2;
    panel(ctx, x + 24, y - 14, sw, 26, system ? CYAN : GOLD);
    ctx.fillStyle = system ? CYAN : GOLD;
    ctx.fillText(line.speaker, x + 24 + PAD, y + 4);
  }
  ctx.font = `${system ? "bold " : ""}${px(16)}px ${FONT}`;
  ctx.fillStyle = system ? CYAN : TEXT;
  wrap(ctx, line.text, 740).forEach((t, i) => ctx.fillText(t, x + 30, y + 46 + i * px(22)));
  // A blinking mark: there is more to read.
  if (Math.floor(performance.now() / 450) % 2 === 0) {
    ctx.fillStyle = system ? CYAN : GOLD;
    ctx.beginPath();
    ctx.moveTo(x + 30, y + 156);
    ctx.lineTo(x + 40, y + 161);
    ctx.lineTo(x + 30, y + 166);
    ctx.closePath();
    ctx.fill();
  }
  ctx.textAlign = "right";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(`${d.i + 1} / ${d.lines.length}   ·   ${padSays(w, "SPACE continue   ·   ESC skip", "{A} continue   ·   {B} skip")}`, x + 770, y + 164);
}

function drawHub(ctx: Ctx, w: World): void {
  const pr = w.profile;
  // Dark enough that the plaza behind is a backdrop, not a second picture to read.
  ctx.fillStyle = "rgba(4,6,11,0.84)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillStyle = TEXT;
  // A notice over the board takes the title's place (see drawNotices).
  if (w.notices.length === 0) ctx.fillText(GAME_NAME, VIEW_W / 2 + 140, 70);
  drawPurseStrip(ctx, w);

  tooltip = null;
  // A faint line under the sections, across the board.
  const tabs = hubButtons(w).filter((b) => b.kind === "tab");
  if (tabs.length > 0) {
    const ty = tabs[0].rect.y + tabs[0].rect.h + 0.5;
    ctx.strokeStyle = "rgba(58,160,255,0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(40, ty);
    ctx.lineTo(VIEW_W - 40, ty);
    ctx.stroke();
  }

  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  for (const h of hubHeadings(w)) heading(ctx, h.text, h.x, h.y);
  // The preview's panel first, so its own button is drawn on top of it.
  if (w.tab === "shop" || w.tab === "gear") drawPreview(ctx, w);
  if (w.tab === "gear") drawDoll(ctx, w);
  // The town's panels (hudLoop.ts) and the heat picker's window, under their own buttons.
  drawLoop(ctx, w, { panel, fit, bar, heading });
  drawHeatPanel(ctx, w, panel);
  for (const b of hubButtons(w)) drawButton(ctx, w, b);
  drawPageKeys(ctx, w, hubButtons(w).filter((b) => b.kind === "page"));

  ctx.textAlign = "center";
  if (w.tab === "quests") drawQuests(ctx, w);
  if (w.tab === "story") {
    drawStory(ctx, w);
    drawLines(ctx, w);
  }
  if (w.tab === "bestiary") drawBestiary(ctx, w);
  if (w.tab === "system") {
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = TEXT2;
    ctx.fillText("Progress is saved in this browser after every gate and every change here.", VIEW_W / 2, 236);
    heading(ctx, "SOUND AND PICTURE", SYSTEM.a.labelX, 256, SYSTEM.b.labelX - SYSTEM.a.labelX - 30);
    heading(ctx, "HELP AND ACCESS", SYSTEM.b.labelX, 256, SYSTEM.saveX - SYSTEM.b.labelX - 30);
    heading(ctx, "YOUR SAVE", SYSTEM.saveX, 256);
    ctx.textAlign = "center";
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(`Gates cleared: ${pr.gatesCleared}   ·   Kills this session: ${w.kills}`, VIEW_W / 2, 590);
  }
  if (w.tab === "hunter") {
    // What New Game+ has opened so far, under the classes.
    const y = 250 + 4 * HUNTER.classH + 18;
    const open = SKILL_SLOTS.filter((_, i) => slotOpen(pr, i)).length;
    const lines = [
      `NEW GAME+   ·   cycle ${pr.cycle} of ${NGPLUS.max}`,
      `Skill slots open: ${open} of ${SKILL_SLOTS.length}. Each New Game+ opens one more (keys 1, 2, 3).`,
      `The Arcanist opens at New Game+ 1. Each cycle grants its own title.`,
      `Enemies +${Math.round(NGPLUS.harder * pr.cycle * 100)}%   ·   gold and experience +${Math.round(NGPLUS.reward * pr.cycle * 100)}%`,
    ];
    ctx.textAlign = "left";
    lines.forEach((line, i) => {
      ctx.font = i === 0 ? `bold 12px ${FONT}` : `12px ${FONT}`;
      ctx.fillStyle = i === 0 ? MUTED : TEXT2;
      ctx.fillText(line, HUNTER.classX, y + i * 20);
    });
    if (pr.classUnlocked && pr.cls !== "echo" && pr.echoes.length > 0) {
      ctx.fillStyle = "#8f80c8";
      ctx.fillText(`Your ${pr.echoes.length} echoes rest until you are an Echo Caller again.`, HUNTER.classX, y + lines.length * 20);
    }
  }
  if (w.tab === "echoes" && pr.echoes.length === 0) {
    ctx.textAlign = "left";
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = DIM;
    ctx.fillText("No echoes yet. In a gate, stand by a fallen enemy's remnant and press G.", 150, 268);
  }
  if (w.tab === "gear") {
    // The eight mythics: what each does once earned, how to earn it until then.
    // In their own window between the bag's page buttons and the footer,
    // the same width as the bag above it.
    const mx = PREVIEW.x + 530;
    const my = PREVIEW.y + 16;
    const mw = 460;
    const mh = PREVIEW.y + PREVIEW.h - my;
    panel(ctx, mx, my, mw, mh);
    ctx.textAlign = "left";
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(`MYTHICS   ·   ${pr.mythics.length} of ${MYTHICS.length} earned`, mx + PAD, my + 16);
    ctx.font = `11px ${FONT}`;
    MYTHICS.forEach((m, i) => {
      const have = pr.mythics.includes(m.id);
      ctx.fillStyle = have ? RARITY_CSS.mythic : DIM;
      // "?" as well as the grey, so an unearned one reads without the colour.
      const text = have ? `${itemName(m.id)}:  ${POWERS[m.id]}` : `?  ${m.how}`;
      const line = fit(ctx, text, mw - PAD * 2);
      const ly = my + 31 + i * 13;
      ctx.fillText(line, mx + PAD, ly);
      if (line !== text && mouse.x >= mx && mouse.x <= mx + mw && mouse.y > ly - 11 && mouse.y <= ly + 2) tooltip = [[text, `12px ${FONT}`, have ? RARITY_CSS.mythic : TEXT2]];
    });
  }
  if ((w.tab === "shop" || w.tab === "gear") && bagPage(w).shown === 0) {
    ctx.textAlign = "left";
    ctx.font = `13px ${FONT}`;
    ctx.fillStyle = DIM;
    const none = w.tab === "gear" ? (bagView({ ...w, bagRarity: 0 }).length === 0 ? `Nothing in your bag fits the ${SLOT_NAMES[w.dollSlot].toLowerCase()}.` : "Nothing that fits matches. Change the filters below.") : pr.inventory.length === 0 ? "Nothing in your bag." : "Nothing in your bag matches. Change the filters below.";
    ctx.fillText(none, 680, 268);
  }
  ctx.textAlign = "center";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = "rgba(159,200,255,0.6)";
  ctx.fillText(
    padSays(
      w,
      w.town ? "Q / E  section   ·   Z / X  page   ·   C  status   ·   ESC  close" : "Q / E  section   ·   Z / X  page   ·   C  status",
      "{LB} / {RB}  section   ·   {LT} / {RT}  page   ·   {Y}  status   ·   {B}  close",
    ),
    VIEW_W / 2,
    VIEW_H - 10,
  );
  // An item row pointed at shows its card, which names it in full; other cut rows their tooltip.
  if (!drawCompare(ctx, w)) drawTooltip(ctx);
}

/**
 * The frame round the turning weapon, with its name and make. The 3D view
 * draws the weapon itself; the inside of its box is left clear for it.
 */
function drawPreview(ctx: Ctx, w: World): void {
  const owned = previewItem(w);
  const r = PREVIEW;
  panel(ctx, r.x, r.y, r.w, r.h);
  ctx.textAlign = "left";
  const textW = PREVIEW_VIEW.x - r.x - 16;
  if (!owned) {
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = DIM;
    ctx.fillText("Point at a weapon", r.x + 12, r.y + 28);
    ctx.fillText("to see it here.", r.x + 12, r.y + 46);
    return;
  }
  const def = itemDef(owned);
  if (def?.weapon) ctx.clearRect(PREVIEW_VIEW.x, PREVIEW_VIEW.y, PREVIEW_VIEW.w, PREVIEW_VIEW.h);
  // A long name steps down in size until it fits beside the weapon.
  let size = 15;
  ctx.font = `bold ${size}px ${FONT}`;
  while (size > 10 && ctx.measureText(itemName(owned)).width > textW) {
    size -= 1;
    ctx.font = `bold ${size}px ${FONT}`;
  }
  ctx.fillStyle = def ? RARITY_CSS[def.rarity] : TEXT;
  ctx.fillText(itemName(owned), r.x + 12, r.y + 26);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = TEXT2;
  const kind = def?.weapon ? WEAPONS[def.weapon].name : def?.slot ?? "";
  if (def) ctx.fillText(`${def.rarity.toUpperCase()}  ${kind.toUpperCase()}`, r.x + 12, r.y + 46);
  const pr = w.profile;
  const inHand = owned === pr.equipped[pr.activeWeapon === 1 ? "weapon2" : "weapon"];
  if (def?.power) {
    // A mythic: its ultimate, named and described, beside or instead of the model.
    const ult = ULTIMATES[def.power];
    const wide = def.weapon ? textW : r.w - 24;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(`Y  ${ult.name.toUpperCase()}`, r.x + 12, r.y + 68);
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = TEXT;
    wrap(ctx, ult.about, wide).slice(0, def.weapon ? 4 : 3).forEach((line, i) => ctx.fillText(line, r.x + 12, r.y + 84 + i * 13));
    return;
  }
  ctx.fillStyle = MUTED;
  if (inHand && w.hoverItem !== owned) ctx.fillText("in your hand", r.x + 12, r.y + 68);
}

/**
 * The board's resource strip: one boxed cell per thing held, label above
 * value, laid out to the right of the vitals panel so the two never touch.
 */
function drawPurseStrip(ctx: Ctx, w: World): void {
  const pr = w.profile;
  const title = TITLES.find((t) => t.id === pr.title);
  const cells: [string, string, number][] = [
    ["GOLD", pr.gold.toLocaleString("en-US"), 1.3],
    ["POTIONS", `${pr.potions} / ${POTION.max}`, 1],
    ["FLASK", `${pr.flask.charges} / ${pr.flask.size}`, 1],
    ["STONES", `${pr.stones} / ${STONE.max}`, 1],
    ["KEYS", String(pr.keys), 0.8],
    ["TITLE", title ? title.name : "none", 1.9],
  ];
  const x0 = 320;
  const y = 96;
  const h = 44;
  const total = VIEW_W - 20 - x0;
  const weight = cells.reduce((n, c) => n + c[2], 0);
  panel(ctx, x0, y, total, h);
  let x = x0;
  cells.forEach(([label, value, share], i) => {
    const cw = (total * share) / weight;
    if (i > 0) {
      ctx.strokeStyle = "rgba(58,160,255,0.25)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, y + 8);
      ctx.lineTo(x + 0.5, y + h - 8);
      ctx.stroke();
    }
    ctx.textAlign = "left";
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(label, x + 14, y + 17);
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillStyle = label === "TITLE" ? TEXT : GOLD;
    // Cut to the cell with an ellipsis, so a long title never runs into its neighbour.
    ctx.fillText(fit(ctx, value, cw - 22), x + 14, y + 35);
    x += cw;
  });
}

/** A special gate's title card, for a scene already seen: it slides in, holds, and fades. */
function drawSting(ctx: Ctx, w: World): void {
  const s = w.sting!;
  const age = STING - s.t;
  const a = Math.min(1, age * 4, s.t * 2);
  const slide = (1 - Math.min(1, age * 4)) * 60;
  ctx.globalAlpha = a;
  ctx.fillStyle = "rgba(4,6,11,0.75)";
  ctx.fillRect(0, 250, VIEW_W, 96);
  ctx.fillStyle = s.title.includes("SEALED") || s.title.includes("EMERGENCY") ? RED : GOLD;
  ctx.fillRect(0, 250, VIEW_W, 2);
  ctx.fillRect(0, 344, VIEW_W, 2);
  ctx.textAlign = "center";
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText(s.title, VIEW_W / 2 + slide, 300);
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(s.sub, VIEW_W / 2 - slide, 328);
  ctx.globalAlpha = 1;
}

/** The bestiary: each kind met, its kills, the damage bonus earned, and its lore once known. */
function drawBestiary(ctx: Ctx, w: World): void {
  const pr = w.profile;
  ctx.textAlign = "left";
  for (const { kind, x, y } of beastRows(w)) {
    const n = pr.kills[kind] ?? 0;
    const need = tierKills(kind);
    const tier = huntTier(pr, kind);
    panel(ctx, x, y, BEAST.colW - 20, BEAST.rowH - 8);
    ctx.font = `bold 14px ${FONT}`;
    ctx.fillStyle = n === 0 ? DIM : KINDS[kind].boss ? RARITY_CSS.epic : TEXT;
    ctx.fillText(n === 0 ? "· · ·" : KINDS[kind].name, x + 12, y + 20);
    ctx.textAlign = "right";
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = tier > 0 ? GOLD : MUTED;
    const next = need.tiers.find((t) => n < t);
    ctx.fillText(`${n} kill${n === 1 ? "" : "s"}${tier > 0 ? `   ·   +${Math.round(huntBonus(pr, kind) * 100)}% damage` : ""}${next ? `   ·   next at ${next}` : "   ·   mastered"}`, x + BEAST.colW - 34, y + 20);
    ctx.textAlign = "left";
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = n >= need.lore ? TEXT2 : DIM;
    const lore = n >= need.lore ? LORE[kind] : n > 0 ? `Kill ${need.lore - n} more to learn what it is.` : "Not yet met.";
    ctx.fillText(fit(ctx, lore, BEAST.colW - 50), x + 12, y + 40);
    // A bar toward the next tier.
    const from = tier > 0 ? need.tiers[tier - 1] : 0;
    bar(ctx, x + 12, y + 47, BEAST.colW - 46, 3, next ? (n - from) / (next - from) : 1, tier >= 3 ? GOLD : BLUE);
  }
}

/** The struck lines on the Story tab: what each found line says, and what is still missing. */
function drawLines(ctx: Ctx, w: World): void {
  const pr = w.profile;
  if (!pr.ending && pr.cycle === 0 && pr.lines.length === 0) return;
  heading(ctx, `STRUCK LINES   ·   ${pr.lines.length} of ${STRUCK_LINES.length}   ·   pages of the Ledger someone crossed out`, LINES_AT.x, LINES_AT.y);
  ctx.textAlign = "left";
  STRUCK_LINES.forEach((line, i) => {
    const have = pr.lines.includes(i);
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = have ? "#e8e8f0" : DIM;
    const text = have ? `${line.glyph}  ${line.text}` : `?  ${line.how}`;
    ctx.fillText(fit(ctx, text, VIEW_W - LINES_AT.x - 30), LINES_AT.x, LINES_AT.y + 20 + i * 18);
  });
}

function drawPurse(ctx: Ctx, w: World): void {
  const pr = w.profile;
  const p = w.player;
  const k = (action: string) => promptKey(w, action);
  const x = 20;
  const y = 140;
  panel(ctx, x, y, 280, 86);
  const l = x + PAD + 2;
  const r = x + 280 - PAD - 2;
  const row = (i: number) => y + 21 + i * 19;
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText(`${pr.gold.toLocaleString("en-US")} G${w.run.gold > 0 && !w.run.settled ? `  +${w.run.gold}` : ""}`, l, row(0));
  keyed(ctx, k("KeyF"), `POTION x${pr.potions}`, r, row(0), pr.potions > 0 ? "#6dff9c" : DIM, true);
  // The stone is greyed out where it cannot work.
  const dead = w.sealed || !LEAVABLE.has(w.gateKind);
  const leave = w.bossDead || w.remnantHold;
  keyed(ctx, k("KeyT"), leave ? "LEAVE GATE" : `STONE x${pr.stones}`, r, row(1), leave ? GOLD : pr.stones > 0 && !dead ? TEXT2 : DIM, true);

  // The belt: mana on V, and whichever other item B is set to (Z picks the next).
  keyed(ctx, k("KeyV"), `MANA x${pr.bag.mana}`, l, row(1), pr.bag.mana > 0 ? "#7f9fff" : DIM);
  const id = BELT[w.belt % BELT.length];
  const n = beltCount(pr, id);
  const name = { flask: "FLASK", greater: "GREATER", fury: "FURY", antidote: "ANTIDOTE" }[id];
  const color = n > 0 ? "#6dff9c" : DIM;
  keyed(ctx, k("KeyB"), `${name} x${n}`, l, row(2), color);
  keyed(ctx, k("KeyZ"), "NEXT", r, row(2), MUTED, true);
  if (w.run.keys > 0) {
    // Keys found this run, between the belt and its switch.
    ctx.textAlign = "center";
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(`KEY +${w.run.keys}`, x + 172, row(2));
  }

  // The weapon in hand, and the one the swap key would change to.
  const other = pr.equipped[pr.activeWeapon === 1 ? "weapon" : "weapon2"];
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText((p.weapon ? WEAPONS[p.weapon].name : "Bare hands").toUpperCase(), l, row(3));
  if (other) keyed(ctx, k("KeyX"), WEAPONS[itemDef(other)!.weapon ?? "dagger"].name.toUpperCase(), r, row(3), MUTED, true);
}

/** Where the last alert banner ended this frame, so notices start under it. */
let alertsBottom = 0;

/** Timers and warnings for the gate in progress, under the boss bar. */
function drawAlerts(ctx: Ctx, w: World): void {
  const clock = (t: number) => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.ceil(Math.max(0, t)) % 60).padStart(2, "0")}`;
  let y = 74;
  alertsBottom = 0;
  const banner = (text: string, frac: number, color: string) => {
    const bw = 460;
    const x = VIEW_W / 2 - bw / 2;
    panel(ctx, x, y, bw, 30, color);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.2;
    ctx.fillRect(x + 1, y + 1, (bw - 2) * clamp01(frac), 28);
    ctx.globalAlpha = 1;
    // The time left as a thin line along the bottom too, readable without the tint.
    ctx.fillRect(x + 1, y + 27, (bw - 2) * clamp01(frac), 2);
    ctx.textAlign = "center";
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText(fit(ctx, text, bw - PAD * 2), VIEW_W / 2, y + 20);
    y += 36;
    alertsBottom = y;
  };
  if (w.gateKind === "rite" && w.mode === "gate") {
    banner(`RITE OF ECHOES   ·   wave ${Math.min(w.riteWave + 1, RITE.waves.length)} of ${RITE.waves.length}`, (w.riteWave + 1) / RITE.waves.length, "#b9a4ff");
  }
  if (w.gateKind === "tower") {
    ctx.textAlign = "center";
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText(`THE TOWER   ·   FLOOR ${w.towerFloor}   ·   BEST ${w.profile.towerBest}`, VIEW_W / 2, 92);
  }
  if (w.gateKind === "clock" && w.mode === "gate") {
    banner(`TIME TRIAL   ·   FLOOR ${w.towerFloor}   ·   BEST ${w.profile.clockBest}   ·   ${clock(w.clockT)}`, Math.min(1, w.clockT / CLOCK.start), w.clockT < 15 ? "#ff5a60" : GOLD);
  }
  if (w.gateKind === "rush" && w.mode === "gate") {
    ctx.textAlign = "center";
    ctx.font = `bold 15px ${FONT}`;
    // Outlined: it sits over the arena's lit back wall.
    const head = `${w.rushWeekly ? "WEEKLY RUSH" : "BOSS RUSH"}   ·   ${w.rushWeekly ? "ROUND " : ""}${w.rushIdx + 1} OF ${w.rushPlan.length}   ·   ${clock(w.rushTime)}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(4,6,11,0.9)";
    ctx.strokeText(head, VIEW_W / 2, 92);
    ctx.fillStyle = GOLD;
    ctx.fillText(head, VIEW_W / 2, 92);
  }
  if (w.breakT > 0) banner(`GATE BREAK   ·   hold the line   ${clock(w.breakT)}`, w.breakT / BREAK.time, "#ff8a3c");
  if (w.penaltyT > 0) banner(`PENALTY ZONE   ·   survive   ${clock(w.penaltyT)}`, w.penaltyT / PENALTY.time, "#ff5a60");
  if (w.emergency) banner(`EMERGENCY QUEST   ·   kill them all   ${clock(w.emergency.t)}`, w.emergency.t / w.emergency.total, GOLD);
  if (w.sealed) {
    // The whole screen is edged in red for as long as the gate holds you.
    const pulse = calm ? 0.2 : 0.2 + 0.06 * Math.sin(performance.now() / 400);
    const edge = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.45, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
    edge.addColorStop(0, "rgba(255,51,85,0)");
    edge.addColorStop(1, `rgba(255,51,85,${pulse})`);
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Its words are a chip at the bottom right, with the heat's (hudHeat.ts).
  }
}

/** The controls window. */
function drawKeys(ctx: Ctx, w: World): void {
  const p = KEYS_PANEL;
  ctx.fillStyle = "rgba(4,6,11,0.82)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.shadowColor = BLUE;
  ctx.shadowBlur = 24;
  panel(ctx, p.x, p.y, p.w, p.h);
  ctx.shadowBlur = 0;
  ctx.textAlign = "center";
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText("CONTROLS", VIEW_W / 2, p.y + 42);
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  const help = w.rebinding ? "Press the new key.   ESC cancels." : "Click an action, then press the key it should be on. Mouse buttons stay as they are.";
  ctx.fillText(padSays(w, help, "Controller layout. Move the mouse to see and change the keyboard's keys."), VIEW_W / 2, p.y + 62);
  // With a controller leading, its layout instead of the keyboard's.
  if (w.padStyle) drawPadLayout(ctx, w);
  for (const b of keysButtons(w)) if (!w.padStyle || b.id === "keys:close") drawButton(ctx, w, b);
}

/** The first gate's tip card: its lines, height and top edge, or null when there is none. */
function tipBox(ctx: Ctx, w: World): { lines: string[]; h: number; y: number } | null {
  const tip = tutorialTip(w);
  if (!tip) return null;
  ctx.font = `${px(14)}px ${FONT}`;
  const lines = wrap(ctx, tip, 760);
  const h = 30 + lines.length * px(20);
  return { lines, h, y: VIEW_H - 150 - h };
}

/** Where the tip card starts, so the hint card can stand clear above it. */
function tipTop(ctx: Ctx, w: World): number | null {
  return w.mode === "gate" ? (tipBox(ctx, w)?.y ?? null) : null;
}

/** A new hunter's first gate: one plain tip at a time, under the notices. */
function drawTip(ctx: Ctx, w: World): void {
  const box = tipBox(ctx, w);
  if (!box) return;
  const { lines, h, y } = box;
  ctx.font = `${px(14)}px ${FONT}`;
  const x = VIEW_W / 2 - 400;
  panel(ctx, x, y, 800, h, GOLD);
  ctx.textAlign = "center";
  ctx.fillStyle = "#e6efff";
  lines.forEach((t, i) => ctx.fillText(t, VIEW_W / 2, y + 26 + i * px(20)));
}

function drawPause(ctx: Ctx, w: World): void {
  const p = PAUSE_PANEL;
  ctx.fillStyle = "rgba(4,6,11,0.78)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.shadowColor = BLUE;
  ctx.shadowBlur = 24;
  panel(ctx, p.x, p.y, p.w, p.h);
  ctx.shadowBlur = 0;
  ctx.textAlign = "center";
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText("PAUSED", VIEW_W / 2, p.y + 44);
  // Where the hunter is, so the choice to leave is an informed one.
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = MUTED;
  const d = w.dungeon;
  const where = w.training ? `TRAINING GROUND   ·   dummies rank ${w.training.rank}` : d ? `RANK ${w.rank} GATE   ·   room ${d.rooms.filter((r) => r.cleared).length + 1} of ${d.rooms.length}` : `RANK ${w.rank} GATE`;
  ctx.fillText(fit(ctx, `${where}   ·   level ${w.player.prog.level}`, p.w - 80), VIEW_W / 2, p.y + 68);
  for (const b of pauseButtons(w)) drawButton(ctx, w, b);
  // The keyboard's pick carries a pointer, so it reads without the colour.
  const focus = pauseButtons(w).find((b) => b.id.startsWith("pause:") && b.on);
  if (focus) {
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(focus.rect.x - 18, focus.rect.y + focus.rect.h / 2 - 6);
    ctx.lineTo(focus.rect.x - 8, focus.rect.y + focus.rect.h / 2);
    ctx.lineTo(focus.rect.x - 18, focus.rect.y + focus.rect.h / 2 + 6);
    ctx.closePath();
    ctx.fill();
  }
  const ps = PAUSE_SETTINGS;
  ctx.strokeStyle = "rgba(58,160,255,0.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x + 30, ps.top - 40.5);
  ctx.lineTo(p.x + p.w - 30, ps.top - 40.5);
  ctx.stroke();
  heading(ctx, "SOUND AND PICTURE", ps.a.labelX, ps.top - 14, ps.b.labelX - ps.a.labelX - 20);
  heading(ctx, "HELP AND ACCESS", ps.b.labelX, ps.top - 14, p.x + p.w - ps.b.labelX - 30);
  ctx.textAlign = "center";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(w.training ? "Nothing in the training ground is earned, lost or saved." : "A saved gate resumes from the start of the current room.", VIEW_W / 2, p.y + p.h - 30);
  // The heat in force, in full (two lines at most): the gate's own chip shows only the total.
  const heat = w.mode === "gate" ? heatLine(w) : null;
  if (heat) {
    ctx.fillStyle = "#ff8a3c";
    const lines = wrap(ctx, heat, p.w - 80);
    const shown = lines.length > 2 ? [lines[0], fit(ctx, lines.slice(1).join(" "), p.w - 80)] : lines;
    shown.forEach((l, i) => ctx.fillText(l, VIEW_W / 2, p.y + p.h - 44 - (shown.length - 1 - i) * 14));
  }
  ctx.fillText(padSays(w, "UP / DOWN  choose   ·   ENTER  select   ·   ESC  resume", "D-PAD  choose   ·   {A}  select   ·   {B}  resume"), VIEW_W / 2, p.y + p.h - 16);
}

/** The build's version, shown small on the title screen. */
const VERSION_LABEL = `v${version}`;

function drawTitle(ctx: Ctx, w: World): void {
  ctx.fillStyle = "rgba(4,6,11,0.82)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = "center";
  ctx.font = `bold 58px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.shadowColor = BLUE;
  ctx.shadowBlur = 36;
  ctx.fillText(GAME_NAME, VIEW_W / 2, 250);
  ctx.shadowBlur = 0;
  // A thin rule between the name and the line under it.
  ctx.fillStyle = "rgba(94,230,255,0.4)";
  ctx.fillRect(VIEW_W / 2 - 160, 276, 320, 1);
  ctx.font = `14px ${FONT}`;
  ctx.fillStyle = TEXT2;
  ctx.fillText("Your name has been entered in the Ledger.", VIEW_W / 2, 306);

  // The one button always has the keyboard's focus: Enter presses it.
  const r = titleButton();
  const hover = pointIn(r, mouse.x, mouse.y);
  const fresh = !w.profile.introSeen;
  const glow = calm ? 0.6 : 0.6 + 0.25 * Math.sin(performance.now() / 500);
  ctx.fillStyle = hover ? "rgba(255,216,74,0.2)" : "rgba(255,216,74,0.08)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = `rgba(255,216,74,${hover ? 1 : glow})`;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  corners(ctx, r.x - 4, r.y - 4, r.w + 8, r.h + 8, GOLD);
  ctx.font = `bold 18px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText(fresh ? "NEW GAME" : "CONTINUE", r.x + r.w / 2 - 22, r.y + 33);
  keycap(ctx, glyph(w, "A") ?? "ENTER", r.x + r.w - 62, r.y + 32, GOLD);

  if (!fresh) {
    // Who is waiting: rank, level and class, then where and with what.
    const pr = w.profile;
    const cx = VIEW_W / 2;
    const top = r.y + r.h + 22;
    panel(ctx, cx - 230, top, 460, 70);
    ctx.textAlign = "center";
    ctx.font = `bold 15px ${FONT}`;
    ctx.fillStyle = RANK_CSS[pr.hunterRank];
    const cls = pr.classUnlocked ? CLASSES[pr.cls].name.toUpperCase() : "HUNTER";
    const title = TITLES.find((t) => t.id === pr.title);
    ctx.fillText(fit(ctx, `RANK ${pr.hunterRank} ${cls}   ·   LEVEL ${w.player.prog.level}${pr.cycle > 0 ? `   ·   NG+ ${pr.cycle}` : ""}`, 430), cx, top + 27);
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = MUTED;
    const where = w.afterTitle === "gate" && w.dungeon ? `Rank ${w.rank} gate in progress` : "In the city of Veyra";
    ctx.fillText(fit(ctx, `${title ? `"${title.name}"   ·   ` : ""}${pr.gold.toLocaleString("en-US")} gold   ·   ${where}`, 430), cx, top + 50);
  }
  ctx.textAlign = "center";
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(padSays(w, "ENTER or click to play   ·   close the tab to quit: progress is saved", "{A} to play   ·   close the tab to quit: progress is saved"), VIEW_W / 2, VIEW_H - 40);
  ctx.textAlign = "right";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = DIM;
  ctx.fillText(VERSION_LABEL, VIEW_W - 20, VIEW_H - 16);
}

function drawEnd(ctx: Ctx, w: World): void {
  const dead = w.mode === "dead";
  const lines = w.run.summary;
  const h = 170 + lines.length * 24;
  const top = VIEW_H / 2 - h / 2;
  ctx.fillStyle = "rgba(4,6,11,0.72)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 260, top, 520, h, dead ? "#ff5a60" : BLUE);
  ctx.textAlign = "center";
  ctx.fillStyle = dead ? "#ff5a60" : GOLD;
  ctx.font = `bold 34px ${FONT}`;
  const heading = dead
    ? "YOU DIED"
    : w.run.retreated
      ? "RETURNED"
      : w.gateKind === "penalty"
        ? "PENALTY SERVED"
        : w.gateKind === "key"
          ? "DUNGEON CLEARED"
          : w.gateKind === "rite"
            ? "RITE COMPLETE"
            : w.gateKind === "break"
              ? "BREAK CONTAINED"
              : w.rushWeekly
                ? "WEEKLY RUSH CLEARED"
                : "GATE CLEARED";
  ctx.fillText(heading, VIEW_W / 2, top + 58);
  ctx.fillStyle = TEXT2;
  ctx.font = `13px ${FONT}`;
  ctx.fillText(`${endPlace(w)}   ·   level ${w.player.prog.level}`, VIEW_W / 2, top + 86);
  ctx.font = `15px ${FONT}`;
  lines.forEach((t, i) => {
    ctx.fillStyle = dead ? "#ffb0b4" : TEXT;
    ctx.fillText(fit(ctx, t, 520 - PAD * 2), VIEW_W / 2, top + 122 + i * 24);
  });
  ctx.fillStyle = MUTED;
  ctx.font = `13px ${FONT}`;
  ctx.fillText(padSays(w, "Press Enter to return to Veyra", "Press {A} to return to Veyra"), VIEW_W / 2, top + h - 24);
}

/** Where the run ended, by name: the margin and the trials are not "Rank S gates". */
function endPlace(w: World): string {
  const named: Partial<Record<GateKind, string>> = {
    margin: "The Margin",
    tower: `Tower, floor ${w.towerFloor}`,
    clock: `Time trial, floor ${w.towerFloor}`,
    rush: w.rushWeekly ? "Weekly rush" : "Boss rush",
    key: `Rank ${w.rank} key dungeon`,
    penalty: "Penalty zone",
    rite: "The rite",
    break: `Rank ${w.rank} gate break`,
  };
  return named[w.gateKind] ?? `Rank ${w.rank}${w.sealed ? " sealed" : ""} gate`;
}

/**
 * The help line under the skill bar. Only what is shown nowhere else: the
 * skill bar, the purse and the prompts in the room already name their keys.
 */
function drawHelp(ctx: Ctx, w: World): void {
  const k = (action: string) => promptKey(w, action);
  const move = w.padStyle ? "LS" : ["KeyW", "KeyA", "KeyS", "KeyD"].map(k).join("");
  const parts = [`${move} move`, `${k("Mouse0")} attack`, `${k("Space")} dash`];
  if (isCaller(w.profile)) parts.push(`${k("KeyJ")} ${ORDER_TEXT[w.armyOrder].toLowerCase()}`);
  parts.push(w.padStyle ? `${k("Tab")} status` : `${k("KeyC")} status`, padSays(w, "ESC pause and keys", "{Start} pause"));
  ctx.textAlign = "center";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = "rgba(159,200,255,0.6)";
  ctx.fillText(parts.join("   ·   "), VIEW_W / 2, VIEW_H - 8);
}

/** Width of the quest tracker, right-aligned under the map. */
const TRACKER_W = 270;

/**
 * The quest tracker, top right under the map: the main quest's next step
 * and up to two bounties, each with a bar. Only while walking or fighting;
 * the open board has the Quests tab instead.
 */
function drawTracker(ctx: Ctx, w: World, top: number): void {
  const entries = trackerEntries(w.profile);
  if (entries.length === 0) return;
  const rowH = px(44);
  const h = 8 + entries.length * rowH;
  const x = VIEW_W - 20 - TRACKER_W;
  const y = top;
  panel(ctx, x, y, TRACKER_W, h);
  entries.forEach((e, i) => {
    const ey = y + 6 + i * rowH;
    const done = e.have >= e.goal;
    const color = e.kind === "main" ? GOLD : done ? "#6dff9c" : TEXT;
    ctx.textAlign = "left";
    ctx.font = `bold ${px(10)}px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(fit(ctx, e.head, TRACKER_W - PAD * 2 - 60), x + PAD, ey + px(12));
    ctx.textAlign = "right";
    ctx.fillStyle = done ? "#6dff9c" : TEXT2;
    ctx.fillText(done && e.kind === "bounty" ? "CLAIM" : e.count, x + TRACKER_W - PAD, ey + px(12));
    ctx.textAlign = "left";
    ctx.font = `${px(12)}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(fit(ctx, e.text, TRACKER_W - PAD * 2), x + PAD, ey + px(27));
    bar(ctx, x + PAD, ey + px(33), TRACKER_W - PAD * 2, 3, e.have / e.goal, e.kind === "main" ? GOLD : done ? "#6dff9c" : CYAN);
    if (i > 0) {
      ctx.fillStyle = "rgba(58,160,255,0.15)";
      ctx.fillRect(x + PAD, ey - 2, TRACKER_W - PAD * 2, 1);
    }
  });
}

/**
 * The one-time hint. In the field (a gate, the plaza) it is a card at the
 * bottom right, clear of the skill bar; over the board it is a strip under
 * the purse, so no row is hidden behind it.
 */
function drawHint(ctx: Ctx, w: World, overBoard: boolean): void {
  const hint = w.hint;
  if (!hint || w.cutscene || w.dialogue || w.menu !== "none" || w.mode === "title") return;
  const a = clamp01(Math.min(hint.t * 1.5, (HINT_TIME - hint.t) * 4));
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = `${px(12)}px ${FONT}`;
  if (overBoard) {
    // Wide and small, so a hint is one line between the purse and the tabs at the usual text size.
    const bw = 1240;
    const x = VIEW_W / 2 - bw / 2;
    ctx.font = `${px(11)}px ${FONT}`;
    // One line, cut short if it must, so it never reaches the sections under it.
    const lines = [fit(ctx, hint.text, bw - 90)];
    const h = 22;
    panel(ctx, x, 142, bw, h, CYAN);
    ctx.textAlign = "left";
    ctx.font = `bold ${px(11)}px ${FONT}`;
    ctx.fillStyle = CYAN;
    ctx.fillText("HINT", x + PAD, 157);
    ctx.font = `${px(11)}px ${FONT}`;
    ctx.fillStyle = TEXT;
    lines.forEach((t) => ctx.fillText(t, x + 70, 157));
    ctx.restore();
    return;
  }
  const cw = 320;
  const lines = wrap(ctx, hint.text, cw - PAD * 2).slice(0, 6);
  const h = px(30) + lines.length * px(16) + 8;
  const x = VIEW_W - 20 - cw;
  // Above the skill bar, and above the first gate's tip card when that is up.
  const tip = tipTop(ctx, w);
  const y = Math.min(SKILL_BAR_Y - 34, tip === null ? Infinity : tip - 10) - h;
  panel(ctx, x, y, cw, h, CYAN);
  ctx.textAlign = "left";
  ctx.font = `bold ${px(11)}px ${FONT}`;
  ctx.fillStyle = CYAN;
  ctx.fillText("HINT", x + PAD, y + px(18));
  // How long it stays, as a thin line under the heading.
  ctx.fillStyle = "rgba(94,230,255,0.35)";
  ctx.fillRect(x + PAD + 44, y + px(14), (cw - PAD * 2 - 44) * clamp01(hint.t / HINT_TIME), 1);
  ctx.font = `${px(12)}px ${FONT}`;
  ctx.fillStyle = TEXT;
  lines.forEach((t, i) => ctx.fillText(t, x + PAD, y + px(36) + i * px(16)));
  ctx.restore();
}

const BETTER = "#6dff9c";
const WORSE = "#ff6a7a";

/**
 * The item card on the shop and gear tabs: the pointed-at item's numbers,
 * each with its change against the worn item of that slot in green or red,
 * and the perks it would bring and take away.
 */
function drawCompare(ctx: Ctx, w: World): boolean {
  if (!boardShowing(w) || w.dialogue) return false;
  const owned = hoveredItem(w, mouse.x, mouse.y);
  if (!owned) return false;
  // On the Equipment page, against what is in the slot picked on the figure.
  const c = compareItem(w.profile, owned, w.tab === "gear" ? w.dollSlot : undefined);
  const def = itemDef(owned);
  if (!c || !def) return false;
  // Wider with the Text Size setting, so numbers on the right are never cut short.
  const cw = Math.round(330 * Math.max(1, textScale));
  const rightW = Math.round(150 * Math.max(1, textScale));
  const lh = px(16);
  const lines: { text: string; right?: string; color: string; rightColor?: string; font: string }[] = [];
  const head = `bold ${px(14)}px ${FONT}`;
  const body = `${px(12)}px ${FONT}`;
  const small = `${px(11)}px ${FONT}`;
  lines.push({ text: itemName(owned), color: RARITY_CSS[def.rarity], font: head });
  lines.push({ text: `${def.unique ? "UNIQUE" : def.rarity.toUpperCase()}  ${(def.weapon ? WEAPONS[def.weapon].name : def.slot).toUpperCase()}`, color: MUTED, font: small });
  lines.push({
    text: c.isWorn ? "Worn now" : c.worn ? `vs ${itemName(c.worn)}` : "Nothing worn in this slot",
    color: c.isWorn ? GOLD : TEXT2,
    font: small,
  });
  for (const r of c.rows) {
    lines.push({ text: r.label, right: `${r.value}${r.delta ? `   ${r.delta}` : ""}`, color: TEXT2, rightColor: r.better === null ? TEXT : r.better ? BETTER : WORSE, font: body });
  }
  // A perk's line wraps onto a second rather than losing its end.
  ctx.font = small;
  const perk = (text: string, color: string) => {
    for (const t of wrap(ctx, text, cw - PAD * 2)) lines.push({ text: t, color, font: small });
  };
  for (const p of c.gained) perk(`+ ${PERKS[p].name}: ${PERKS[p].about}`, c.worn || !c.isWorn ? BETTER : TEXT);
  for (const p of c.kept) perk(`= ${PERKS[p].name}: ${PERKS[p].about}`, TEXT);
  for (const p of c.lost) perk(`- ${PERKS[p].name}: ${PERKS[p].about}`, WORSE);
  const ch = PAD + lines.length * lh + 8;
  const x = Math.min(VIEW_W - cw - 8, mouse.x + 18);
  const y = Math.max(8, Math.min(VIEW_H - ch - 8, mouse.y + 18));
  panel(ctx, x, y, cw, ch, RARITY_CSS[def.rarity]);
  lines.forEach((l, i) => {
    const ly = y + PAD + px(10) + i * lh;
    ctx.font = l.font;
    ctx.textAlign = "left";
    ctx.fillStyle = l.color;
    const room = cw - PAD * 2 - (l.right ? rightW : 0);
    ctx.fillText(fit(ctx, l.text, room), x + PAD, ly);
    if (l.right) {
      ctx.textAlign = "right";
      ctx.fillStyle = l.rightColor ?? TEXT;
      ctx.fillText(fit(ctx, l.right, rightW), x + cw - PAD, ly);
    }
  });
  return true;
}

/** The black that the screen comes up out of after crossing between town and gate. */
function drawFade(ctx: Ctx): void {
  if (shown.fade <= 0) return;
  // Eased, so the picture is mostly back before the black is fully gone.
  ctx.fillStyle = `rgba(2,3,8,${shown.fade * shown.fade})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

export function drawHud(ctx: Ctx, w: World, mouseX: number, mouseY: number, project: Project): void {
  mouse.x = mouseX;
  mouse.y = mouseY;
  textScale = w.settings.textSize;
  calm = w.settings.reduceFlash;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  updateShown(w);

  if (w.mode === "title") {
    drawTitle(ctx, w);
    drawPadFocus(ctx, w);
    return drawFade(ctx);
  }
  if (w.cutscene) return drawCutscene(ctx, w);
  if (w.practice && w.mode === "gate") return drawShowcase(ctx, w, project);

  // Walking the plaza: the town's own overlay instead of the board.
  const plaza = w.mode === "select" && !!w.town && !w.town.boardOpen;
  if (plaza) {
    const mapBottom = drawTownHud(ctx, w, project);
    drawVitals(ctx, w);
    drawTracker(ctx, w, mapBottom + 10);
  } else if (w.mode === "select") {
    drawHub(ctx, w);
    drawVitals(ctx, w);
  } else {
    // Darkness at the edges of every gate: the light does not reach far.
    const gloom = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.98);
    gloom.addColorStop(0, "rgba(2,3,8,0)");
    gloom.addColorStop(1, "rgba(2,3,8,0.62)");
    ctx.fillStyle = gloom;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawDarkness(ctx, w, project);
    drawWorldLabels(ctx, w, project);
    drawGateNames(ctx, w, project);
    drawVitals(ctx, w);
    drawAilments(ctx, w);
    drawPurse(ctx, w);
    drawSkills(ctx, w);
    if (w.training) drawTraining(ctx, w);
    else drawTracker(ctx, w, drawMinimap(ctx, w) + 10);
    drawBossBar(ctx, w);
    drawAlerts(ctx, w);
    drawGateVariety(ctx, w, project, Math.max(74, alertsBottom));
    drawTip(ctx, w);
    drawHelp(ctx, w);
  }
  // The end-of-gate panel says what matters; a notice left over from the last room would show through it.
  if (w.mode !== "dead" && w.mode !== "cleared") drawNotices(ctx, w);
  drawHint(ctx, w, w.mode === "select" && !plaza);
  drawGateTip(ctx, w, mouseX, mouseY);
  if (w.sting && !w.cutscene) drawSting(ctx, w);
  if (w.menu === "status") drawStatus(ctx, w);
  if (w.menu === "pause") drawPause(ctx, w);
  if (w.menu === "keys") drawKeys(ctx, w);
  if (w.mode === "dead" || w.mode === "cleared") drawEnd(ctx, w);
  if (w.mode === "select" && w.menu === "none") drawDialogue(ctx, w);
  drawPadFocus(ctx, w);
  drawFade(ctx);
}
