import * as THREE from "three";
import { ROOM, WEEKLY_BOSSES } from "../game/config";
import type { Enemy, World } from "../game/state";
import { hierophantBeat } from "../game/weekly/hierophant";
import { bobAt, CELL, magistrateView } from "../game/weekly/magistrate";
import { heraldView } from "../game/weekly/herald";

/**
 * The view's part of the three rhythm masters of the weekly rush:
 *
 * - The Bell Hierophant's count: four lamps on the floor round it, the lit
 *   one the beat it is on, the downbeat larger; a lamp under each bell post
 *   that fills toward its toll on the third beat; the great bell falling.
 * - The Clockwork Magistrate's docket (faint lines on the floor), its
 *   pendulum (path, rod and weight), and the new aim of bolts it holds.
 * - The Storm Herald's rods, the eye of the storm (the room darkened round a
 *   calm circle, a ring closing on it to count down), and its second storm.
 *
 * Everything is unlit and pooled: no lights are added. Hidden in cutscenes.
 */

const H = WEEKLY_BOSSES.hierophant;
const M = WEEKLY_BOSSES.magistrate;
const S = WEEKLY_BOSSES.herald;

/** A pool of meshes sharing one geometry, each with its own unlit material. */
class Pool {
  private items: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial }[] = [];
  private used = 0;
  constructor(
    private parent: THREE.Group,
    private geo: THREE.BufferGeometry,
    private flat: boolean,
    private additive: boolean,
    /** Solid things (a bell, a rod, a weight) take the room's light; marks and glows do not. */
    private lit = false,
  ) {}
  begin(): void {
    this.used = 0;
  }
  /** Place the next mesh: a flat one lies on the floor at height h; a solid one stands with its base at h. */
  next(x: number, h: number, y: number, sx: number, sy: number, sz: number, color: number, opacity: number): THREE.Mesh {
    let it = this.items[this.used];
    if (!it) {
      const mat = this.lit
        ? new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.5, transparent: true, side: THREE.DoubleSide })
        : new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: this.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const mesh = new THREE.Mesh(this.geo, mat);
      if (this.flat) mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 2;
      this.parent.add(mesh);
      it = { mesh, mat };
      this.items.push(it);
    }
    this.used += 1;
    it.mesh.visible = true;
    it.mesh.position.set(x, h, y);
    it.mesh.scale.set(sx, sy, sz);
    // A reused mesh forgets the turn it was last given.
    if (this.flat) it.mesh.rotation.set(-Math.PI / 2, 0, 0);
    else it.mesh.rotation.set(0, 0, 0);
    it.mat.color.setHex(color);
    it.mat.opacity = Math.max(0, Math.min(1, opacity));
    return it.mesh;
  }
  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].mesh.visible = false;
  }
  dispose(): void {
    this.geo.dispose();
    for (const it of this.items) it.mat.dispose();
  }
}

