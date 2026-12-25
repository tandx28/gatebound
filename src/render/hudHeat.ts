import { HEAT_TUNE, RANK_IDS, VIEW_H, VIEW_W } from "../game/config";
import { AFFIXES, eliteName } from "../game/affixes";
import { encounterPrompt, escapePoint } from "../game/encounters";
import { clock, HEATS, heatReward, heatTotal, PACTS } from "../game/heat";
import { promptKey } from "../game/pad";
import type { World } from "../game/state";
import { HEAT_PANEL } from "../game/ui";

/**
 * The HUD's part of gate variety: the heat picker's summary on the Gates
 * tab, and in a gate the darkness of Lightless, the names over elites and
 * encounter figures, the E prompt at an altar, cart or chest, and the
 * timers of the Daily Rift, a vault and a fleeing thief. Drawing only.
 */

type Ctx = CanvasRenderingContext2D;
type Project = (x: number, y: number, height?: number) => { x: number; y: number };

const FONT = '"SF Mono", Menlo, Consolas, monospace';
const GOLD = "#ffd84a";
const TEXT2 = "#9fc8ff";
const MUTED = "#7a96c4";
const HEAT_RED = "#ff8a3c";

/** Text cut to a width with an ellipsis. */
function fit(ctx: Ctx, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

/** The encounter prompt's room: between the status panel and the tracker. */
const PROMPT_LEFT = 310;
const PROMPT_RIGHT = 980;
const PROMPT_W = 460;

/** Words laid into at most two lines of `max` pixels; the second is cut by `fit` if still too long. */
function wrapLines(ctx: Ctx, text: string, max: number): string[] {
  if (ctx.measureText(text).width <= max) return [text];
  const words = text.split(" ");
  let first = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (ctx.measureText(next).width > max && first) break;
    first = next;
  }
  return [first, words.slice(i).join(" ")];
}

