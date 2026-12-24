import * as THREE from "three";
import { WEEKLY_BOSSES } from "../game/config";
import type { World } from "../game/state";
import { coneOf, landingOf, lungeOf } from "../game/weekly/duel";
import { chordOf } from "../game/weekly/choir";

/**
 * Floor telegraphs of the weekly rush's duellists and deceivers, read from
 * their bodies (src/game/weekly/duel.ts): Vesk's and Lumen's sword cones,
 * which fill from the master outward and are full the moment the blade
 * falls; the lines their lunges will run; Umbra's landing mark; Vesk's
 * guard; the Mirror Choir's closing chord with its one gap. All flat,
 * additive and pooled; nothing here is a light. Hidden in cutscenes by the
 * caller; steady instead of pulsing when flashes are reduced.
 */

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Meshes sharing one flat shape (already lying on the floor), reused frame to frame. */
class FlatPool {
  private items: THREE.Mesh[] = [];
  private used = 0;

  constructor(
    private parent: THREE.Object3D,
    readonly geo: THREE.BufferGeometry,
  ) {}

  begin(): void {
    this.used = 0;
  }

  /** The next marker at (x, y) on the floor, turned to `angle`, scaled `sx` along and `sz` across. */
  place(x: number, y: number, h: number, angle: number, sx: number, sz: number, color: number, opacity: number): void {
    let m = this.items[this.used];
    if (!m) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      m = new THREE.Mesh(this.geo, mat);
      m.frustumCulled = false;
      this.parent.add(m);
      this.items.push(m);
    }
    this.used += 1;
    m.visible = true;
    m.position.set(x, h, y);
    m.rotation.set(0, -angle, 0);
    m.scale.set(sx, 1, sz);
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.color.setHex(color);
    mat.opacity = clamp01(opacity);
  }

  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false;
  }

  dispose(): void {
    this.geo.dispose();
    for (const m of this.items) (m.material as THREE.Material).dispose();
  }
}

/** A flat ring sector from `inner` to 1, `half` either side of +X, lying on the floor. */
function sector(inner: number, half: number, segs = 28): THREE.BufferGeometry {
  return new THREE.RingGeometry(inner, 1, segs, 1, -half, half * 2).rotateX(-Math.PI / 2);
}

const ASH = 0xff7a30;
const RIPOSTE = 0xffd84a;
const LIGHT = 0xd8c060;
const SHADE = 0xb080ff;
const MIRROR = 0xc8d8ff;

export class MasterMarks {
  private group = new THREE.Group();
  /** Cone fills and rims, one pair of pools per half-angle in use. */
  private cones = new Map<string, { fill: FlatPool; rim: FlatPool; front: FlatPool }>();
  private band: FlatPool;
  private ring: FlatPool;
  private disc: FlatPool;
  /** The chord: a thin ring with its gap round +X. */
  private chord: FlatPool;

  constructor(parent: THREE.Object3D) {
    parent.add(this.group);
    this.band = new FlatPool(this.group, new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateX(-Math.PI / 2));
    this.ring = new FlatPool(this.group, new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2));
    this.disc = new FlatPool(this.group, new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2));
    const half = WEEKLY_BOSSES.choir.chord.gap;
    this.chord = new FlatPool(this.group, new THREE.RingGeometry(0.955, 1, 96, 1, half, Math.PI * 2 - half * 2).rotateX(-Math.PI / 2));
  }

  private conePools(half: number): { fill: FlatPool; rim: FlatPool; front: FlatPool } {
    const key = half.toFixed(2);
    let c = this.cones.get(key);
    if (!c) {
      c = { fill: new FlatPool(this.group, sector(0.12, half)), rim: new FlatPool(this.group, sector(0.95, half)), front: new FlatPool(this.group, sector(0.88, half)) };
      this.cones.set(key, c);
    }
    return c;
  }

  private pools(): FlatPool[] {
    const out = [this.band, this.ring, this.disc, this.chord];
    for (const c of this.cones.values()) out.push(c.fill, c.rim, c.front);
    return out;
  }

  /** Draw this frame's marks; `show` false (a cutscene, the plaza) hides them all. */
  sync(w: World, clock: number, show: boolean): void {
    for (const p of this.pools()) p.begin();
    if (show && w.mode === "gate") this.draw(w, clock);
    for (const p of this.pools()) p.end();
  }

  private draw(w: World, clock: number): void {
    const calm = w.settings.reduceFlash;
    for (const e of w.enemies) {
      const cone = coneOf(e);
      if (cone) {
        // The cone fills from the master outward; full, the blade falls.
        const color = e.kind === "lumen" ? LIGHT : e.sx === 3 ? RIPOSTE : ASH;
        const c = this.conePools(cone.half);
        c.fill.place(cone.x, cone.y, 1.8, cone.angle, cone.reach, cone.reach, color, 0.07 + 0.12 * cone.k);
        c.rim.place(cone.x, cone.y, 2.0, cone.angle, cone.reach, cone.reach, color, 0.75);
        const r = Math.max(8, cone.reach * cone.k);
        c.front.place(cone.x, cone.y, 2.2, cone.angle, r, r, 0xffffff, 0.35 + 0.4 * cone.k);
      }
      const line = lungeOf(e);
      if (line) {
        const color = e.kind === "lumen" ? LIGHT : ASH;
        this.band.place(line.x, line.y, 1.8, line.angle, line.len, line.width, color, 0.08 + 0.16 * line.k);
        // A bright core runs out along the line as the lunge comes.
        this.band.place(line.x, line.y, 2.1, line.angle, line.len * line.k, 4, 0xffffff, 0.7);
      }
      const land = landingOf(e);
      if (land) {
        const r = 40 + 60 * (1 - land.k);
        this.ring.place(land.x, land.y, 2.0, 0, r, r, SHADE, 0.85);
        this.disc.place(land.x, land.y, 1.8, 0, 40, 40, SHADE, 0.12 + 0.25 * land.k);
      }
      if (e.kind === "ashduelist" && e.state === "guard") {
        // The guard: a still ring of gold close round him. Strike it and he answers.
        const r = e.radius + 16 + (calm ? 0 : 2 * Math.sin(clock * 9));
        this.ring.place(e.x, e.y, 2.0, 0, r, r, RIPOSTE, calm ? 0.8 : 0.6 + 0.3 * Math.sin(clock * 9));
      }
      const chord = chordOf(e);
      if (chord) this.drawChord(chord, clock, calm);
    }
  }

  private drawChord(c: { x: number; y: number; r: number; gap: number; half: number; warn: boolean }, clock: number, calm: boolean): void {
    const r = Math.max(4, c.r);
    // Warned faint and breathing; closing, bright.
    const glow = c.warn ? (calm ? 0.45 : 0.3 + 0.2 * Math.sin(clock * 10)) : 0.9;
    this.chord.place(c.x, c.y, 2.0, c.gap, r, r, MIRROR, glow);
    // The gap's edges are marked with short white posts, so the way out reads at a glance.
    for (const s of [-1, 1]) {
      const a = c.gap + s * c.half;
      this.band.place(c.x + Math.cos(a) * (r - 14), c.y + Math.sin(a) * (r - 14), 2.3, a, 28, 4, 0xffffff, c.warn ? 0.5 : 0.85);
    }
  }

  dispose(): void {
    for (const p of this.pools()) p.dispose();
    this.group.parent?.remove(this.group);
  }
}
