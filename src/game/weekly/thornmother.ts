import { clamp, norm } from "../../engine/vec";
import { KINDS, ROOM, WEEKLY_BOSSES } from "../config";
import { spawnEnemy } from "../enemies";
import { burst, floatText, hurtPlayer, sfx, type Enemy, type Thorns, type World } from "../state";
import { approach, MIN_WARN, newStage, ring, zone } from "./kit";

/**
 * The Thornmother: a slow, rooted master who fights with the floor itself.
 *
 * - Seeds: thrown about the hunter, they lie still a beat, then show a root
 *   circle, then erupt and leave a thorn patch that slows and pricks.
 * - Vine lash: roots tear out of the floor in a line toward the hunter, one
 *   after another (three lines in her last stage). Step off the line.
 * - Thicket (second stage on): a ring of roots round the hunter with one
 *   gap, and one under them. Leave by the gap.
 * - Bramble burst: she rears up and bursts thorns all round her when the
 *   hunter stays close. Step out of the circle.
 * - Sproutlings: small biters grown from the floor, a few at most, which
 *   wither when she falls.
 * - Bloom (second stage on): she roots and grows a bud a way off. Break it in
 *   time and she wilts, open to blows; leave it and it opens, mending her
 *   and throwing a ring.
 * - Closing hedge (last stage): thorns grow in from every wall until she is
 *   hurt enough that they wilt.
 *
 * Every damaging thing shows on the floor first: a seed lies still before its
 * circle shows, the lash's circles fill one by one, the hedge's edge is drawn
 * ahead of where it is growing. Each new stage throws the hunter clear first.
 */

const T = WEEKLY_BOSSES.thornmother;

/** The name over the bud she grows, and over her sproutlings. */
export const BUD_LABEL = "Bloom Bud";
export const SPROUT_LABEL = "Sproutling";

type Move = "seeds" | "lash" | "burst" | "sprout" | "bloom" | "thicket";

/** The moves open in each stage (bramble burst only when the hunter is close; bloom from stage two). */
const MOVES: Move[][] = [
  ["seeds", "lash", "burst", "sprout"],
  ["seeds", "lash", "burst", "sprout", "bloom", "thicket"],
  ["seeds", "lash", "burst", "sprout", "bloom", "thicket"],
];

/** Moves that crowd the field: never two masters' at once. */
const BIG: Move[] = ["sprout", "bloom", "thicket"];

export function newThorns(): Thorns {
  return { seeds: [], patches: [], hedge: 0, hedgeTo: 0, prick: 0, hedgeHit: 0 };
}

/** The bud she is growing, if one stands. */
export function budOf(w: World): Enemy | null {
  return w.enemies.find((o) => o.kind === "egg" && o.label === BUD_LABEL && o.hp > 0) ?? null;
}

/** Sproutlings standing now, and those still to join this step. */
function sprouts(w: World): number {
  return [...w.enemies, ...w.spawnQueue].filter((o) => o.label === SPROUT_LABEL && o.hp > 0).length;
}

/** Whether another master shares the room (rush rounds of two or three). */
function crowded(w: World, e: Enemy): boolean {
  return w.enemies.some((o) => o !== e && o.boss && o.hp > 0);
}

const inside = (x: number, y: number, m = 70) => ({ x: clamp(x, m, ROOM.w - m), y: clamp(y, m, ROOM.h - m) });

/** Keep a point off the hedge, so nothing she plants is hidden inside it. */
function offHedge(w: World, x: number, y: number): { x: number; y: number } {
  return inside(x, y, 70 + w.thorns.hedgeTo);
}

