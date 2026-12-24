import * as THREE from "three";
import { WEEKLY_BOSSES } from "../game/config";
import type { Enemy, Fx, World } from "../game/state";
import { FORGE } from "../game/weekly/forgeheart";
import { TIDE } from "../game/weekly/tidewarden";

/**
 * What the three arena-shaping weekly masters do to the floor, drawn in 3D:
 * the Tidewarden's whirlpool and the crests its water bars rise in, the
 * Gravewyrm's tremor under the floor and the trail behind it, Forgeheart's
 * breath being drawn in, its open core and the meteors falling while it is
 * open, and the fire of its cracks.
 *
 * Read-only on the world. Pooled meshes, hidden when unused; no lights.
 * Visual randomness uses Math.random, never the game's dice. Nothing of it
 * shows in a cutscene, and nothing pulses with the reduce-flash setting on.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const hex = (css: string): number => new THREE.Color(css).getHex();

/** Meshes sharing one shape, taken frame by frame and hidden when not wanted. */
class Pool {
  private items: THREE.Mesh[] = [];
  private used = 0;
  constructor(
    private parent: THREE.Object3D,
    private geo: THREE.BufferGeometry,
    private additive = true,
    private map: THREE.Texture | null = null,
  ) {}
  begin(): void {
    this.used = 0;
  }
  next(color: number, opacity: number): THREE.Mesh {
    let m = this.items[this.used];
    if (!m) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, map: this.map, blending: this.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      m = new THREE.Mesh(this.geo, mat);
      m.frustumCulled = false;
      this.parent.add(m);
      this.items.push(m);
    }
    this.used += 1;
    m.visible = true;
    m.position.set(0, 0, 0);
    m.rotation.set(0, 0, 0);
    m.scale.set(1, 1, 1);
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.color.setHex(color);
    mat.opacity = clamp01(opacity);
    return m;
  }
  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false;
  }
  dispose(): void {
    this.geo.dispose();
    this.map?.dispose();
    for (const m of this.items) (m.material as THREE.Material).dispose();
  }
}

