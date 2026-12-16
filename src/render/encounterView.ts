import * as THREE from "three";
import { AFFIX, ENCOUNTER, ROOM } from "../game/config";
import { AFFIXES } from "../game/affixes";
import { escapePoint } from "../game/encounters";
import type { Enemy, World } from "../game/state";

/**
 * The view's part of gate variety: coloured rings under elites (one per
 * affix), a hasting or vampiric aura's reach, a shielded elite's ward, the
 * thief's gold ring and its way out, the collapsing floor's cracked and
 * fallen tiles, and the altar, chest, cart and vault themselves. It adds no
 * lights: everything is unlit or lit by the room's own. Hidden in cutscenes.
 */

const hex = (css: string) => new THREE.Color(css).getHex();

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
  place(x: number, y: number, h: number, sx: number, sy: number, color: number, opacity: number): void {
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
    it.mesh.scale.set(sx, sy, 1);
    it.mat.color.setHex(color);
    it.mat.opacity = Math.max(0, Math.min(1, opacity));
  }
  end(): void {
    for (let i = this.used; i < this.items.length; i++) this.items[i].mesh.visible = false;
  }
}

/** A prop built from boxes and cylinders: one group, shown or hidden as a whole. */
function box(w: number, h: number, d: number, color: number, y: number, mat?: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat ?? new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  m.position.y = y;
  return m;
}

export class EncounterView {
  private group = new THREE.Group();
  private rings: Flats;
  private tiles: Flats;
  private shells: THREE.Mesh[] = [];
  private shellGeo = new THREE.SphereGeometry(1, 18, 12);
  private altar = new THREE.Group();
  private altarRune: THREE.MeshBasicMaterial;
  private chest = new THREE.Group();
  private lid: THREE.Group;
  private glint: THREE.MeshBasicMaterial;
  private cart = new THREE.Group();
  private vault = new THREE.Group();
  private vaultDoor: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
    this.rings = new Flats(this.group, new THREE.RingGeometry(0.86, 1, 48), true);
    this.tiles = new Flats(this.group, new THREE.PlaneGeometry(1, 1), false);

    // The altar: a dark block with a red rune that pulses on top.
    this.altar.add(box(70, 46, 50, 0x2a2228, 23));
    this.altar.add(box(84, 8, 62, 0x1c171c, 50));
    this.altarRune = new THREE.MeshBasicMaterial({ color: 0xff3a5a, transparent: true });
    const rune = new THREE.Mesh(new THREE.TorusGeometry(14, 2.5, 6, 24), this.altarRune);
    rune.rotation.x = -Math.PI / 2;
    rune.position.y = 55;
    this.altar.add(rune);

