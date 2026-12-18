/**
 * The overlay's controller parts: the frame round the button a pad is on,
 * LB/RB marks beside the tab row, the pad layout in the controls window,
 * and prompts that name pad buttons instead of keys while a pad leads.
 * Drawing only. hud.ts's kit is used only inside functions: the two load
 * in a cycle.
 */
import type { PadButton } from "../engine/input";
import { menuButtons, focusRect } from "../game/focus";
import { GLYPHS, PAD_LAYOUT, PAD_MENU_HELP, stickName } from "../game/pad";
import { KEYS_PANEL } from "../game/ui";
import type { World } from "../game/state";
import { corners, FONT, GOLD, keycap, MUTED, TEXT, TEXT2, fit, type Ctx } from "./hud";

/**
 * The keyboard's words, or with a pad leading the pad's: `{A}`, `{B}`,
 * `{Start}` and the like in `pad` become that pad's button names.
 */
export function padSays(w: World, keys: string, pad: string): string {
  const style = w.padStyle;
  if (!style) return keys;
  return pad.replace(/\{([A-Za-z0-9+]+)\}/g, (all, b: string) => (b in GLYPHS[style] ? GLYPHS[style][b as PadButton] : all));
}

/** The frame round the focused button, and LB/RB beside the board's tabs. */
export function drawPadFocus(ctx: Ctx, w: World): void {
  if (!w.padStyle) return;
  const r = focusRect(w);
  if (!r) return;
  ctx.save();
  // A slow breath, held still for players who asked for less movement.
  const a = w.settings.reduceFlash ? 0.9 : 0.75 + 0.25 * Math.sin(Date.now() / 260);
  ctx.globalAlpha = a;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(r.x - 3.5, r.y - 3.5, r.w + 7, r.h + 7);
  corners(ctx, r.x - 7, r.y - 7, r.w + 14, r.h + 14, GOLD);
  ctx.restore();

  const tabs = menuButtons(w).filter((b) => b.tab);
  if (tabs.length < 2) return;
  const first = tabs[0].rect;
  const last = tabs[tabs.length - 1].rect;
  const g = GLYPHS[w.padStyle];
  const base = first.y + first.h / 2 + 4;
  ctx.font = `bold 10px ${FONT}`;
  const lw = Math.max(16, ctx.measureText(g.LB).width + 8);
  keycap(ctx, g.LB, Math.max(2, first.x - lw - 6), base, TEXT2);
  keycap(ctx, g.RB, Math.min(1280 - 30, last.x + last.w + 6), base, TEXT2);
}

/** The controls window with a pad leading: what each button does, in two columns. */
export function drawPadLayout(ctx: Ctx, w: World): void {
  const style = w.padStyle;
  if (!style) return;
  const p = KEYS_PANEL;
  const half = Math.ceil(PAD_LAYOUT.length / 2);
  const rowH = 34;
  const top = p.y + 104;
  PAD_LAYOUT.forEach(([b, name], i) => {
    const col = i < half ? 0 : 1;
    const x = p.x + 50 + col * 360;
    const y = top + (i % half) * rowH;
    const label = b === "LS" || b === "RS" ? stickName(style, b) : GLYPHS[style][b];
    const kw = keycap(ctx, label, x, y, GOLD);
    ctx.textAlign = "left";
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = TEXT;
    ctx.fillText(fit(ctx, name.toUpperCase(), 300 - kw), x + kw + 12, y);
  });
  ctx.textAlign = "center";
  ctx.font = `11px ${FONT}`;
  ctx.fillStyle = MUTED;
  const g = GLYPHS[style];
  const help = PAD_MENU_HELP.map((line) => line.replace(/\bA\b/, g.A).replace(/\bB\b/, g.B).replace(/\bX\b/, g.X).replace(/\bY\b/, g.Y).replace("LB/RB", `${g.LB}/${g.RB}`).replace("LT/RT", `${g.LT}/${g.RT}`).replace(/\bRB\b/, g.RB));
  help.forEach((line, i) => ctx.fillText(fit(ctx, line, p.w - 60), p.x + p.w / 2, top + half * rowH + 10 + i * 18));
}
