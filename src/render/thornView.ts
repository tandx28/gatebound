import * as THREE from "three";
import { ROOM, WEEKLY_BOSSES } from "../game/config";
import { budOf, SPROUT_LABEL } from "../game/weekly/thornmother";
import type { World } from "../game/state";

/**
 * The Thornmother's growth, drawn: seeds lying on the floor before their root
 * circle shows, thorn patches rising where roots erupted, the hedge of her
 * last stage closing in from the walls with its next reach marked ahead of
 * it, and the bud's time left as a ring that tightens round it. The root
 * circles themselves are ordinary zones, drawn by scene3d. No lights are
 * added; the thorns are lit by the room. Hidden in cutscenes and outside gates.
 */

const T = WEEKLY_BOSSES.thornmother;
/** Thorn spikes in one patch, and the most spikes the hedge may show. */
const PER_PATCH = 9;
const MAX_PATCH_SPIKES = PER_PATCH * 20;
const MAX_HEDGE_SPIKES = 560;
const MAX_SEEDS = 24;

/** A pool of flat ground meshes sharing one geometry, each with its own material. */
class Flats {
  private items: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private used = 0;
  constructor(
    private parent: THREE.Group,
    private geo: THREE.BufferGeometry,
    private additive: boolean,
  ) {}
  begin(): void {
    this.used = 0;
  }
  place(x: number, y: number, h: number, sx: number, sy: number, color: number, opacity: number, turn = 0): void {
    let it = this.items[this.used];
    if (!it) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: this.additive ? THREE.AdditiveBlending : THREE.NormalBlending });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      this.parent.add(mesh);
      it = { mesh, mat };
      this.items.push(it);
    }
    this.used += 1;
    it.mesh.visible = true;
    it.mesh.position.set(x, h, y);
    it.mesh.rotation.z = turn;
    it.mesh.scale.set(sx, sy, 1);
    it.mat.color.setHex(color);
    it.mat.opacity = Math.max(0, Math.min(1, opacity));
  }
  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].mesh.visible = false;
  }
}

/** A fixed scatter in [0, 1) from an integer, so each spike keeps its place frame to frame. */
const hash = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

