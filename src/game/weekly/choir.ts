import { angleDiff } from "../../engine/vec";
import { WEEKLY_BOSSES } from "../config";
import { spawnEnemy } from "../enemies";
import { burst, floatText, hurtPlayer, sfx, type Enemy, type World } from "../state";
import { onStage } from "./duel";
import { approach, bolt, newStage, ring, zone } from "./kit";

/**
 * The Mirror Choir: one singer, and mirror copies of it that sing with it.
 * Only the real one can be hurt. Two tells give it away to a hunter who
 * watches: the copies cast no shadow, and the real singer never sings first
 * (it starts each song a beat after its copies).
 *
 * - Mirror Split: the singers part and stand round the hunter, the real one
 *   in a place drawn at random. A new stage dissolves the copies and splits
 *   again, with more of them.
 * - Refrain: every singer sends a fan of warned bolts.
 * - Sung Ring: the real singer and one copy each send out a ring.
 * - Echo Canon (from the second stage): one after another the singers mark
 *   where the hunter stands, copies first.
 * - Closing Chord (last stage): the singers circle and sing a ring round the
 *   hunter that closes to nothing. Its one gap faces the real singer and
 *   turns as it turns; slip through the gap or dash through the ring.
 * - Strike a copy and it shatters: its shards burst out as a short warned
 *   ring, and the choir falls silent a moment.
 *
 * Copies are enemies of the same kind with the "mirror" role: not bosses
 * (no boss bar, no name), never hurt, removed by `stepChoirMirrors` once
 * shattered or once the real singer falls.
 *
 * Spare fields (besides those duel.ts names). The real singer: `n` the song
 * it is singing (an index into SONGS), `sy` the angle the circle of singers
 * has turned to. A copy: `n` its place in the circle, `sx` the song it is
 * about to sing (an index into SONGS, -1 for none).
 */

const C = WEEKLY_BOSSES.choir;

const SONGS = ["split", "volley", "ring", "canon", "chord"] as const;
type Song = (typeof SONGS)[number];

/** The songs open in each stage (a split is sung whenever the copies run out). */
const OPEN: Song[][] = [
  ["split", "volley", "ring"],
  ["split", "volley", "ring", "canon"],
  ["split", "volley", "ring", "canon", "chord"],
];
const BIG: Song[] = ["ring", "canon", "chord"];

/** How fast the circle of singers turns round the hunter, radians a second. */
const TURN = 0.3;

const isMirror = (e: Enemy) => e.role === "mirror";

/** The real singer, if it still stands. */
export function realChoir(w: World): Enemy | null {
  return w.enemies.find((o) => o.kind === "choir" && o.boss && o.hp > 0) ?? null;
}

/** The copies on the floor now (shattered ones excluded). */
export function mirrorsOf(w: World): Enemy[] {
  return [...w.enemies, ...w.spawnQueue].filter((o) => isMirror(o) && o.state !== "gone");
}

const others = (w: World, e: Enemy) => w.enemies.some((o) => o !== e && o.boss && o.hp > 0 && o.kind !== "choir");

/** Where place `i` of `n` in the circle stands now. */
function slot(w: World, real: Enemy, i: number, n: number, radius = C.orbit): { x: number; y: number } {
  const c = real.sx > 0 ? { x: real.tx, y: real.ty } : w.player;
  const a = real.sy + (i / n) * Math.PI * 2;
  return onStage(c.x + Math.cos(a) * radius, c.y + Math.sin(a) * radius);
}

/** Dissolve every copy (a new stage, or the real singer's fall). */
function dissolve(w: World): void {
  for (const m of mirrorsOf(w)) {
    m.state = "gone";
    w.fx.push({ kind: "shatter", x: m.x, y: m.y, radius: 30, t: 0.5, total: 0.5, color: "#c8d8ff" });
  }
}

/** Mirror Split: copies appear and everyone takes a new place round the hunter. */
function split(w: World, e: Enemy): void {
  dissolve(w);
  const n = C.singers[e.stage];
  e.sy = w.rng() * Math.PI * 2;
  w.fx.push({ kind: "shatter", x: e.x, y: e.y, radius: 36, t: 0.5, total: 0.5, color: "#c8d8ff" });
  const home = slot(w, e, 0, n);
  e.x = home.x;
  e.y = home.y;
  for (let i = 1; i < n; i++) {
    const at = slot(w, e, i, n);
    const m = spawnEnemy(w, "choir", at.x, at.y);
    m.role = "mirror";
    m.boss = false;
    m.xp = 0;
    m.maxHp = e.maxHp;
    m.hp = e.maxHp;
    m.dmg = e.dmg;
    m.stage = e.stage;
    m.state = "drift";
    m.t = 0;
    m.n = i;
    m.sx = -1;
    w.spawnQueue.push(m);
  }
  for (const o of [e, ...mirrorsOf(w)]) burst(w, o.x, o.y, "#c8d8ff", 10, 220);
  sfx(w, "blink");
}

