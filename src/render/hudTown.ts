/**
 * The overlay while the hunter walks the plaza of Veyra (board closed): the
 * floating prompt at the door in reach, a map of the plaza, badges over
 * buildings with something new, and a line of keys at the bottom.
 * Drawing only; everything it shows is read from the world.
 */
import { VIEW_H, VIEW_W } from "../game/config";
import { BUILDINGS, PORTALS, TOWN, type BuildingId, type PortalId } from "../game/hub";
import { promptKey } from "../game/pad";
import { BUILDING_TAB, PORTAL_RULES, TALKERS, townBadges } from "../game/town";
import { sectionOf, SECTIONS, TAB_NAMES, type World } from "../game/state";
import { CYAN, DIM, FONT, GOLD, keycap, MUTED, PAD, panel, px, TEXT, TEXT2, fit, type Ctx, type Project } from "./hud";

/** One letter per building on the plaza map, so it reads without colour or labels. */
const GLYPH: Record<BuildingId, string> = {
  association: "A",
  smithy: "S",
  apothecary: "P",
  shrine: "L",
  echoyard: "E",
  archive: "N",
  lodge: "H",
  trophies: "T",
  merchant: "M",
};

/**
 * Each portal's colour on the map and its ring in the prompt. Written out,
 * not taken from hud.ts's names: this module loads before hud.ts finishes.
 */
const PORTAL_CSS: Record<PortalId, string> = { gate: "#ffd84a", rift: "#5ee6ff", tower: "#b070ff", trials: "#ff9a3c" };

/** What a portal leads to, under its name in the prompt. */
const PORTAL_SUB: Record<PortalId, string> = { gate: "choose a gate", rift: "today's rift", tower: "climb the tower", trials: "the trials" };

/** Plaza map size on screen: the plaza scaled down, with room for its heading. */
const MAP_SCALE = 0.09;
const MAP_W = Math.round(TOWN.w * MAP_SCALE);
const MAP_H = Math.round(TOWN.h * MAP_SCALE);

/** What is in reach: its name, a line under it, and the point the prompt floats over. */
function nearThing(id: BuildingId | PortalId): { name: string; sub: string; x: number; y: number; color: string } | null {
  const b = BUILDINGS.find((v) => v.id === id);
  if (b) {
    // The board section and page the door opens, as the board names them.
    const tab = BUILDING_TAB[b.id];
    const section = SECTIONS.find((s) => s.id === sectionOf(tab))!.name;
    const sub = section === TAB_NAMES[tab] ? section : `${section} · ${TAB_NAMES[tab]}`;
    return { name: b.name, sub: sub.toLowerCase(), x: b.door.x, y: b.door.y, color: GOLD };
  }
  const p = PORTALS.find((v) => v.id === id);
  if (p) return { name: p.name, sub: PORTAL_SUB[p.id], x: p.x, y: p.y, color: PORTAL_CSS[p.id] };
  return null;
}

/** Mara or Dov, when E would talk to them. */
function talker(who: "mara" | "dov"): { name: string; sub: string; x: number; y: number; color: string } | null {
  const t = TALKERS.find((v) => v.who === who);
  return t ? { name: who === "mara" ? "Mara Quill" : "Dov", sub: "talk", x: t.x, y: t.y, color: "#ffe9a0" } : null;
}