export class ThornView {
  private group = new THREE.Group();
  private glow: Flats;
  private ground: Flats;
  private bands: Flats;
  private patchSpikes: THREE.InstancedMesh;
  private hedgeSpikes: THREE.InstancedMesh;
  private seeds: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private e = new THREE.Euler();

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.glow = new Flats(this.group, new THREE.RingGeometry(0.86, 1, 48), true);
    this.ground = new Flats(this.group, new THREE.CircleGeometry(1, 32), false);
    this.bands = new Flats(this.group, new THREE.PlaneGeometry(1, 1), false);
    // Thorns: a narrow four-sided cone, dark bark-green with a paler tip from the light.
    const spike = new THREE.ConeGeometry(1, 1, 4);
    spike.translate(0, 0.5, 0);
    const bark = new THREE.MeshStandardMaterial({ color: 0x2f4a1e, roughness: 0.85 });
    this.patchSpikes = new THREE.InstancedMesh(spike, bark, MAX_PATCH_SPIKES);
    this.hedgeSpikes = new THREE.InstancedMesh(spike, new THREE.MeshStandardMaterial({ color: 0x263c18, roughness: 0.9 }), MAX_HEDGE_SPIKES);
    // A seed: a small olive pod with a faint glow of its own so it reads on dark floors.
    const pod = new THREE.SphereGeometry(1, 10, 8);
    this.seeds = new THREE.InstancedMesh(pod, new THREE.MeshStandardMaterial({ color: 0x6a7a2a, roughness: 0.5, emissive: 0x3a5a10, emissiveIntensity: 0.6 }), MAX_SEEDS);
    for (const im of [this.patchSpikes, this.hedgeSpikes, this.seeds]) {
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = true;
      this.group.add(im);
    }
  }

  private put(im: THREE.InstancedMesh, i: number, x: number, h: number, y: number, r: number, height: number, lean: number, turn: number): void {
    this.e.set(lean * Math.cos(turn), 0, lean * Math.sin(turn));
    this.q.setFromEuler(this.e);
    this.v.set(x, h, y);
    this.s.set(r, height, r);
    this.m.compose(this.v, this.q, this.s);
    im.setMatrixAt(i, this.m);
  }

  sync(w: World, clock: number): void {
    const th = w.thorns;
    const show = w.mode === "gate" && !w.cutscene && !w.practice;
    this.group.visible = show;
    if (!show) return;
    this.glow.begin();
    this.ground.begin();
    this.bands.begin();
    const calm = w.settings.reduceFlash;

    // Seeds lying still: a pod on the floor and a slow green ring, so the hunter sees where roots will come.
    let n = 0;
    for (const s of th.seeds) {
      if (n >= MAX_SEEDS) break;
      const bob = calm ? 0 : Math.sin(clock * 9 + s.x) * 1.2;
      this.put(this.seeds, n++, s.x, 5 + bob, s.y, 6, 6, 0, 0);
      const k = calm ? 0.6 : 0.5 + 0.3 * Math.sin(clock * 10 + s.y);
      this.glow.place(s.x, s.y, 1.4, s.radius * 0.45, s.radius * 0.45, 0x9fe060, k);
    }
    this.seeds.count = n;
    this.seeds.instanceMatrix.needsUpdate = true;

    // Thorn patches: a dark stain while the roots are still coming, spikes once they are up, sinking as they fade.
    n = 0;
    th.patches.forEach((p, idx) => {
      const age = p.total - p.life;
      const grown = Math.min(1, Math.max(0, (age - T.seeds.warn) / 0.25));
      const fade = Math.min(1, p.life / 0.6);
      this.ground.place(p.x, p.y, 0.9, p.radius, p.radius, 0x18240e, (0.25 + 0.4 * grown) * fade);
      if (grown > 0) this.glow.place(p.x, p.y, 1.1, p.radius, p.radius, 0x6a9a30, 0.35 * fade);
      const seed = Math.round(p.x * 7 + p.y * 13) + idx * 31;
      for (let i = 0; i < PER_PATCH && n < MAX_PATCH_SPIKES; i++) {
        const a = hash(seed + i) * Math.PI * 2;
        const r = Math.sqrt(hash(seed + i + 50)) * p.radius * 0.85;
        const tall = (16 + hash(seed + i + 90) * 16) * grown * fade;
        if (tall <= 0.5) continue;
        this.put(this.patchSpikes, n++, p.x + Math.cos(a) * r, 0, p.y + Math.sin(a) * r, 3.2, tall, 0.35 * hash(seed + i + 7), a);
      }
    });
    this.patchSpikes.count = n;
    this.patchSpikes.instanceMatrix.needsUpdate = true;

    // The hedge: a dark band from every wall to its edge, a row of thorns along the edge, and
    // a pale line where the edge will be a moment from now while it is still growing.
    n = 0;
    const inset = th.hedge;
    if (inset > 1) {
      const W = ROOM.w;
      const H = ROOM.h;
      this.bands.place(W / 2, inset / 2, 0.8, W, inset, 0x111a0a, 0.78);
      this.bands.place(W / 2, H - inset / 2, 0.8, W, inset, 0x111a0a, 0.78);
      this.bands.place(inset / 2, H / 2, 0.8, inset, H - inset * 2, 0x111a0a, 0.78);
      this.bands.place(W - inset / 2, H / 2, 0.8, inset, H - inset * 2, 0x111a0a, 0.78);
      if (th.hedge < th.hedgeTo) {
        const next = Math.min(th.hedgeTo, inset + T.hedge.speed * T.hedge.lead);
        const k = calm ? 0.55 : 0.4 + 0.25 * Math.sin(clock * 5);
        const thick = 4;
        this.bands.place(W / 2, next, 1.2, W - next * 2, thick, 0xc8ff70, k);
        this.bands.place(W / 2, H - next, 1.2, W - next * 2, thick, 0xc8ff70, k);
        this.bands.place(next, H / 2, 1.2, thick, H - next * 2, 0xc8ff70, k);
        this.bands.place(W - next, H / 2, 1.2, thick, H - next * 2, 0xc8ff70, k);
      }
      // Spikes in rows through the band, the tallest at its edge.
      const rows = Math.min(4, Math.ceil(inset / 40));
      for (let row = 0; row < rows && n < MAX_HEDGE_SPIKES; row++) {
        const d = inset - 8 - row * 34;
        if (d < 4) break;
        const spacing = 30 + row * 6;
        const edge = (x0: number, y0: number, x1: number, y1: number, base: number) => {
          const len = Math.hypot(x1 - x0, y1 - y0);
          const count = Math.floor(len / spacing);
          for (let i = 0; i <= count && n < MAX_HEDGE_SPIKES; i++) {
            const f = count ? i / count : 0;
            const jitter = (hash(base + i) - 0.5) * 10;
            const x = x0 + (x1 - x0) * f + jitter;
            const y = y0 + (y1 - y0) * f + (hash(base + i + 3) - 0.5) * 10;
            const tall = (row === 0 ? 34 : 24) + hash(base + i + 11) * 14;
            this.put(this.hedgeSpikes, n++, x, 0, y, row === 0 ? 4.5 : 4, tall, 0.4, Math.atan2(H / 2 - y, W / 2 - x));
          }
        };
        edge(d, d, W - d, d, 1000 + row * 400);
        edge(d, H - d, W - d, H - d, 2000 + row * 400);
        edge(d, d, d, H - d, 3000 + row * 400);
        edge(W - d, d, W - d, H - d, 4000 + row * 400);
      }
    }
    this.hedgeSpikes.count = n;
    this.hedgeSpikes.instanceMatrix.needsUpdate = true;

    // The bud: a ring that tightens as the bloom's time runs out, green turning to red.
    const bud = budOf(w);
    const mother = w.enemies.find((e) => e.kind === "thornmother" && e.state === "bloom");
    if (bud && mother) {
      const left = Math.max(0, Math.min(1, mother.t / T.bloom.time));
      const r = bud.radius + 14 + 46 * left;
      const color = left > 0.5 ? 0xb8ff70 : left > 0.25 ? 0xffd84a : 0xff5a60;
      this.glow.place(bud.x, bud.y, 1.6, r, r, color, 0.95);
      this.glow.place(bud.x, bud.y, 1.5, bud.radius + 60, bud.radius + 60, 0xb8ff70, 0.25);
      // A faint thread from her to the bud she is feeding.
      const dx = bud.x - mother.x;
      const dy = bud.y - mother.y;
      const len = Math.hypot(dx, dy);
      this.bands.place((bud.x + mother.x) / 2, (bud.y + mother.y) / 2, 1.0, len, 3, 0x9fe060, calm ? 0.35 : 0.25 + 0.15 * Math.sin(clock * 8), -Math.atan2(dy, dx));
    }
    // Sproutlings wear a small green ring, so they read as hers among other masters' things.
    for (const e of w.enemies) if (e.label === SPROUT_LABEL && e.hp > 0) this.glow.place(e.x, e.y, 1.3, e.radius + 6, e.radius + 6, 0x8fd05a, 0.6);

    this.glow.end();
    this.ground.end();
    this.bands.end();
  }
}