/** A soft round spot, full in the middle and gone at the edge. */
function softSpot(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.55, "rgba(255,255,255,0.8)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Small drifting points: spray, dust, embers. */
class Motes {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private items: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; c: THREE.Color }[] = [];
  constructor(private max: number) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({ size: 5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: number): void {
    if (this.items.length >= this.max) return;
    this.items.push({ x, y, z, vx, vy, vz, life, max: life, c: new THREE.Color(color) });
  }
  step(dt: number): void {
    let kept = 0;
    for (const m of this.items) {
      m.life -= dt;
      if (m.life <= 0) continue;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      this.items[kept++] = m;
    }
    this.items.length = kept;
    this.items.forEach((m, i) => {
      const a = clamp01(m.life / m.max) * clamp01((m.max - m.life) * 8);
      this.pos.set([m.x, m.y, m.z], i * 3);
      this.col.set([m.c.r * a, m.c.g * a, m.c.b * a], i * 3);
    });
    const geo = this.points.geometry;
    geo.setDrawRange(0, this.items.length);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }
  clear(): void {
    this.items.length = 0;
  }
  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

const WATER = 0x6fd0ff;
const FOAM = 0xe8f8ff;
const EARTH = 0x5a4a38;
const EMBER = 0xff7a2a;

export class ShaperFx {
  private group = new THREE.Group();
  private box: Pool;
  private earthBox: Pool;
  private thinRing: Pool;
  private disc: Pool;
  private darkDisc: Pool;
  private cone: Pool;
  private sphere: Pool;
  private chunk: Pool;
  /** Soft-edged discs: standing water (laid over, so overlaps merge rather than brighten) and glints on it. */
  private water: Pool;
  private soft: Pool;
  private motes = new Motes(500);
  /** Where each burrowed wyrm has been lately, newest last: the trail behind its tremor. */
  private trails = new Map<Enemy, { x: number; y: number; age: number }[]>();

  constructor(parent: THREE.Object3D) {
    parent.add(this.group);
    this.group.add(this.motes.points);
    this.box = new Pool(this.group, new THREE.BoxGeometry(1, 1, 1));
    this.earthBox = new Pool(this.group, new THREE.BoxGeometry(1, 1, 1), false);
    this.thinRing = new Pool(this.group, new THREE.RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2));
    this.disc = new Pool(this.group, new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2));
    this.darkDisc = new Pool(this.group, new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), false);
    this.cone = new Pool(this.group, new THREE.ConeGeometry(1, 1, 7));
    this.sphere = new Pool(this.group, new THREE.SphereGeometry(1, 14, 10));
    this.chunk = new Pool(this.group, new THREE.DodecahedronGeometry(1, 0), false);
    const spot = softSpot();
    this.water = new Pool(this.group, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), false, spot);
    this.soft = new Pool(this.group, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), true, spot);
  }

  private pools(): Pool[] {
    return [this.box, this.earthBox, this.thinRing, this.disc, this.darkDisc, this.cone, this.sphere, this.chunk, this.water, this.soft];
  }

  dispose(): void {
    for (const p of this.pools()) p.dispose();
    this.motes.dispose();
    this.group.parent?.remove(this.group);
  }

  /** Draw this frame. `clock` is the view's own ever-rising time. */
  sync(w: World, dt: number, clock: number): void {
    for (const p of this.pools()) p.begin();
    if (w.cutscene) {
      this.motes.clear();
      this.trails.clear();
    } else {
      const calm = w.settings.reduceFlash;
      for (const f of w.fx) {
        if (f.kind === "crest") this.crest(f);
        else if (f.kind === "flare") this.flare(f, calm);
      }
      for (const patch of w.patches) if (patch.look === "shallows") this.shallows(patch.x, patch.y, patch.radius, patch.life, clock, calm);
      for (const e of w.enemies) {
        if (e.kind === "tidewarden") this.tidewarden(e, clock, calm);
        else if (e.kind === "gravewyrm") this.gravewyrm(e, dt, clock);
        else if (e.kind === "forgeheart") this.forgeheart(w, e, clock, calm);
      }
      for (const e of this.trails.keys()) if (!w.enemies.includes(e)) this.trails.delete(e);
    }
    for (const p of this.pools()) p.end();
    this.motes.step(dt);
  }

  /** A box stretched along the floor from one point to another, `width` across and `height` tall. */
  private wall(pool: Pool, color: number, opacity: number, x1: number, z1: number, x2: number, z2: number, width: number, height: number, lift = 0): void {
    const m = pool.next(color, opacity);
    const len = Math.hypot(x2 - x1, z2 - z1);
    m.position.set((x1 + x2) / 2, lift + height / 2, (z1 + z2) / 2);
    m.scale.set(Math.max(1, len), Math.max(0.5, height), Math.max(1, width));
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  }

  /** A bar landing: water rises as a crest with foam on top, earth heaves, fire leaps. */
  private crest(f: Fx): void {
    const k = clamp01(f.t / f.total);
    const rise = Math.sin((1 - k) * Math.PI);
    const x2 = f.x2 ?? f.x;
    const y2 = f.y2 ?? f.y;
    const c = hex(f.color);
    if (c === hex("#8a7458")) {
      // A slab of floor drops and its dust rises: a dark heave, settling.
      this.wall(this.earthBox, EARTH, 0.85 * k, f.x, f.y, x2, y2, f.radius * 1.8, 18 * rise);
      if (Math.random() < 0.6) this.motes.add(f.x + (x2 - f.x) * Math.random(), 6, f.y + (y2 - f.y) * Math.random(), (Math.random() - 0.5) * 40, 40 + Math.random() * 40, (Math.random() - 0.5) * 40, 0.6, 0x9a8468);
      return;
    }
    const water = c === hex("#6fd0ff");
    const tall = water ? 70 : 46;
    // Held back: a wave comes as a dozen of these at once, and must not white out the floor.
    this.wall(this.box, c, 0.26 * rise, f.x, f.y, x2, y2, f.radius * 1.2, tall * rise);
    this.wall(this.box, water ? FOAM : 0xffd070, 0.3 * rise, f.x, f.y, x2, y2, f.radius * 0.35, 4, tall * rise);
    if (Math.random() < 0.7) {
      const t = Math.random();
      this.motes.add(f.x + (x2 - f.x) * t, tall * rise, f.y + (y2 - f.y) * t, (Math.random() - 0.5) * 60, 60 + Math.random() * 60, (Math.random() - 0.5) * 60, 0.5, water ? FOAM : 0xffb04a);
    }
  }

  /** Fire bursting from the floor: tongues of flame round a hot core. */
  private flare(f: Fx, calm: boolean): void {
    const k = clamp01(f.t / f.total);
    const rise = Math.sin((1 - k) * Math.PI);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + f.x * 0.1;
      const r = i === 0 ? 0 : f.radius * 0.45;
      const h = (i === 0 ? 70 : 40) * rise;
      const m = this.cone.next(i === 0 ? 0xffd070 : EMBER, (calm ? 0.55 : 0.8) * k);
      m.scale.set(i === 0 ? 12 : 8, Math.max(0.5, h), i === 0 ? 12 : 8);
      m.position.set(f.x + Math.cos(a) * r, h / 2, f.y + Math.sin(a) * r);
    }
    if (Math.random() < 0.5) this.motes.add(f.x, 10, f.y, (Math.random() - 0.5) * 50, 120 + Math.random() * 80, (Math.random() - 0.5) * 50, 0.7, 0xffb04a);
  }

  /** Flood water left standing: soft discs that run together into one sheet, a glint moving on it. */
  private shallows(x: number, y: number, r: number, life: number, clock: number, calm: boolean): void {
    const k = clamp01(life / 0.6) * clamp01((WEEKLY_BOSSES.tidewarden.flood.shallows - life) / 0.3);
    const m = this.water.next(0x2a7ab0, 0.42 * k);
    m.scale.set(r * 1.35, 1, r * 1.35);
    m.position.set(x, 1.3, y);
    const glint = this.soft.next(0x9fe0ff, (calm ? 0.12 : 0.1 + 0.06 * Math.sin(clock * 2 + x * 0.05)) * k);
    glint.scale.set(r * 0.5, 1, r * 0.5);
    glint.position.set(x + Math.sin(clock * 0.8 + y) * r * 0.3, 1.6, y + Math.cos(clock * 0.7 + x) * r * 0.3);
  }

  /** The whirlpool: water turning round its heart, the edge of its pull marked faintly. */
  private tidewarden(e: Enemy, clock: number, calm: boolean): void {
    const h = WEEKLY_BOSSES.tidewarden.whirl;
    if (e.extraCd !== TIDE.whirl || e.ay >= h.time) return;
    const k = clamp01(e.ay / 0.4) * clamp01((h.time - e.ay) / 0.3);
    const spin = clock * (calm ? 1.2 : 2.2);
    const edge = this.thinRing.next(WATER, 0.4 * k);
    edge.scale.set(h.radius, 1, h.radius);
    edge.position.set(e.tx, 1.5, e.ty);
    // Three arms of water curling in toward the heart.
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i < 12; i++) {
        const f = i / 12;
        const r = h.radius * (1 - f) * 0.95 + 10;
        const a = spin + (arm / 3) * Math.PI * 2 + f * 3.2;
        const m = this.box.next(i % 3 === 0 ? FOAM : WATER, (0.18 + 0.3 * f) * k);
        m.scale.set(34 * (1 - f * 0.6), 2, 6);
        m.position.set(e.tx + Math.cos(a) * r, 2.5, e.ty + Math.sin(a) * r);
        m.rotation.y = -a - Math.PI / 2 + 0.5;
      }
    }
    if (Math.random() < 0.8) {
      const a = Math.random() * Math.PI * 2;
      const r = h.radius * (0.4 + 0.6 * Math.random());
      this.motes.add(e.tx + Math.cos(a) * r, 4, e.ty + Math.sin(a) * r, -Math.cos(a) * r * 0.9, 10, -Math.sin(a) * r * 0.9, 0.9, FOAM);
    }
  }

  /** The tremor of a burrowed wyrm (and its second, in the last stage), and the broken trail behind it. */
  private gravewyrm(e: Enemy, dt: number, clock: number): void {
    let trail = this.trails.get(e);
    if (e.state !== "vanish") {
      if (trail) this.trails.delete(e);
      return;
    }
    if (!trail) this.trails.set(e, (trail = []));
    for (const t of trail) t.age += dt;
    const last = trail[trail.length - 1];
    if (!last || Math.hypot(last.x - e.x, last.y - e.y) > 18) trail.push({ x: e.x, y: e.y, age: 0 });
    while (trail.length > 0 && trail[0].age > 1.6) trail.shift();
    // Broken ground behind it: churned earth, a few clods thrown up.
    trail.forEach((t, i) => {
      const k = 1 - t.age / 1.6;
      const m = this.darkDisc.next(0x5a4834, 0.7 * k);
      m.scale.set(18 + 12 * k, 1, 18 + 12 * k);
      m.position.set(t.x, 1.2, t.y);
      if (i % 2 === 0) {
        const c = this.chunk.next(0x7a6650, k);
        c.scale.setScalar(4 + 3 * k);
        c.position.set(t.x + ((i * 13) % 9) - 4, 2, t.y + ((i * 7) % 9) - 4);
        c.rotation.set(i, i * 2, 0);
      }
    });
    this.mound(e.x, e.y, clock);
    if (e.ax === 1) this.mound(e.sx, e.sy, clock + 1.7);
  }

  /** A heaving mound of earth with stones jostling on it. */
  private mound(x: number, y: number, clock: number): void {
    const base = this.darkDisc.next(0x6a5640, 0.9);
    base.scale.set(52, 1, 52);
    base.position.set(x, 1.4, y);
    // A ring of dust round it, so it can be followed across the floor at a glance.
    const dust = this.thinRing.next(0xd8b888, 0.55);
    dust.scale.set(62, 1, 62);
    dust.position.set(x, 1.8, y);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + clock * 0.7;
      const r = 12 + 22 * ((i * 37) % 10) / 10;
      const m = this.chunk.next(i % 2 ? 0x9a8468 : 0x7a6650, 1);
      const s = 7 + (i % 3) * 4;
      m.scale.set(s, s * 0.7, s);
      m.position.set(x + Math.cos(a) * r, 3 + Math.abs(Math.sin(clock * 14 + i * 1.7)) * 5, y + Math.sin(a) * r);
      m.rotation.set(clock * 3 + i, i, clock * 2);
    }
    if (Math.random() < 0.6) this.motes.add(x + (Math.random() - 0.5) * 40, 4, y + (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 30, 30 + Math.random() * 30, (Math.random() - 0.5) * 30, 0.7, 0x9a8468);
  }

  /** Breath drawn in as embers streaming to its mouth; the open core, and its meteors. */
  private forgeheart(w: World, e: Enemy, clock: number, calm: boolean): void {
    const F = WEEKLY_BOSSES.forgeheart;
    if (e.extraCd === FORGE.inhale && e.ay < F.inhale.time) {
      for (let i = 0; i < 3; i++) {
        const a = e.tx + (Math.random() - 0.5) * 1.4;
        const r = 160 + Math.random() * 260;
        const x = e.x + Math.cos(a) * r;
        const z = e.y + Math.sin(a) * r;
        const life = 0.6;
        this.motes.add(x, 10 + Math.random() * 40, z, (e.x - x) / life, (70 - 25) / life, (e.y - z) / life, life, i === 0 ? 0xffd070 : EMBER);
      }
    }
    if (e.extraCd !== FORGE.core) return;
    const pulse = calm ? 0.8 : 0.7 + 0.3 * Math.sin(clock * 6);
    const core = this.sphere.next(0xffd070, 0.85 * pulse);
    core.scale.setScalar(e.radius * 0.38);
    core.position.set(e.x + Math.cos(e.facing) * e.radius * 0.3, e.radius * 2.1, e.y + Math.sin(e.facing) * e.radius * 0.3);
    const halo = this.sphere.next(EMBER, 0.3 * pulse);
    halo.scale.setScalar(e.radius * 0.7);
    halo.position.copy(core.position);
    // A meteor over every blast it has called down, falling as the warning runs out.
    for (const z of w.zones) {
      if (z.owner !== e) continue;
      const k = clamp01(z.t / z.total);
      const hgt = 20 + k * 560;
      const ox = -k * 200;
      const star = this.sphere.next(0xffd890, 1);
      star.scale.setScalar(12);
      star.position.set(z.x + ox, hgt, z.y - k * 90);
      const trail = this.box.next(EMBER, 0.5);
      const tx = z.x + ox - 110;
      const ty = hgt + 300;
      const tz = z.y - k * 90 - 50;
      const len = Math.hypot(110, 300, 50);
      trail.position.set((star.position.x + tx) / 2, (hgt + ty) / 2, (star.position.z + tz) / 2);
      trail.scale.set(len, 6, 10);
      trail.rotation.set(0, -Math.atan2(tz - star.position.z, tx - star.position.x), Math.atan2(ty - hgt, Math.hypot(tx - star.position.x, tz - star.position.z)));
    }
  }
}