export class RhythmView {
  private group = new THREE.Group();
  private discs: Pool;
  private rings: Pool;
  private quads: Pool;
  /** The room outside the eye of the storm: a ring from radius 1 out far past the walls. */
  private dark: Pool;
  private shades: Pool;
  private boxes: Pool;
  private balls: Pool;
  private sparks: Pool;
  private bells: Pool;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.discs = new Pool(this.group, new THREE.CircleGeometry(1, 32), true, true);
    this.rings = new Pool(this.group, new THREE.RingGeometry(0.88, 1, 56), true, true);
    this.quads = new Pool(this.group, new THREE.PlaneGeometry(1, 1), true, true);
    this.dark = new Pool(this.group, new THREE.RingGeometry(1, 14, 64), true, false);
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    this.shades = new Pool(this.group, new THREE.CircleGeometry(1, 32), true, false);
    this.boxes = new Pool(this.group, box, false, false, true);
    this.balls = new Pool(this.group, new THREE.SphereGeometry(1, 14, 10), false, false, true);
    this.sparks = new Pool(this.group, new THREE.SphereGeometry(1, 10, 8), false, true);
    // The great bell: a hollow bronze cone, base down.
    const bell = new THREE.CylinderGeometry(0.42, 1, 1.25, 20, 1, true);
    bell.translate(0, 0.62, 0);
    this.bells = new Pool(this.group, bell, false, false, true);
  }

  private pools(): Pool[] {
    return [this.discs, this.rings, this.quads, this.dark, this.shades, this.boxes, this.balls, this.sparks, this.bells];
  }

  dispose(): void {
    for (const p of this.pools()) p.dispose();
    this.group.parent?.remove(this.group);
  }

  sync(w: World, clock: number, alpha: number): void {
    const show = w.mode === "gate" && !w.cutscene && !w.practice;
    this.group.visible = show;
    if (!show) return;
    for (const p of this.pools()) p.begin();
    const calm = w.settings.reduceFlash;
    const at = (e: Enemy) => ({ x: (e.px ?? e.x) + (e.x - (e.px ?? e.x)) * alpha, y: (e.py ?? e.y) + (e.y - (e.py ?? e.y)) * alpha });
    let bellBeat = -1;
    let bellK = 0;
    for (const e of w.enemies) {
      if (e.hp <= 0) continue;
      if (e.kind === "hierophant") {
        const b = hierophantBeat(e);
        bellBeat = b.beat;
        bellK = b.k;
        this.drawCount(at(e), e.radius, b.beat, b.k, calm);
        for (const n of b.notes) this.aim(n, 0xffd060, 170);
        if (b.drop) this.drawGreatBell(b.drop, clock);
      } else if (e.kind === "magistrate") this.drawMagistrate(e, clock, calm);
      else if (e.kind === "herald") this.drawHerald(e, clock, calm);
    }
    // Each bell post's lamp fills through the second beat and flares as it tolls on the third.
    if (bellBeat >= 0) {
      for (const e of w.enemies) {
        if (e.kind !== "bell" || e.hp <= 0) continue;
        const fill = bellBeat === 1 ? bellK : bellBeat === 2 ? 1 : 0;
        this.rings.next(e.x, 1.6, e.y, e.radius + 16, e.radius + 16, 1, 0xffd060, 0.35 + 0.5 * fill);
        if (fill > 0) this.discs.next(e.x, 1.4, e.y, (e.radius + 14) * fill, (e.radius + 14) * fill, 1, 0xffb030, 0.22 * fill);
      }
    }
    for (const p of this.pools()) p.end();
  }

  /** Four lamps round the Hierophant: the beat it is on lit, the downbeat larger, and a soft pulse on each beat. */
  private drawCount(p: { x: number; y: number }, radius: number, beat: number, k: number, calm: boolean): void {
    const r = radius + 44;
    this.rings.next(p.x, 1.5, p.y, r, r, 1, 0xffd060, 0.25);
    for (let i = 0; i < H.measure; i++) {
      // Lamps run clockwise from the one nearest the camera, the downbeat, so it is never hidden behind the figure.
      const a = Math.PI / 2 + (i / H.measure) * Math.PI * 2;
      const lit = i === beat;
      const size = (i === 0 ? 11 : 7) * (lit ? 1.25 : 1);
      this.discs.next(p.x + Math.cos(a) * r, 1.8, p.y + Math.sin(a) * r, size, size, 1, i === 0 ? 0xffe090 : 0xffc040, lit ? 0.95 : 0.22);
    }
    if (!calm) {
      const pulse = r + 30 * k;
      this.rings.next(p.x, 1.6, p.y, pulse, pulse, 1, 0xffd060, 0.35 * (1 - k));
    }
  }

  /** The great bell, high over its mark and falling to land as the warning ends. */
  private drawGreatBell(drop: { x: number; y: number; t: number; total: number }, clock: number): void {
    const k = 1 - drop.t / drop.total;
    // Kept small and faint while it is high, so it never hides the floor it is falling on.
    const size = H.great.radius * 0.38;
    const h = 420 * (1 - k * k);
    const m = this.bells.next(drop.x, h, drop.y, size, size, size, 0xb08a3c, 0.3 + 0.65 * k * k);
    m.rotation.z = Math.sin(clock * 3) * 0.05 * (1 - k);
    // Its shadow darkens as it comes.
    this.shades.next(drop.x, 1.3, drop.y, size * (0.6 + 0.4 * k), size * (0.6 + 0.4 * k), 1, 0x000000, 0.15 + 0.4 * k);
    this.rings.next(drop.x, 1.9, drop.y, size * 0.9, size * 0.9, 1, 0xffd060, 0.3 + 0.5 * k);
  }

  private drawMagistrate(e: Enemy, clock: number, calm: boolean): void {
    // The docket: faint gold lines between the cells.
    for (let c = 1; c < M.cols; c++) this.quads.next(c * CELL.w, 1.2, ROOM.h / 2, 3, ROOM.h, 1, 0xffc040, 0.1);
    for (let r = 1; r < M.rows; r++) this.quads.next(ROOM.w / 2, 1.2, r * CELL.h, ROOM.w, 3, 1, 0xffc040, 0.1);

    const view = magistrateView(e);
    for (const s of view.held) {
      // The bolt's new aim, drawn while it hangs, and a clock ring round it.
      this.aim(s, 0xffc040, 260);
      if ((s.wait ?? 0) > 0) this.rings.next(s.x, 2.4, s.y, 18, 18, 1, 0xffe0a0, 0.7);
    }

    const pend = view.pendulum;
    if (!pend) return;
    const P = M.pendulum;
    const bob = pend.phase === "swing" ? bobAt(pend.clock) : bobAt(0);
    const warn = pend.phase === "warn";
    const swing = pend.phase === "swing";
    // Its path across the floor: a row of marks along the arc, reddening while it is warned and swinging.
    const pathHue = swing || warn ? 0xff5040 : 0x8a7a60;
    const flick = warn && !calm ? 0.5 + 0.5 * Math.abs(Math.sin(clock * 8)) : 1;
    const pathOp = (swing ? 0.35 : warn ? 0.45 : 0.12) * flick;
    for (let i = 0; i <= 24; i++) {
      const a = -P.arc + (i / 24) * P.arc * 2;
      const x = ROOM.w / 2 + Math.sin(a) * P.length;
      const y = P.pivotY + Math.cos(a) * P.length;
      if (y < 0) continue;
      this.discs.next(x, 1.3, y, 9, 9, 1, pathHue, pathOp);
    }
    // The rod, from high over the top wall down to the weight.
    const top = { x: ROOM.w / 2, y: P.pivotY, h: 380 };
    const dx = bob.x - top.x;
    const dz = bob.y - top.y;
    const dh = 40 - top.h;
    const len = Math.hypot(dx, dz, dh);
    const rod = this.boxes.next(top.x, top.h, top.y, 5, len, 5, 0x6a5a40, 1);
    rod.lookAt(bob.x, 40, bob.y);
    rod.rotateX(Math.PI / 2);
    rod.position.set(top.x, top.h, top.y);
    // The weight: a heavy brass drum, glowing at its rim while it can hurt.
    this.balls.next(bob.x, 40, bob.y, P.bob * 0.85, P.bob * 0.55, P.bob * 0.85, swing ? 0xc8a050 : 0x6a5a40, 1);
    this.rings.next(bob.x, 1.6, bob.y, P.bob, P.bob, 1, swing ? 0xff4030 : 0xffc040, swing ? 0.8 : 0.3 * flick);
  }

  /** A line on the floor from a hanging bolt along the way it will fly. */
  private aim(s: { x: number; y: number; vx: number; vy: number; wait?: number }, color: number, len: number): void {
    if ((s.wait ?? 0) <= 0) return;
    const a = Math.atan2(s.vy, s.vx);
    const m = this.quads.next(s.x + (Math.cos(a) * len) / 2, 2.2, s.y + (Math.sin(a) * len) / 2, len, 4, 1, color, 0.45);
    m.rotation.z = -a;
  }

  private drawHerald(e: Enemy, clock: number, calm: boolean): void {
    const view = heraldView(e);
    for (const s of view.sparks) this.aim(s, 0x9fd0ff, 150);
    for (const r of view.rods) {
      // A tall iron rod with a crackling tip; it fades in its last second.
      const fade = Math.min(1, r.life);
      this.boxes.next(r.x, 0, r.y, 6, 92, 6, 0x4a5060, fade);
      const spark = calm ? 0.8 : 0.6 + 0.4 * Math.abs(Math.sin(clock * 17 + r.x));
      this.sparks.next(r.x, 92, r.y, 7, 7, 7, 0xbfe0ff, spark * fade);
      this.rings.next(r.x, 1.6, r.y, 22, 22, 1, 0x9fd0ff, 0.6 * fade);
    }
    const eye = view.eye;
    if (eye) {
      const k = 1 - eye.t / eye.total;
      // The room outside the eye goes dark; the eye stays clear.
      this.dark.next(eye.x, 1.1, eye.y, S.eye.radius, S.eye.radius, 1, 0x05070f, 0.35 + 0.25 * k);
      this.rings.next(eye.x, 2, eye.y, S.eye.radius, S.eye.radius, 1, 0xdff0ff, 0.95);
      this.discs.next(eye.x, 1.2, eye.y, S.eye.radius, S.eye.radius, 1, 0x9fd0ff, 0.08);
      // A ring closing on the eye's edge counts down to the strike.
      const r = S.eye.radius + 160 * (1 - k);
      this.rings.next(eye.x, 2.1, eye.y, r, r, 1, 0xff5a60, 0.5 + 0.4 * k);
    }
    const st = view.storm;
    if (st) {
      // A low dark cloud with its shadow, flickering now and then.
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + clock * 0.4;
        this.balls.next(st.x + Math.cos(a) * 46, 170 + (i % 2) * 14, st.y + Math.sin(a) * 30, 52, 26, 40, 0x2a2e3a, 0.85);
      }
      this.balls.next(st.x, 182, st.y, 60, 30, 48, 0x343a48, 0.9);
      const flash = !calm && Math.sin(clock * 5.3) > 0.96 ? 0.6 : 0.12;
      this.discs.next(st.x, 1.2, st.y, 90, 90, 1, 0x9fd0ff, flash * 0.5);
      this.rings.next(st.x, 1.4, st.y, 90, 90, 1, 0x9fd0ff, 0.3);
    }
  }
}
