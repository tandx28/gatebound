import { HEAT_TUNE, RANK_IDS, VIEW_H, VIEW_W } from "../game/config";
import { AFFIXES, eliteName } from "../game/affixes";
import { encounterPrompt, escapePoint } from "../game/encounters";
import { clock, HEATS, heatReward, heatTotal, PACTS, type HeatId } from "../game/heat";
import { boundKey, keyName } from "../game/profile";
import type { World } from "../game/state";
import { heatButtons, HEAT_ROW, pointIn } from "../game/ui";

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

function outlined(ctx: Ctx, text: string, x: number, y: number, color: string): void {
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(4,6,11,0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Over the heat toggles: the total and its reward, or what the toggle under the cursor does. */
export function drawHeatPanel(ctx: Ctx, w: World, mx: number, my: number): void {
  const pr = w.profile;
  const y = HEAT_ROW.y - 8;
  ctx.textAlign = "left";
  ctx.font = `bold 12px ${FONT}`;
  const hover = heatButtons(w).find((b) => pointIn(b.rect, mx, my) && b.id !== "heat:clear");
  if (hover) {
    const def = HEATS[hover.id.slice(5) as HeatId];
    ctx.fillStyle = GOLD;
    ctx.fillText(fit(ctx, `${def.name.toUpperCase()}   ·   heat ${def.heat}, rewards +${Math.round(def.reward * 100)}%   ·   ${def.about}`, VIEW_W - 120), 60, y);
    return;
  }
  const heat = heatTotal(pr.heatPick);
  const best = RANK_IDS.filter((r) => (pr.records.heat[r] ?? 0) > 0).map((r) => `${r} ${pr.records.heat[r]}`).join(", ");
  ctx.fillStyle = heat > 0 ? HEAT_RED : MUTED;
  const head = heat > 0 ? `HEAT ${heat}   ·   experience and gold +${Math.round(heatReward(pr.heatPick) * 100)}%` : "HEAT 0   ·   pick modifiers for a harder gate and a richer one";
  ctx.fillText(fit(ctx, `${head}   ·   best cleared: ${best || "none yet"}`, VIEW_W - 120), 60, y);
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

/** Names, prompts and timers. `top` is the first free line under the other banners. */
export function drawGateVariety(ctx: Ctx, w: World, project: Project, top: number): void {
  if (w.mode !== "gate" || w.practice) return;
  ctx.textAlign = "center";
  // Names over elites and the encounter's figures, in their affixes' colours.
  for (const e of w.enemies) {
    const name = e.label ?? eliteName(e);
    if (!name || e.state === "vanish") continue;
    const s = project(e.x, e.y, e.radius * 2 + 44);
    ctx.font = `bold ${e.label ? 13 : 11}px ${FONT}`;
    const color = e.role === "thief" ? GOLD : e.role === "rival" ? "#c58bff" : e.role === "mimic" ? "#ff5a60" : AFFIXES[e.affixes[0]].color;
    outlined(ctx, name, s.x, s.y, color);
    if (e.ward > 0) {
      ctx.font = `10px ${FONT}`;
      outlined(ctx, `ward ${Math.ceil(e.ward)}`, s.x, s.y + 12, AFFIXES.shielded.color);
    }
  }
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
    const text = prompt.near ? `[${keyName(boundKey(w, "KeyE"))}] ${prompt.text}` : prompt.text;
    outlined(ctx, fit(ctx, text, 620), s.x, s.y, prompt.near ? GOLD : TEXT2);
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

  // What is in force here, bottom right, above the other gate tags.
  const tags: string[] = [];
  if (w.heat.length > 0) tags.push(`HEAT ${heatTotal(w.heat)}: ${w.heat.map((h) => HEATS[h].short.toLowerCase()).join(", ")}`);
  if (enc?.pact) tags.push(PACTS[enc.pact].name.toUpperCase());
  ctx.textAlign = "right";
  ctx.font = `bold 11px ${FONT}`;
  tags.forEach((t, i) => outlined(ctx, fit(ctx, t, 520), VIEW_W - 20, VIEW_H - 76 - i * 15, HEAT_RED));
}