/** The floating "E · name" prompt over the door or portal in reach. */
function drawPrompt(ctx: Ctx, w: World, project: Project): void {
  const town = w.town;
  if (!town) return;
  const t = town.talk ? talker(town.talk) : town.near ? nearThing(town.near) : null;
  if (!t) return;
  const s = project(t.x, t.y, 120);
  const key = promptKey(w, "KeyE");
  ctx.font = `bold ${px(14)}px ${FONT}`;
  const nw = ctx.measureText(t.name).width;
  ctx.font = `${px(11)}px ${FONT}`;
  const sw = t.sub ? ctx.measureText(t.sub).width : 0;
  const bw = Math.min(360, Math.max(nw + 40, sw) + PAD * 2);
  const bh = t.sub ? px(44) : px(28);
  // Kept on screen and clear of the map and tracker column on the right, whatever the camera does.
  const x = Math.max(10, Math.min(VIEW_W - 310 - bw, s.x - bw / 2));
  const y = Math.max(10, Math.min(VIEW_H - bh - 120, s.y - bh));
  panel(ctx, x, y, bw, bh, t.color);
  keycap(ctx, key, x + PAD, y + px(19), t.color);
  ctx.textAlign = "left";
  ctx.font = `bold ${px(14)}px ${FONT}`;
  ctx.fillStyle = TEXT;
  ctx.fillText(fit(ctx, t.name, bw - PAD * 2 - 28), x + PAD + 26, y + px(19));
  if (t.sub) {
    ctx.font = `${px(11)}px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(fit(ctx, t.sub, bw - PAD * 2), x + PAD, y + px(36));
  }
  // A small notch pointing down at the door.
  ctx.fillStyle = t.color;
  ctx.beginPath();
  ctx.moveTo(s.x - 5, y + bh);
  ctx.lineTo(s.x + 5, y + bh);
  ctx.lineTo(s.x, y + bh + 6);
  ctx.closePath();
  ctx.fill();
}

/** A small gold diamond with "!" over each building that has something new: a quiet marker, not a beacon. */
function drawBadges(ctx: Ctx, w: World, project: Project, ids: BuildingId[]): void {
  // A slow, small bob; none at all with flashing reduced.
  const pulse = w.settings.reduceFlash ? 0 : Math.sin(performance.now() / 700) * 1.5;
  for (const id of ids) {
    const b = BUILDINGS.find((v) => v.id === id);
    if (!b) continue;
    const s = project(b.x, b.y, 260);
    const y = s.y + pulse;
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = "rgba(4,6,11,0.7)";
    ctx.beginPath();
    ctx.moveTo(s.x, y - 9);
    ctx.lineTo(s.x + 8, y);
    ctx.lineTo(s.x, y + 9);
    ctx.lineTo(s.x - 8, y);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = GOLD;
    ctx.fillText("!", s.x, y + 4);
    ctx.restore();
  }
}

/** The plaza map, top right: buildings by letter, portals by colour, the hunter as a dot. Returns its bottom. */
function drawPlazaMap(ctx: Ctx, w: World, badges: BuildingId[]): number {
  const pw = MAP_W + PAD * 2;
  const ph = MAP_H + 40 + PAD - 4;
  const px0 = VIEW_W - 20 - pw;
  const py0 = 20;
  panel(ctx, px0, py0, pw, ph);
  ctx.textAlign = "left";
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillStyle = GOLD;
  ctx.fillText("VEYRA", px0 + PAD, py0 + 20);
  ctx.textAlign = "right";
  ctx.font = `10px ${FONT}`;
  ctx.fillStyle = MUTED;
  const pr = w.profile;
  ctx.fillText(fit(ctx, `${pr.gold.toLocaleString("en-US")} G   ·   ${pr.marks} MARKS`, pw - 70), px0 + pw - PAD, py0 + 20);
  ctx.strokeStyle = "rgba(58,160,255,0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(px0 + PAD, py0 + 28.5);
  ctx.lineTo(px0 + pw - PAD, py0 + 28.5);
  ctx.stroke();

  const ox = px0 + PAD;
  const oy = py0 + 36;
  const at = (x: number, y: number) => ({ x: ox + x * MAP_SCALE, y: oy + y * MAP_SCALE });
  // The paved plaza.
  ctx.fillStyle = "rgba(30,51,88,0.35)";
  ctx.fillRect(ox, oy, MAP_W, MAP_H);
  const near = w.town?.near ?? null;
  for (const p of PORTALS) {
    const c = at(p.x, p.y);
    const open = PORTAL_RULES[p.id].open(w);
    ctx.strokeStyle = open ? PORTAL_CSS[p.id] : DIM;
    ctx.lineWidth = near === p.id ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(4, p.r * MAP_SCALE), 0, Math.PI * 2);
    ctx.stroke();
  }
  for (const b of BUILDINGS) {
    const bw = Math.max(14, b.w * MAP_SCALE);
    const bh = Math.max(11, b.h * MAP_SCALE);
    const c = at(b.x, b.y);
    const lit = near === b.id;
    ctx.fillStyle = lit ? "rgba(255,216,74,0.25)" : "#1e3358";
    ctx.fillRect(c.x - bw / 2, c.y - bh / 2, bw, bh);
    ctx.strokeStyle = lit ? GOLD : "#4a6fa8";
    ctx.lineWidth = 1;
    ctx.strokeRect(c.x - bw / 2 + 0.5, c.y - bh / 2 + 0.5, bw - 1, bh - 1);
    ctx.textAlign = "center";
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillStyle = lit ? GOLD : TEXT2;
    ctx.fillText(GLYPH[b.id], c.x, c.y + 4);
    if (badges.includes(b.id)) {
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.arc(c.x + bw / 2, c.y - bh / 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Named people as small gold dots, so Mara and Dov can be found.
  for (const f of w.town?.people ?? []) {
    if (f.who === "folk") continue;
    const c = at(f.x, f.y);
    ctx.fillStyle = "#ffe9a0";
    ctx.fillRect(c.x - 1.5, c.y - 1.5, 3, 3);
  }
  // The hunter: a dot and a tick the way they face.
  const me = at(w.player.x, w.player.y);
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(me.x, me.y);
  ctx.lineTo(me.x + Math.cos(w.player.facing) * 8, me.y + Math.sin(w.player.facing) * 8);
  ctx.stroke();
  ctx.fillStyle = "#e6faff";
  ctx.beginPath();
  ctx.arc(me.x, me.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  return py0 + ph;
}

/** The keys that matter in town, bottom centre. */
function drawTownHelp(ctx: Ctx, w: World): void {
  const k = (action: string) => promptKey(w, action);
  const parts: [string, string][] = [
    [w.padStyle ? (w.padStyle === "ps" ? "L-STICK" : "LS") : ["KeyW", "KeyA", "KeyS", "KeyD"].map(k).join(""), "walk"],
    [k("KeyE"), "enter"],
    [w.padStyle ? k("Tab") : "TAB", "board"],
    [w.padStyle ? k("KeyR") : "R", "last gate"],
  ];
  ctx.font = `bold 12px ${FONT}`;
  const widths = parts.map(([key, label]) => {
    ctx.font = `bold 10px ${FONT}`;
    const kw = Math.max(16, ctx.measureText(key).width + 8);
    ctx.font = `12px ${FONT}`;
    return kw + 6 + ctx.measureText(label).width;
  });
  const gap = 28;
  const total = widths.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  let x = VIEW_W / 2 - total / 2;
  const y = VIEW_H - 16;
  // A soft dark band, so the line stays readable over a portal's bright rim.
  const band = ctx.createLinearGradient(x - 40, 0, x + total + 40, 0);
  band.addColorStop(0, "rgba(4,6,11,0)");
  band.addColorStop(0.12, "rgba(4,6,11,0.62)");
  band.addColorStop(0.88, "rgba(4,6,11,0.62)");
  band.addColorStop(1, "rgba(4,6,11,0)");
  ctx.fillStyle = band;
  ctx.fillRect(x - 40, y - 15, total + 80, 24);
  parts.forEach(([key, label], i) => {
    const kw = keycap(ctx, key, x, y, TEXT2);
    ctx.textAlign = "left";
    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = "rgba(159,200,255,0.75)";
    ctx.fillText(label, x + kw + 6, y);
    x += widths[i] + gap;
  });
}

/** The whole town overlay. Returns where the plaza map ends, for the quest tracker under it. */
export function drawTownHud(ctx: Ctx, w: World, project: Project): number {
  const badges = townBadges(w);
  drawBadges(ctx, w, project, badges);
  drawPrompt(ctx, w, project);
  drawTownHelp(ctx, w);
  return drawPlazaMap(ctx, w, badges);
}