function perform(w: World, e: Enemy, move: Move): void {
  const p = w.player;
  const st = e.stage;
  e.facing = Math.atan2(p.y - e.y, p.x - e.x);
  if (move === "seeds") {
    const n = T.seeds.count[st];
    for (let i = 0; i < n; i++) {
      // The first lands where the hunter stands; the rest round where they may run.
      const a = w.rng() * Math.PI * 2;
      const r = i === 0 ? 0 : T.seeds.scatter * (0.5 + w.rng() * 0.6);
      const at = offHedge(w, p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
      w.thorns.seeds.push({ x: at.x, y: at.y, lie: T.seeds.lie + i * T.seeds.gap, radius: T.seeds.radius, damage: e.dmg * T.seeds.damage, warn: T.seeds.warn });
    }
    e.state = "cast";
    e.t = 0.5;
    sfx(w, "shot");
  } else if (move === "lash") {
    const lines = T.lash.fan[st];
    const base = Math.atan2(p.y - e.y, p.x - e.x);
    for (let l = 0; l < lines; l++) {
      const a = base + (l - (lines - 1) / 2) * T.lash.spread;
      for (let i = 0; i < T.lash.count; i++) {
        const d = e.radius + 40 + i * T.lash.spacing;
        const x = e.x + Math.cos(a) * d;
        const y = e.y + Math.sin(a) * d;
        if (x < 30 || x > ROOM.w - 30 || y < 30 || y > ROOM.h - 30) break;
        zone(w, e, x, y, T.lash.radius, T.lash.warn + i * T.lash.step, e.dmg * T.lash.damage);
      }
    }
    e.state = "cast";
    e.t = 0.7;
    floatText(w, e.x, e.y - 50, "VINE LASH", "#b8ff70");
    sfx(w, "phase");
  } else if (move === "thicket") {
    const k = T.thicket;
    const c = offHedge(w, p.x, p.y);
    const gap = Math.floor(w.rng() * k.count);
    zone(w, e, c.x, c.y, k.centre, k.warn, e.dmg * k.damage);
    for (let i = 0; i < k.count; i++) {
      // The gap: `gap` circles in a row left out.
      if ((i - gap + k.count) % k.count < k.gap) continue;
      const a = (i / k.count) * Math.PI * 2;
      zone(w, e, c.x + Math.cos(a) * k.ring, c.y + Math.sin(a) * k.ring, k.radius, k.warn, e.dmg * k.damage);
    }
    e.state = "cast";
    e.t = 0.8;
    floatText(w, c.x, c.y - 60, "THICKET", "#b8ff70");
    sfx(w, "alarm");
    if (crowded(w, e)) w.bossLull = Math.max(w.bossLull, T.lull);
  } else if (move === "burst") {
    zone(w, e, e.x, e.y, T.burst.radius, T.burst.windup, e.dmg * T.burst.damage);
    e.state = "windup";
    e.t = T.burst.windup;
  } else if (move === "sprout") {
    const room = T.sprout.cap[st] - sprouts(w);
    const n = Math.max(0, Math.min(T.sprout.per, room));
    for (let i = 0; i < n; i++) {
      const a = w.rng() * Math.PI * 2;
      const at = offHedge(w, e.x + Math.cos(a) * 120, e.y + Math.sin(a) * 120);
      const m = spawnEnemy(w, "leaper", at.x, at.y);
      m.label = SPROUT_LABEL;
      m.xp = 0;
      m.maxHp = m.hp = Math.round(e.maxHp * T.sprout.hp);
      m.dmg = e.dmg * T.sprout.damage;
      // It climbs out of the floor before it can move or bite.
      m.state = "recover";
      m.t = T.sprout.rise;
      w.spawnQueue.push(m);
      burst(w, at.x, at.y, "#8fd05a", 10, 160);
    }
    e.state = "cast";
    e.t = 0.6;
    if (n > 0) sfx(w, "summon");
    if (crowded(w, e)) w.bossLull = Math.max(w.bossLull, T.lull);
  } else {
    // Bloom: a bud a way off, as far from her as the room allows.
    const a = Math.atan2(e.y - ROOM.h / 2, e.x - ROOM.w / 2) + Math.PI + (w.rng() - 0.5) * 1.6;
    const r = T.bloom.near + w.rng() * (T.bloom.far - T.bloom.near);
    const at = offHedge(w, e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
    const bud = spawnEnemy(w, "egg", at.x, at.y);
    bud.label = BUD_LABEL;
    bud.xp = 0;
    bud.maxHp = bud.hp = Math.round(e.maxHp * T.bloom.budHp);
    // It never hatches: she keeps it growing, and opens it herself.
    bud.state = "egg";
    bud.t = 1e6;
    w.spawnQueue.push(bud);
    e.state = "bloom";
    e.t = T.bloom.time;
    e.extraCd = 0;
    w.notices.push({ title: KINDS.thornmother.name.toUpperCase(), body: `A bud is growing. Break it within ${T.bloom.time} seconds, or it mends her.`, life: 3 });
    burst(w, at.x, at.y, "#d8ff80", 16, 200);
    sfx(w, "chime");
    if (crowded(w, e)) w.bossLull = Math.max(w.bossLull, T.lull);
  }
}

/** The bud opens: she mends, and a ring of thorns rolls out from it. */
function bloomOpens(w: World, e: Enemy, bud: Enemy): void {
  const heal = Math.round(e.maxHp * T.bloom.heal);
  e.hp = Math.min(e.maxHp, e.hp + heal);
  floatText(w, e.x, e.y - 50, `+${heal}`, "#8fff70", true);
  ring(w, bud.x, bud.y, e.dmg * T.bloom.ring, 300, 560, 30);
  burst(w, bud.x, bud.y, "#d8ff80", 30, 300);
  bud.hp = 0;
  bud.xp = 0;
  sfx(w, "surge");
}

/** The bud broken in time: she wilts and stands open. */
function bloomBroken(w: World, e: Enemy): void {
  e.state = "wilt";
  e.t = T.bloom.stun;
  floatText(w, e.x, e.y - 50, "WILTED", "#ffd84a", true);
  burst(w, e.x, e.y, "#a0a060", 20, 220);
  sfx(w, "block");
}

/** Everything she grew withers when she falls. */
function wither(w: World): void {
  for (const o of [...w.enemies, ...w.spawnQueue]) {
    if ((o.label === SPROUT_LABEL || o.label === BUD_LABEL) && o.hp > 0) {
      o.hp = 0;
      o.xp = 0;
    }
  }
  w.thorns.seeds = [];
  w.thorns.hedgeTo = 0;
}

/** One step of the Thornmother. */
export function stepThornmother(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  const th = w.thorns;
  th.prick = e.dmg * T.thorns.prick;
  th.hedgeHit = e.dmg * T.hedge.damage;
  if (newStage(w, e, ["\"Root, then. Root and stay.\"", "The walls themselves begin to grow."])) {
    // Nothing of the old stage lands after the push: the floor is cleared of her seeds.
    th.seeds = [];
    // Her sproutlings hold off too, and the throw carries the hunter over her thorns unhurt.
    const mine = (o: Enemy | undefined) => o === e || o?.label === SPROUT_LABEL;
    w.zones = w.zones.filter((z) => !mine(z.owner));
    for (const o of w.enemies) {
      if (o.label !== SPROUT_LABEL) continue;
      o.state = "recover";
      o.t = 1.4;
    }
    w.player.iframes = Math.max(w.player.iframes, 0.8);
    const bud = budOf(w);
    if (bud) bud.hp = 0;
    if (e.stage === 2) th.hedgeTo = crowded(w, e) ? T.hedge.shared : T.hedge.inset;
    return;
  }
  // Hurt enough, the hedge wilts back to the walls.
  if (th.hedgeTo > 0 && e.hp <= e.maxHp * T.hedge.wilt) {
    th.hedgeTo = 0;
    floatText(w, e.x, e.y - 50, "THE HEDGE WILTS", "#ffd84a", true);
    sfx(w, "chime");
  }

  if (e.state === "bloom") {
    const bud = budOf(w) ?? w.spawnQueue.find((o) => o.label === BUD_LABEL && o.hp > 0) ?? null;
    if (!bud) return bloomBroken(w, e);
    e.facing = Math.atan2(bud.y - e.y, bud.x - e.x);
    e.t -= dt;
    if (e.t <= 0) {
      bloomOpens(w, e, bud);
      e.state = "recover";
      e.t = 0.8;
    }
    return;
  }
  // A bud outlives its bloom only if something else broke her stance: it goes with it, never left to stand for ever.
  const stray = budOf(w);
  if (stray) stray.hp = 0;
  if (e.state !== "idle") {
    e.t -= dt;
    if (e.t > 0) return;
    // A cast of seeds in her later stages may run straight on into a lash.
    if (e.state === "chain") {
      e.state = "idle";
      perform(w, e, "lash");
      return;
    }
    const chain = e.state === "cast" && e.n === MOVES[e.stage].indexOf("seeds") && e.stage >= 1 && w.rng() < 0.45;
    e.state = chain ? "chain" : "idle";
    e.t = chain ? 0.35 : 0;
    return;
  }

  e.facing = Math.atan2(dy, dx);
  approach(e, dx, dy, dist, dist > T.keep ? 1 : dist < T.keep - 60 ? -0.4 : 0, dt);
  // She keeps off her own hedge.
  const at = inside(e.x, e.y, e.radius + 10 + th.hedge);
  e.x = at.x;
  e.y = at.y;
  if (e.cd > 0) return;
  e.cd = T.every[e.stage];
  const lull = w.bossLull > 0;
  const options = MOVES[e.stage].filter((m) => {
    if (m === "burst") return dist < T.burst.range + e.radius;
    if (m === "sprout") return sprouts(w) < T.sprout.cap[e.stage];
    if (m === "bloom") return !budOf(w) && e.extraCd >= T.bloom.every;
    return true;
  }).filter((m) => !lull || !BIG.includes(m));
  // Close in, the burst comes first more often than not.
  const near = options.includes("burst") && w.rng() < 0.5;
  const move = near ? "burst" : pickFrom(w, e, options);
  if (near) e.n = MOVES[e.stage].indexOf("burst");
  e.extraCd += 1;
  perform(w, e, move);
}

/** Pick among the open moves, never the one used last; the index is kept against the stage's full list. */
function pickFrom(w: World, e: Enemy, options: Move[]): Move {
  const full = MOVES[e.stage];
  const last = full[e.n];
  const pool = options.filter((m) => m !== last);
  const choice = (pool.length ? pool : options)[Math.floor(w.rng() * (pool.length || options.length))] ?? "seeds";
  e.n = full.indexOf(choice);
  return choice;
}

/** Distance from a point to the hedge's inner edge, negative when inside the thorns. */
export function hedgeGap(x: number, y: number, inset: number): number {
  return Math.min(x - inset, ROOM.w - inset - x, y - inset, ROOM.h - inset - y);
}

/**
 * Her growth on the floor, stepped once a step: seeds that lie, then show
 * their circle, then erupt; patches that prick; the hedge growing or wilting.
 */
export function stepThorns(w: World, dt: number): void {
  const th = w.thorns;
  const mother = w.enemies.find((o) => o.kind === "thornmother" && o.hp > 0) ?? null;
  if (!mother) wither(w);
  const p = w.player;
  for (const s of th.seeds) {
    s.lie -= dt;
    if (s.lie > 0 || !mother) continue;
    // The seed shows its root circle; it erupts when the circle fills.
    zone(w, mother, s.x, s.y, s.radius, Math.max(MIN_WARN, s.warn), s.damage);
    th.patches.push({ x: s.x, y: s.y, radius: T.thorns.radius, life: T.thorns.life + s.warn, total: T.thorns.life + s.warn });
    if (th.patches.length > T.thorns.max) th.patches.shift();
  }
  th.seeds = th.seeds.filter((s) => s.lie > 0);
  for (const t of th.patches) t.life -= dt;
  th.patches = th.patches.filter((t) => t.life > 0);
  if (!mother) th.patches = th.patches.filter((t) => (t.life = Math.min(t.life, 0.6)) > 0);

  // The hedge grows at a walking pace and wilts back fast.
  const target = th.hedgeTo;
  if (th.hedge < target) th.hedge = Math.min(target, th.hedge + T.hedge.speed * dt);
  else if (th.hedge > target) th.hedge = Math.max(target, th.hedge - T.hedge.speed * 8 * dt);
  if (w.mode !== "gate") return;

  // A patch only pricks once its roots are up (the circle over it has gone off).
  const grown = (t: { x: number; y: number; life: number; total: number }) => t.total - t.life >= T.seeds.warn;
  if (th.patches.some((t) => grown(t) && Math.hypot(p.x - t.x, p.y - t.y) < t.radius)) {
    if (p.ail.immune <= 0) p.ail.slowT = Math.max(p.ail.slowT, 0.4);
    hurtPlayer(w, th.prick);
  }
  if (th.hedge > 1 && hedgeGap(p.x, p.y, th.hedge) < p.radius) {
    // Thrown back toward the middle, and pricked.
    const k = norm(ROOM.w / 2 - p.x, ROOM.h / 2 - p.y);
    p.kx = k.x * T.hedge.push;
    p.ky = k.y * T.hedge.push;
    hurtPlayer(w, th.hedgeHit);
  }
}
