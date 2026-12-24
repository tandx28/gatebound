import { norm } from "../../engine/vec";
import { ROOM, type EnemyKind } from "../config";
import { inArc } from "../combat";
import { hurtPlayer, type Enemy, type World } from "../state";

/**
 * Telegraphs the duellists and deceivers of the weekly rush keep on their own
 * bodies: Vesk's and Lumen's sword cones, the lines their lunges will take,
 * Umbra's landing mark and the Mirror Choir's closing chord. Each is read
 * back by the view (src/render/masterMarks.ts) and by the balance bot, so the
 * meaning of the master's spare fields is written down once, here:
 *
 * - A cone wind-up: state "windup", `facing` the aim, `ax` the half-angle,
 *   `ay` the reach, `extraCd` the whole wind-up and `t` what is left of it.
 *   It lands when `t` runs out and only then (`swingCone`).
 * - A lunge wind-up: state "dwind", the line from the master along `facing`,
 *   `ay` long, `extraCd` the whole wind-up.
 * - A landing mark: state "vanish" (the master is gone meanwhile), the spot (`tx`, `ty`), `extraCd` the whole wait.
 * - A chord: on the real Choir, `sx` > 0 is the ring's radius round (`tx`,
 *   `ty`), `ax` the angle of its gap, `ay` the seconds of warning left.
 */

/** The kinds whose spare fields mean what is written above. */
export const DUEL_KINDS: EnemyKind[] = ["ashduelist", "lumen", "umbra", "choir"];

/** Start a cone wind-up toward `angle`. */
export function windCone(e: Enemy, angle: number, half: number, reach: number, time: number): void {
  e.state = "windup";
  e.facing = angle;
  e.dirX = Math.cos(angle);
  e.dirY = Math.sin(angle);
  e.ax = half;
  e.ay = reach;
  e.t = time;
  e.extraCd = time;
}

/** The cone a master is winding up, with how full its warning is (0 to 1), or null. */
export function coneOf(e: Enemy): { x: number; y: number; angle: number; half: number; reach: number; k: number } | null {
  if (e.state !== "windup" || e.ay <= 0 || e.extraCd <= 0 || !DUEL_KINDS.includes(e.kind)) return null;
  return { x: e.x, y: e.y, angle: e.facing, half: e.ax, reach: e.ay, k: Math.max(0, Math.min(1, 1 - e.t / e.extraCd)) };
}

/** The cone lands: hurt the hunter if inside it. The cone is spent either way. */
export function swingCone(w: World, e: Enemy, damage: number): boolean {
  const hit = inArc(e.x, e.y, e.facing, e.ax, e.ay, w.player) && hurtPlayer(w, Math.round(damage));
  w.fx.push({ kind: "slash", x: e.x, y: e.y, x2: e.x + Math.cos(e.facing) * e.ay, y2: e.y + Math.sin(e.facing) * e.ay, radius: 20, t: 0.2, total: 0.2, color: "#ffb070" });
  e.ay = 0;
  return hit;
}

/** Start a lunge wind-up toward `angle`, the line `len` long. */
export function windLunge(e: Enemy, angle: number, len: number, time: number): void {
  e.state = "dwind";
  e.facing = angle;
  e.dirX = Math.cos(angle);
  e.dirY = Math.sin(angle);
  e.ay = len;
  e.t = time;
  e.extraCd = time;
}

/** The line a lunge will run along, with its warning's fill, or null. */
export function lungeOf(e: Enemy): { x: number; y: number; angle: number; len: number; width: number; k: number } | null {
  if (e.state !== "dwind" || e.extraCd <= 0 || !DUEL_KINDS.includes(e.kind)) return null;
  return { x: e.x, y: e.y, angle: e.facing, len: e.ay, width: e.radius * 2 + 16, k: Math.max(0, Math.min(1, 1 - e.t / e.extraCd)) };
}

/** Where a vanishing master will land, and how close it is (0 to 1), or null. */
export function landingOf(e: Enemy): { x: number; y: number; k: number } | null {
  if (e.state !== "vanish" || e.extraCd <= 0 || !DUEL_KINDS.includes(e.kind)) return null;
  return { x: e.tx, y: e.ty, k: Math.max(0, Math.min(1, 1 - e.t / e.extraCd)) };
}

