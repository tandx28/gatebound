import type { Enemy, World } from "../state";
import { approach, newStage, volley, zone } from "./kit";

/**
 * STAND-IN: a placeholder master until its own moves are written. It walks
 * in, slams the floor under the hunter, and throws a ring of bolts.
 */
export function stepThornmother(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  newStage(w, e, ["Wounded. It changes its ground.", "It is nearly spent, and fights like it."]);
  if (e.state === "recover") {
    e.t -= dt;
    if (e.t <= 0) e.state = "idle";
    return;
  }
  approach(e, dx, dy, dist, dist > 160 ? 1 : 0, dt);
  if (e.cd > 0) return;
  e.cd = 2.6;
  if (w.rng() < 0.5) zone(w, e, w.player.x, w.player.y, 110, 0.9, e.dmg);
  else volley(w, e, 10, 240, e.dmg * 0.45, w.rng() * Math.PI * 2);
}