/** One singer's part of a song, from where it stands. A copy's volley is the real one's mirrored. */
function sing(w: World, s: Enemy, song: Song): void {
  const p = w.player;
  const aim = Math.atan2(p.y - s.y, p.x - s.x);
  if (song === "volley") {
    const n = C.volley.n;
    // Copies sing it turned by half a gap, so the fans cross rather than stack.
    const turn = isMirror(s) ? C.volley.spread / 2 : 0;
    for (let i = 0; i < n; i++) bolt(w, s.x, s.y, aim + turn + (i - (n - 1) / 2) * C.volley.spread, C.volley.speed, s.dmg * C.volley.mult, { look: "ice" });
    sfx(w, "shot");
  } else if (song === "ring") {
    ring(w, s.x, s.y, s.dmg * C.ring.mult, C.ring.speed, C.ring.maxR, s.radius + 10, 0.45);
    sfx(w, "quake");
  } else if (song === "canon") {
    zone(w, realChoir(w) ?? s, p.x, p.y, C.canon.radius, C.canon.warn, s.dmg * C.canon.mult);
    sfx(w, "chime");
  }
}

/** The real singer begins a song; its copies begin it first. */
function begin(w: World, e: Enemy, song: Song): void {
  e.n = SONGS.indexOf(song);
  if (song === "split") {
    e.state = "chant";
    e.t = C.split.cast;
    floatText(w, e.x, e.y - 40, "MIRROR SPLIT", "#c8d8ff");
    sfx(w, "chime");
    return;
  }
  if (song === "chord") {
    e.state = "chant";
    e.t = C.chord.cast;
    for (const m of mirrorsOf(w)) {
      m.state = "cast";
      m.t = C.chord.cast;
      m.sx = -1;
    }
    floatText(w, e.x, e.y - 40, "CLOSING CHORD", "#c8d8ff");
    sfx(w, "alarm");
    return;
  }
  const cast = song === "volley" ? C.volley.cast : song === "ring" ? C.ring.cast : C.canon.cast;
  const mirrors = mirrorsOf(w);
  // In a ring song only one copy sings with the real one; in the others every copy does.
  const singing = song === "ring" ? mirrors.slice(0, 1) : mirrors;
  singing.forEach((m, i) => {
    m.state = "cast";
    m.sx = SONGS.indexOf(song);
    m.t = cast + (song === "canon" ? i * C.canon.gap : 0);
  });
  e.state = "cast";
  e.t = cast + C.late + (song === "canon" ? singing.length * C.canon.gap : 0);
  if (BIG.includes(song) && others(w, e)) w.bossLull = C.lull;
}

/** The chord: warn, then close; one hit at most, never inside its gap. */
function stepChord(w: World, e: Enemy, dt: number): void {
  if (e.sx <= 0) return;
  const p = w.player;
  e.ax = Math.atan2(e.y - e.ty, e.x - e.tx);
  if (e.ay > 0) {
    e.ay -= dt;
    return;
  }
  e.sx -= C.chord.speed * dt;
  const d = Math.hypot(p.x - e.tx, p.y - e.ty);
  const inGap = d > 1 && Math.abs(angleDiff(Math.atan2(p.y - e.ty, p.x - e.tx), e.ax)) < C.chord.gap;
  if (!e.hasHit && !inGap && Math.abs(d - Math.max(0, e.sx)) < C.chord.width / 2 + p.radius && hurtPlayer(w, Math.round(e.dmg * C.chord.mult))) e.hasHit = true;
  if (e.sx <= 0) {
    e.sx = 0;
    burst(w, e.tx, e.ty, "#c8d8ff", 16, 260);
  }
}

/** Move a singer toward its place in the circle. */
function glide(w: World, s: Enemy, real: Enemy, place: number, n: number, dt: number): void {
  const to = slot(w, real, place, n, real.sx > 0 ? C.chord.from + 60 : C.orbit);
  const dx = to.x - s.x;
  const dy = to.y - s.y;
  const d = Math.hypot(dx, dy);
  if (d > 6) approach(s, dx, dy, d, Math.min(1.4, d / 60), dt);
  s.facing = Math.atan2(w.player.y - s.y, w.player.x - s.x);
}

/** A copy's step: hold its place, and sing its part when its turn comes. */
function stepMirror(w: World, e: Enemy, dt: number): void {
  const real = realChoir(w);
  if (!real || e.state === "gone") {
    e.state = "gone";
    return;
  }
  // A copy is never hurt: whatever reached it, it stays whole until struck in earnest.
  e.hp = e.maxHp;
  e.dot = 0;
  e.dotT = 0;
  e.stage = real.stage;
  glide(w, e, real, e.n, C.singers[real.stage], dt);
  if (e.state !== "cast") return;
  e.t -= dt;
  if (e.t > 0) return;
  if (e.sx >= 0) sing(w, e, SONGS[e.sx]);
  e.sx = -1;
  e.state = "drift";
}