/** A point kept inside the room, `pad` from its walls. */
export function inside(x: number, y: number, pad = 60): { x: number; y: number } {
  return { x: Math.max(pad, Math.min(ROOM.w - pad, x)), y: Math.max(pad, Math.min(ROOM.h - pad, y)) };
}

/**
 * A point well inside the room for a master to stand or land on: clear of
 * the near wall, where the skill bar covers the floor, and of the far wall
 * under the boss bar, so the figure and what it casts stay in view.
 */
export function onStage(x: number, y: number): { x: number; y: number } {
  return { x: Math.max(90, Math.min(ROOM.w - 90, x)), y: Math.max(140, Math.min(ROOM.h - 150, y)) };
}

/** How far a point lies off a segment's line, and whether it falls between the segment's ends. */
export function alongLine(px: number, py: number, x: number, y: number, angle: number, len: number): { off: number; within: boolean } {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const along = (px - x) * dx + (py - y) * dy;
  const off = Math.abs((px - x) * -dy + (py - y) * dx);
  return { off, within: along >= -20 && along <= len };
}

/**
 * Which way a hunter should move to get out of these masters' telegraphs,
 * and whether it calls for a dash; null when nothing of theirs threatens.
 * The balance bot reads it, as a player reads the floor.
 */
export function duelDanger(w: World): { x: number; y: number; dash: boolean } | null {
  const p = w.player;
  for (const e of w.enemies) {
    if (!DUEL_KINDS.includes(e.kind)) continue;
    const cone = coneOf(e);
    if (cone && cone.k > 0.35 && inArc(cone.x, cone.y, cone.angle, cone.half, cone.reach + 30, p)) {
      const away = norm(p.x - e.x, p.y - e.y);
      // Out of the cone's reach, or across its edge, whichever is nearer.
      const side = { x: -Math.sin(cone.angle), y: Math.cos(cone.angle) };
      const s = (p.x - e.x) * side.x + (p.y - e.y) * side.y >= 0 ? 1 : -1;
      return { x: away.x * 0.6 + side.x * s, y: away.y * 0.6 + side.y * s, dash: cone.k > 0.8 };
    }
    const line = lungeOf(e);
    if (line && line.k > 0.4) {
      const at = alongLine(p.x, p.y, line.x, line.y, line.angle, line.len + 40);
      if (at.within && at.off < line.width / 2 + p.radius + 20) {
        const side = { x: -Math.sin(line.angle), y: Math.cos(line.angle) };
        const s = (p.x - e.x) * side.x + (p.y - e.y) * side.y >= 0 ? 1 : -1;
        return { x: side.x * s, y: side.y * s, dash: line.k > 0.75 };
      }
    }
    const land = landingOf(e);
    if (land && land.k > 0.4 && Math.hypot(p.x - land.x, p.y - land.y) < 150) {
      const away = norm(p.x - land.x, p.y - land.y);
      return { x: away.x || 1, y: away.y, dash: false };
    }
    if (e.kind === "choir" && e.boss && e.sx > 0 && e.ay <= 0) {
      // A closing chord: make for its gap, or dash through the ring as it passes.
      const d = Math.hypot(p.x - e.tx, p.y - e.ty);
      const gx = e.tx + Math.cos(e.ax) * e.sx;
      const gy = e.ty + Math.sin(e.ax) * e.sx;
      const gap = norm(gx - p.x, gy - p.y);
      return { x: gap.x, y: gap.y, dash: Math.abs(d - e.sx) < 40 };
    }
  }
  for (const b of w.bars) {
    // A band about to land across the hunter: step off it.
    if (b.t > 0.6) continue;
    const at = alongLine(p.x, p.y, b.x - (Math.cos(b.angle) * b.len) / 2, b.y - (Math.sin(b.angle) * b.len) / 2, b.angle, b.len);
    if (at.within && at.off < b.width / 2 + p.radius + 12) {
      const side = { x: -Math.sin(b.angle), y: Math.cos(b.angle) };
      const s = (p.x - b.x) * side.x + (p.y - b.y) * side.y >= 0 ? 1 : -1;
      return { x: side.x * s, y: side.y * s, dash: b.t < 0.25 };
    }
  }
  return null;
}