    // The chest: an iron-bound box and a lid hinged at the back; a glint over the lock.
    this.chest.add(box(56, 30, 36, 0x5a3a1e, 15));
    this.chest.add(box(58, 4, 38, 0x3a3a44, 6));
    this.lid = new THREE.Group();
    this.lid.position.set(0, 30, -18);
    const lidBox = box(56, 12, 36, 0x6a4422, 6);
    lidBox.position.z = 18;
    this.lid.add(lidBox);
    this.chest.add(this.lid);
    this.glint = new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true });
    const g = new THREE.Mesh(new THREE.SphereGeometry(3.5, 8, 6), this.glint);
    g.position.set(0, 24, 19);
    this.chest.add(g);

    // The peddler's cart: a bed on two wheels, a canopy, a paper lantern.
    this.cart.add(box(90, 26, 50, 0x6b4a2a, 34));
    this.cart.add(box(96, 4, 56, 0x8a6a3a, 78));
    for (const z of [-28, 28]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 6, 14), new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.9 }));
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(0, 18, z);
      this.cart.add(wheel);
    }
    for (const [x, z] of [[-44, -24], [44, -24], [-44, 24], [44, 24]]) {
      const post = box(3, 34, 3, 0x5a4024, 62);
      post.position.x = x;
      post.position.z = z;
      this.cart.add(post);
    }
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(7, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb040 }));
    lantern.position.set(48, 70, 0);
    this.cart.add(lantern);

    // The vault: a squat stone strongbox with a door that sinks when it opens.
    this.vault.add(box(110, 60, 70, 0x3c4048, 30));
    this.vaultDoor = box(80, 46, 4, 0x8a7a4a, 30, new THREE.MeshStandardMaterial({ color: 0x8a7a4a, roughness: 0.5, metalness: 0.6 }));
    this.vaultDoor.position.z = 36;
    this.vault.add(this.vaultDoor);

    for (const prop of [this.altar, this.chest, this.cart, this.vault]) {
      prop.visible = false;
      this.group.add(prop);
    }
  }

  private shell(i: number): THREE.Mesh {
    let s = this.shells[i];
    if (!s) {
      s = new THREE.Mesh(this.shellGeo, new THREE.MeshBasicMaterial({ color: hex(AFFIXES.shielded.color), transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
      this.group.add(s);
      this.shells.push(s);
    }
    return s;
  }

  sync(w: World, clock: number, alpha: number): void {
    const show = w.mode === "gate" && !w.cutscene && !w.practice;
    this.group.visible = show;
    if (!show) return;
    this.rings.begin();
    this.tiles.begin();
    let shells = 0;
    const at = (e: Enemy) => ({ x: (e.px ?? e.x) + (e.x - (e.px ?? e.x)) * alpha, y: (e.py ?? e.y) + (e.y - (e.py ?? e.y)) * alpha });

    for (const e of w.enemies) {
      if (e.state === "vanish") continue;
      const p = at(e);
      const pulse = 0.75 + 0.25 * Math.sin(clock * 4 + e.maxHp);
      e.affixes.forEach((id, i) => {
        const r = e.radius + 10 + i * 9;
        this.rings.place(p.x, p.y, 1.5 + i * 0.2, r, r, hex(AFFIXES[id].color), 0.7 * pulse);
        // Auras show their reach faintly: where the haste or the drain takes hold.
        if (id === "hasting") this.rings.place(p.x, p.y, 1.2, AFFIX.haste.radius, AFFIX.haste.radius, hex(AFFIXES.hasting.color), 0.18);
        if (id === "vampiric") this.rings.place(p.x, p.y, 1.2, AFFIX.vampire.range, AFFIX.vampire.range, hex(AFFIXES.vampiric.color), 0.16);
      });
      if (e.ward > 0) {
        const s = this.shell(shells++);
        s.visible = true;
        s.position.set(p.x, e.radius * 1.1, p.y);
        s.scale.setScalar(e.radius * 1.9);
      }
      if (e.role) {
        const color = e.role === "thief" ? 0xffd84a : e.role === "rival" ? 0xc58bff : 0xff3355;
        this.rings.place(p.x, p.y, 1.8, e.radius + 16, e.radius + 16, color, 0.9 * pulse);
      }
    }
    for (let i = shells; i < this.shells.length; i++) this.shells[i].visible = false;

    const out = escapePoint(w);
    if (out) {
      const k = 0.5 + 0.5 * Math.sin(clock * 6);
      this.rings.place(out.x, out.y, 1.6, 40 + 10 * k, 40 + 10 * k, 0xffd84a, 0.5 + 0.4 * k);
    }

    const enc = w.encounter;
    const here = enc !== null && enc.roomId === w.roomId;
    // The collapsing floor: cracked tiles redden as they go, fallen ones are dark pits.
    if (here && enc) {
      const tw = ROOM.w / ENCOUNTER.collapse.cols;
      const th = ROOM.h / ENCOUNTER.collapse.rows;
      for (const t of enc.tiles) {
        if (t.t > 0) {
          const k = 1 - t.t / ENCOUNTER.collapse.warn;
          const flick = 0.5 + 0.5 * Math.sin(clock * (10 + 20 * k));
          this.tiles.place(t.x, t.y, 1.1, tw - 6, th - 6, 0xff3a2a, 0.12 + 0.3 * k * flick);
        } else this.tiles.place(t.x, t.y, 1.3, tw - 4, th - 4, 0x020204, Math.min(0.92, t.pit * 1.5));
      }
    }

    const offering = here && enc && (enc.stage === "offer" || enc.stage === "waking");
    this.altar.visible = !!(offering && enc.kind === "altar");
    this.chest.visible = !!(offering && enc.kind === "chest");
    this.cart.visible = !!(offering && enc.kind === "cart");
    this.vault.visible = !!(here && enc && enc.kind === "vault" && enc.stage !== "waiting" && enc.stage !== "active");
    if (enc) {
      for (const prop of [this.altar, this.chest, this.cart, this.vault]) prop.position.set(enc.x, 0, enc.y);
      this.altarRune.opacity = 0.55 + 0.45 * Math.sin(clock * 3);
      // A true chest's glint holds steady; a mimic's flickers red now and then, and its lid breathes.
      const breath = enc.mimic ? Math.max(0, Math.sin(clock * 2.4)) ** 6 : 0;
      this.glint.color.setHex(enc.mimic && breath > 0.3 ? 0xff3355 : 0xffd84a);
      this.glint.opacity = enc.mimic ? 0.5 + 0.5 * breath : 0.9;
      const waking = enc.stage === "waking" ? 1 - enc.t / ENCOUNTER.chest.wake : 0;
      this.lid.rotation.x = -(0.08 * breath + 0.7 * waking);
      this.chest.rotation.z = waking > 0 ? Math.sin(clock * 40) * 0.06 : 0;
      this.vaultDoor.position.y = enc.stage === "done" ? -20 : 30;
    }
    this.rings.end();
    this.tiles.end();
  }
}