/** The Mirror Choir's step: the real singer, or one of its copies. */
export function stepChoir(w: World, e: Enemy, dt: number, dx: number, dy: number, dist: number): void {
  // Fallen this step: taken off the floor at its end (and its copies with it).
  if (e.hp <= 0) return;
  if (isMirror(e)) return stepMirror(w, e, dt);
  if (newStage(w, e, ["\"Another verse. More voices.\"", "\"Now the closing chord.\""])) {
    dissolve(w);
    e.sx = 0;
    e.n = -1;
    return;
  }
  stepChord(w, e, dt);
  const mirrors = mirrorsOf(w);
  e.sy += TURN * (e.sx > 0 ? 1.4 : 1) * dt;
  if (mirrors.length > 0 || e.sx > 0) glide(w, e, e, 0, C.singers[e.stage], dt);
  else {
    // Alone on the floor it keeps a singer's distance.
    const pace = dist < C.orbit - 60 ? -0.8 : dist > C.orbit + 80 ? 0.8 : 0;
    approach(e, dx, dy, dist, pace, dt);
    const at = onStage(e.x, e.y);
    e.x = at.x;
    e.y = at.y;
    e.facing = Math.atan2(dy, dx);
  }
  switch (e.state) {
    case "chant":
      e.t -= dt;
      if (e.t > 0) return;
      if (SONGS[e.n] === "split") split(w, e);
      else {
        // The chord begins round where the hunter stands, its gap toward the real singer.
        const p = w.player;
        e.tx = p.x;
        e.ty = p.y;
        e.sx = C.chord.from;
        e.ay = C.chord.warn;
        e.hasHit = false;
        e.ax = Math.atan2(e.y - e.ty, e.x - e.tx);
        if (others(w, e)) w.bossLull = C.lull + C.chord.warn;
      }
      e.state = "recover";
      e.t = 0.5;
      e.cd = C.rest[e.stage] * (others(w, e) ? C.crowd : 1);
      return;
    case "cast":
      e.t -= dt;
      if (e.t > 0) return;
      sing(w, e, SONGS[e.n]);
      e.state = "recover";
      e.t = 0.4;
      e.cd = C.rest[e.stage] * (others(w, e) ? C.crowd : 1);
      return;
    case "recover":
      e.t -= dt;
      if (e.t <= 0) e.state = "drift";
      return;
    default: {
      if (e.cd > 0 || e.sx > 0) return;
      const lull = w.bossLull > 0 && others(w, e);
      // With no copies left it splits first of all.
      if (mirrors.length === 0) return begin(w, e, "split");
      const last = SONGS[e.n] as Song | undefined;
      const options = OPEN[e.stage].filter((s) => s !== last && !(lull && BIG.includes(s)) && (s !== "split" || mirrors.length < C.singers[e.stage] - 1));
      if (options.length === 0) return;
      begin(w, e, options[Math.floor(w.rng() * options.length)]);
    }
  }
}

/**
 * A blow landing on a copy: it shatters, its shards burst out after a
 * warning, and the choir falls silent a moment. Returns true when the blow
 * found a copy (which takes no damage); false for the real singer.
 */
export function shatterMirror(w: World, e: Enemy): boolean {
  if (!isMirror(e)) return false;
  if (e.state === "gone") return true;
  e.state = "gone";
  w.fx.push({ kind: "shatter", x: e.x, y: e.y, radius: 34, t: 0.6, total: 0.6, color: "#c8d8ff" });
  burst(w, e.x, e.y, "#e0e8ff", 18, 300);
  floatText(w, e.x, e.y - 30, "MIRROR", "#c8d8ff");
  ring(w, e.x, e.y, e.dmg * C.shards.mult, C.shards.speed, C.shards.maxR, 16, C.shards.wait);
  sfx(w, "frost");
  const real = realChoir(w);
  if (real) real.cd = Math.max(real.cd, C.silence);
  return true;
}

/** Take shattered copies off the floor, and every copy once the real singer is gone. */
export function stepChoirMirrors(w: World): void {
  if (!w.enemies.some(isMirror)) return;
  const real = realChoir(w);
  if (!real) dissolve(w);
  w.enemies = w.enemies.filter((o) => !(isMirror(o) && o.state === "gone"));
}

/** The closing chord, for the view: centre, radius, gap angle and half-width, and whether it is still a warning. */
export function chordOf(e: Enemy): { x: number; y: number; r: number; gap: number; half: number; warn: boolean } | null {
  if (e.kind !== "choir" || !e.boss || e.sx <= 0) return null;
  return { x: e.tx, y: e.ty, r: e.sx, gap: e.ax, half: C.chord.gap, warn: e.ay > 0 };
}

