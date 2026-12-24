import { clamp, norm } from "../../engine/vec";
import { MULTI, ROOM } from "../config";
import type { StatusId } from "../config";
import type { BarLook, Enemy, Patch, World } from "../state";
import { MIN_WARN } from "./kit";

/**
 * Helpers shared by the three masters that reshape the arena (the
 * Tidewarden, the Gravewyrm and Forgeheart): bars that belong to their
 * caster and land with a look of their own, pulls, pools, and the manners
 * of a master fought beside others. Everything that hurts still waits at
 * least kit.MIN_WARN before it can land.
 */

/** A band across the floor that lands once after `warn` seconds, cancelled if its caster falls first. */
export function lane(w: World, e: Enemy, x: number, y: number, angle: number, len: number, width: number, warn: number, damage: number, look: BarLook): void {
  const t = Math.max(MIN_WARN, warn);
  w.bars.push({ x, y, angle, len, width, t, total: t, damage, owner: e, look });
}

/** A band from the master outward along `angle`, starting at its edge. */
export function reachOut(w: World, e: Enemy, angle: number, len: number, width: number, warn: number, damage: number, look: BarLook): void {
  const from = e.radius * 0.6;
  const mid = from + len / 2;
  lane(w, e, e.x + Math.cos(angle) * mid, e.y + Math.sin(angle) * mid, angle, len, width, warn, damage, look);
}

/** Whether another master is still standing: then the big moves take turns. */
export function othersUp(w: World, e: Enemy): boolean {
  return w.enemies.some((o) => o !== e && o.boss && o.hp > 0);
}

/** After a big move with others on the field, give them a breath before theirs. */
export function takeTurn(w: World, e: Enemy): void {
  if (othersUp(w, e)) w.bossLull = Math.max(w.bossLull, MULTI.lull);
}

/** Take back what this master had warned of but not yet landed: its zones and its bars. */
export function clearMine(w: World, e: Enemy): void {
  w.zones = w.zones.filter((z) => z.owner !== e);
  w.bars = w.bars.filter((b) => b.owner !== e);
}

/**
 * Draw the hunter toward (x, y) while they are within `radius`: harder near
 * the edge of the pull than at its heart, never faster than they can walk
 * (so they can always walk or dash out). Harmless in itself.
 */
export function pullToward(w: World, x: number, y: number, radius: number, speed: number, dt: number): void {
  const p = w.player;
  if (w.mode !== "gate" || w.cutscene) return;
  const d = Math.hypot(x - p.x, y - p.y);
  if (d > radius || d < 8) return;
  const k = norm(x - p.x, y - p.y);
  const pace = speed * (0.6 + 0.4 * (d / radius));
  p.x = clamp(p.x + k.x * pace * dt, p.radius, ROOM.w - p.radius);
  p.y = clamp(p.y + k.y * pace * dt, p.radius, ROOM.h - p.radius);
}

/** Ground that keeps afflicting whoever stands on it, laid at once (it does no damage of its own on landing). */
export function pool(w: World, x: number, y: number, radius: number, life: number, status: StatusId, look?: Patch["look"]): void {
  w.patches.push({ x: clamp(x, 30, ROOM.w - 30), y: clamp(y, 30, ROOM.h - 30), radius, life, status, look });
}

/** A zone that afflicts and may leave a pool: kit.zone with a status. */
export function statusZone(w: World, e: Enemy, x: number, y: number, radius: number, warn: number, damage: number, status: StatusId, patch?: number): void {
  const t = Math.max(MIN_WARN, warn);
  w.zones.push({ x: clamp(x, 40, ROOM.w - 40), y: clamp(y, 40, ROOM.h - 40), radius, t, total: t, damage, owner: e, status, patch });
}

/** Turn the master toward the hunter. */
export function face(e: Enemy, dx: number, dy: number, dist: number): void {
  if (dist <= 0) return;
  e.dirX = dx / dist;
  e.dirY = dy / dist;
  e.facing = Math.atan2(dy, dx);
}