function outlined(ctx: Ctx, text: string, x: number, y: number, color: string): void {
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(4,6,11,0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/**
 * The heat picker's window, drawn under its own buttons: a heading with the
 * total and its reward, and the best heat cleared at each rank. `panel` is
 * hud.ts's window, handed in so the picker matches every other window.
 */
export function drawHeatPanel(ctx: Ctx, w: World, panel: (ctx: Ctx, x: number, y: number, w: number, h: number) => void): void {
  if (!w.heatOpen || w.tab !== "gates") return;
  const pr = w.profile;
  const p = HEAT_PANEL;
  ctx.fillStyle = "rgba(4,6,11,0.55)";
  ctx.fillRect(0, p.y - 6, VIEW_W, p.h + 12);
  panel(ctx, p.x, p.y, p.w, p.h);
  const heat = heatTotal(pr.heatPick);
  ctx.textAlign = "left";
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillStyle = heat > 0 ? HEAT_RED : MUTED;
  ctx.fillText(`HEAT ${heat}`, p.x + 24, p.y + 30);
  ctx.font = `12px ${FONT}`;
  ctx.fillStyle = TEXT2;
  const best = RANK_IDS.filter((r) => (pr.records.heat[r] ?? 0) > 0).map((r) => `${r} ${pr.records.heat[r]}`).join(", ");
  const head = heat > 0 ? `experience and gold +${Math.round(heatReward(pr.heatPick) * 100)}%` : "harder gates that pay more: add any you like";
  ctx.fillText(fit(ctx, `${head}   ·   best cleared: ${best || "none yet"}`, p.w - 140), p.x + 110, p.y + 30);
  ctx.fillStyle = "rgba(58,160,255,0.18)";
  ctx.fillRect(p.x + 24, p.y + 44, p.w - 48, 1);
}

/** The heat in force, as one line: "HEAT 18: claws, quickened". For the chip's tooltip and the pause menu. */
export function heatLine(w: World): string | null {
  if (w.heat.length === 0) return null;
  return `HEAT ${heatTotal(w.heat)}: ${w.heat.map((h) => HEATS[h].name.toLowerCase()).join(", ")}`;
}

/** Lightless: only a circle round the hunter is lit. Drawn under the labels, so numbers still read. */
export function drawDarkness(ctx: Ctx, w: World, project: Project): void {
  if (!w.heat.includes("dark") || w.mode !== "gate") return;
  const s = project(w.player.x, w.player.y, 20);
  const r = HEAT_TUNE.darkRadius;
  const g = ctx.createRadialGradient(s.x, s.y, r * 0.45, s.x, s.y, r);
  g.addColorStop(0, "rgba(1,2,5,0)");
  g.addColorStop(1, "rgba(1,2,5,0.96)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

/** Names are not written above this line: the boss bar and trial headers live there. */
const NAME_TOP = 104;

/**
 * Names over elites, the encounter's figures and the training dummies, in
 * their affixes' colours. Drawn before the HUD's panels, so a figure walking
 * under a panel does not write its name over it.
 */
export function drawGateNames(ctx: Ctx, w: World, project: Project): void {
  if (w.mode !== "gate" || w.practice) return;
  ctx.textAlign = "center";
  // Names already written this frame, so two figures side by side stack their names instead of writing one over the other.
  const placed: { x: number; y: number; w: number }[] = [];
  for (const e of w.enemies) {
    const name = e.label ?? eliteName(e);
    if (!name || e.state === "vanish") continue;
    const s = project(e.x, e.y, e.radius * 2 + 44);
    // The boss bar and the trial's header line own the top of the screen; a name there would sit under them.
    if (s.y < NAME_TOP) continue;
    ctx.font = `bold ${e.label ? 13 : 11}px ${FONT}`;
    const width = ctx.measureText(name).width;
    let y = s.y;
    for (let tries = 0; tries < 4 && placed.some((o) => Math.abs(o.x - s.x) < (o.w + width) / 2 + 4 && Math.abs(o.y - y) < 14); tries++) y -= 14;
    placed.push({ x: s.x, y, w: width });
    const color = e.role === "thief" ? GOLD : e.role === "rival" ? "#c58bff" : e.role === "mimic" ? "#ff5a60" : e.affixes.length > 0 ? AFFIXES[e.affixes[0]].color : TEXT2;
    outlined(ctx, name, s.x, y, color);
    if (e.ward > 0) {
      ctx.font = `10px ${FONT}`;
      outlined(ctx, `ward ${Math.ceil(e.ward)}`, s.x, y + 12, AFFIXES.shielded.color);
    }
  }
}

/** Names, prompts and timers. `top` is the first free line under the other banners. */
export function drawGateVariety(ctx: Ctx, w: World, project: Project, top: number): void {
  if (w.mode !== "gate" || w.practice) return;
  ctx.textAlign = "center";
  // The thief's way out.
  const out = escapePoint(w);
  if (out) {
    const s = project(out.x, out.y, 30);
    ctx.font = `bold 11px ${FONT}`;
    outlined(ctx, "ESCAPE", s.x, s.y, GOLD);
  }
  // E at an altar, a cart or a chest.
  const prompt = encounterPrompt(w);
  if (prompt) {
    const s = project(prompt.x, prompt.y, 70);
    ctx.font = `bold ${prompt.near ? 13 : 11}px ${FONT}`;
    const text = prompt.near ? `[${promptKey(w, "KeyE")}] ${prompt.text}` : prompt.text;
    // Two lines at most, kept between the status panel (left) and the tracker
    // (right): one long line ran under the tracker and lost its end.
    const lines = wrapLines(ctx, text, PROMPT_W);
    const half = Math.min(PROMPT_W, Math.max(...lines.map((l) => ctx.measureText(l).width))) / 2;
    const x = Math.min(PROMPT_RIGHT - half, Math.max(PROMPT_LEFT + half, s.x));
    lines.forEach((l, i) => outlined(ctx, fit(ctx, l, PROMPT_W), x, s.y - (lines.length - 1 - i) * 17, prompt.near ? GOLD : TEXT2));
  }

  // Timers, one line each under the other banners.
  const lines: [string, string][] = [];
  if (w.rift) lines.push([`DAILY RIFT   ·   ${clock(w.rift.time)}${w.profile.records.rift > 0 ? `   ·   best ${clock(w.profile.records.rift)}` : ""}`, GOLD]);
  const enc = w.encounter;
  if (enc && enc.roomId === w.roomId && enc.kind === "vault" && enc.stage === "hold") lines.push([enc.t > 0 ? `SEALED VAULT   ·   hold ${Math.ceil(enc.t)} s` : "SEALED VAULT   ·   clear the room", GOLD]);
  if (enc && enc.roomId === w.roomId && enc.stage === "active") {
    const thief = w.enemies.find((e) => e.role === "thief");
    if (thief) lines.push([thief.state === "escape" ? "THE THIEF RUNS FOR THE DOOR" : `LEDGER THIEF   ·   escapes in ${Math.max(0, Math.ceil(thief.cd))} s`, GOLD]);
    if (enc.kind === "collapse") lines.push(["THE FLOOR IS GIVING WAY   ·   keep off the cracks", "#ff5a60"]);
  }
  ctx.font = `bold 14px ${FONT}`;
  lines.forEach(([text, color], i) => outlined(ctx, text, VIEW_W / 2, top + 18 + i * 20, color));

  drawGateChips(ctx, w);
}

/** Where the gate's chips stand: a column at the bottom right, clear of the skill bar (which ends at x 950 with every slot open). */
export const CHIPS = { right: VIEW_W - 20, bottom: VIEW_H - 22, h: 18, gap: 4, maxW: 280 };

/** The chips for this gate, in order from the bottom up. */
function gateChips(w: World): { text: string; color: string; tip?: string }[] {
  const chips: { text: string; color: string; tip?: string }[] = [];
  if (w.profile.nightmare) chips.push({ text: "NIGHTMARE", color: "#b58ae0" });
  if (w.sealed) chips.push({ text: "SEALED  ·  NO RETREAT", color: "#ff5a6a" });
  const line = heatLine(w);
  if (line) chips.push({ text: `HEAT ${heatTotal(w.heat)}`, color: HEAT_RED, tip: line });
  const pact = w.encounter?.pact;
  if (pact) chips.push({ text: PACTS[pact].name.toUpperCase(), color: HEAT_RED });
  return chips;
}

/** Each chip's box, measured in its font. */
function chipBoxes(ctx: Ctx, w: World): { text: string; color: string; tip?: string; x: number; y: number; w: number }[] {
  ctx.font = `bold 11px ${FONT}`;
  return gateChips(w).map((c, i) => {
    const text = fit(ctx, c.text, CHIPS.maxW - 16);
    const cw = ctx.measureText(text).width + 16;
    return { ...c, text, x: CHIPS.right - cw, y: CHIPS.bottom - (i + 1) * CHIPS.h - i * CHIPS.gap, w: cw };
  });
}

/**
 * What is in force in this gate, as small chips stacked up from the bottom
 * right: Nightmare, a sealed gate, the heat total and an altar's pact. The
 * heat's list shows when the cursor is over its chip (drawGateTip, drawn last
 * so it sits over everything as a tooltip) and in the pause menu.
 */
function drawGateChips(ctx: Ctx, w: World): void {
  for (const c of chipBoxes(ctx, w)) {
    ctx.fillStyle = "rgba(4,8,18,0.72)";
    ctx.fillRect(c.x, c.y, c.w, CHIPS.h);
    ctx.strokeStyle = c.color;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.strokeRect(c.x + 0.5, c.y + 0.5, c.w - 1, CHIPS.h - 1);
    ctx.globalAlpha = 1;
    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = "left";
    ctx.fillStyle = c.color;
    ctx.fillText(c.text, c.x + 8, c.y + 13);
  }
}

/** The heat's whole list, over everything, while the cursor is on its chip. */
export function drawGateTip(ctx: Ctx, w: World, mx: number, my: number): void {
  if (w.mode !== "gate" || w.practice || w.menu !== "none") return;
  const boxes = chipBoxes(ctx, w);
  const hit = boxes.find((c) => c.tip && mx >= c.x && mx <= c.x + c.w && my >= c.y && my <= c.y + CHIPS.h);
  if (!hit?.tip) return;
  const top = CHIPS.bottom - boxes.length * (CHIPS.h + CHIPS.gap);
  ctx.font = `12px ${FONT}`;
  const lines: string[] = [];
  let cur = "";
  for (const word of hit.tip.split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > CHIPS.maxW - 20) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  const bh = 10 + lines.length * 16;
  ctx.fillStyle = "rgba(4,8,18,0.95)";
  ctx.fillRect(CHIPS.right - CHIPS.maxW, top - bh - 4, CHIPS.maxW, bh);
  ctx.textAlign = "left";
  ctx.fillStyle = TEXT2;
  lines.forEach((l, i) => ctx.fillText(l, CHIPS.right - CHIPS.maxW + 10, top - bh - 4 + 18 + i * 16));
}
