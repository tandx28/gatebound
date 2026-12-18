import * as THREE from "three";
// @ts-expect-error Node's own types are not installed; vitest runs these tests in Node.
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seeded } from "../engine/rng";
import { generateDungeon } from "../game/dungeon";
import { ALL_RARITIES, ITEMS, PERK_IDS, type WeaponType } from "../game/items";
import { roomTheme, THEMES } from "../game/rooms";
import { dress, pillarFor } from "./decor";
import { setWeaponTemplates, weaponsReady } from "./weaponModels";
import { animateWeapon, auraOf, ELEMENT, FORMS, formOf, lookKey, weaponModel } from "./weapons";

const TYPES: WeaponType[] = ["dagger", "sword", "spear", "bow", "staff"];

describe("weapons in the hand", () => {
  it("every type builds for every rarity and every perk, with no bad numbers", () => {
    for (const type of TYPES) {
      for (const rarity of [null, ...ALL_RARITIES]) {
        for (const element of [null, ...PERK_IDS]) {
          const g = weaponModel(type, { rarity, element });
          g.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(g);
          for (const v of [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]) expect(Number.isFinite(v), `${type} ${rarity} ${element}`).toBe(true);
          expect(box.max.y - box.min.y).toBeGreaterThan(8);
        }
      }
    }
  });

  // Rarity no longer adds parts to a plain weapon; each named form has its own,
  // and a mythic adds moving ones (tested below).
  it("an element adds its own parts", () => {
    const parts = (g: THREE.Object3D) => {
      let n = 0;
      g.traverse((o) => ((o as THREE.Mesh).isMesh ? (n += 1) : 0));
      return n;
    };
    for (const type of TYPES) {
      for (const element of Object.keys(ELEMENT) as (keyof typeof ELEMENT)[]) {
        expect(parts(weaponModel(type, { rarity: "common", element })), `${type} ${element}`).toBeGreaterThan(parts(weaponModel(type, { rarity: "common", element: null })));
      }
    }
  });

  it("every weapon item has a form of its own type, and no two share one", () => {
    const weapons = Object.values(ITEMS).filter((d) => d.weapon);
    for (const d of weapons) expect(formOf(d.weapon!, d.id), d.id).toBe(FORMS[d.id]);
    expect(new Set(weapons.map((d) => FORMS[d.id])).size).toBe(weapons.length);
  });

  it("every named weapon builds with finite bounds, and shapes differ within a type", () => {
    const sizes = new Map<WeaponType, Set<string>>();
    for (const d of Object.values(ITEMS)) {
      if (!d.weapon) continue;
      const g = weaponModel(d.weapon, { base: d.id, rarity: d.rarity, element: null });
      animateWeapon(g, 1.3);
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g);
      for (const v of [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]) expect(Number.isFinite(v), d.id).toBe(true);
      const s = box.getSize(new THREE.Vector3());
      const key = `${s.x.toFixed(1)}:${s.y.toFixed(1)}:${s.z.toFixed(1)}`;
      if (!sizes.has(d.weapon)) sizes.set(d.weapon, new Set());
      sizes.get(d.weapon)!.add(key);
    }
    for (const [type, seen] of sizes) expect(seen.size, type).toBeGreaterThanOrEqual(5);
  });

  it("a mythic has parts that move on their own; its common-rarity copy does not", () => {
    const moving = (g: THREE.Object3D) => {
      let n = 0;
      g.traverse((o) => (o.userData.orbit || o.userData.spin !== undefined ? (n += 1) : 0));
      return n;
    };
    for (const [id, type] of [["ashen_wake", "dagger"], ["twin_fang", "sword"], ["trials_end", "spear"], ["blank_quill", "staff"]] as const) {
      expect(moving(weaponModel(type, { base: id, rarity: "mythic", element: null })), id).toBeGreaterThan(0);
      expect(moving(weaponModel(type, { base: id, rarity: "common", element: null })), id).toBe(0);
    }
  });

  it("a weapon's aura: none below rare without an element, its element's over its own, stronger with rarity", () => {
    expect(auraOf("militia_sword")).toBeNull();
    expect(auraOf("hunters_kris")).toBeNull();
    expect(auraOf("iron_fang+burn")?.style).toBe("embers");
    expect(auraOf("iron_fang+burn")!.strength).toBeGreaterThan(0);
    expect(auraOf("nightglass")?.style).toBe("shadow");
    expect(auraOf("nightglass+frost")?.style).toBe("frost");
    expect(auraOf("voltaic_edge")!.strength).toBeLessThan(auraOf("ashen_wake")!.strength);
    expect(auraOf("oathkeeper")!.strength).toBeLessThan(auraOf("twin_fang")!.strength);
    // A perk that is not an element leaves the weapon its own aura.
    expect(auraOf("stormlance+thorns")?.style).toBe("arcs");
    expect(auraOf("wardens_knuckle")).toBeNull();
    expect(auraOf(null)).toBeNull();
  });

  it("the weapon is rebuilt only when its type, rarity or element changes", () => {
    expect(lookKey("sword", { base: "falchion", rarity: "rare", element: null })).not.toBe(lookKey("sword", { base: "dusk_blade", rarity: "rare", element: null }));
    const a = lookKey("sword", { rarity: "rare", element: "burn" });
    expect(lookKey("sword", { rarity: "rare", element: "burn" })).toBe(a);
    expect(lookKey("sword", { rarity: "epic", element: "burn" })).not.toBe(a);
    expect(lookKey("sword", { rarity: "rare", element: "frost" })).not.toBe(a);
    expect(lookKey("dagger", { rarity: "rare", element: "burn" })).not.toBe(a);
  });
});

describe("weapons from their Blender models", () => {
  let loaded: THREE.Object3D[] = [];
  beforeAll(async () => {
    const buf: Uint8Array = readFileSync("public/models/gen/weapons.glb");
    const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    loaded = [...(await new GLTFLoader().parseAsync(data, "")).scene.children];
    setWeaponTemplates(loaded);
  });
  afterAll(() => setWeaponTemplates([]));

  const ids = Object.values(ITEMS).filter((d) => d.weapon);
  const marked = (g: THREE.Object3D, key: string) => {
    let n = 0;
    g.traverse((o) => (o.userData[key] !== undefined && o.userData[key] !== false ? (n += 1) : 0));
    return n;
  };

  it("are used once loaded, and a weapon built before then is rebuilt", () => {
    expect(weaponsReady()).toBe(true);
    const before = lookKey("sword", { base: "falchion", rarity: "rare", element: null });
    setWeaponTemplates([]);
    expect(lookKey("sword", { base: "falchion", rarity: "rare", element: null })).not.toBe(before);
    setWeaponTemplates(loaded);
  });

  it("every named weapon builds at every rarity with every element, with finite bounds", () => {
    for (const d of ids) {
      for (const rarity of ALL_RARITIES) {
        for (const element of [null, ...Object.keys(ELEMENT)] as (keyof typeof ELEMENT | null)[]) {
          const g = weaponModel(d.weapon!, { base: d.id, rarity, element });
          animateWeapon(g, 0.7);
          g.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(g);
          for (const v of [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]) expect(Number.isFinite(v), `${d.id} ${rarity} ${element}`).toBe(true);
          expect(box.max.y - box.min.y, d.id).toBeGreaterThan(8);
        }
      }
    }
  });

  it("keeps the markers the hand and the preview rely on", () => {
    for (const d of ids) {
      const g = weaponModel(d.weapon!, { base: d.id, rarity: "rare", element: null });
      // Something glows on every weapon: its gem at least.
      expect(marked(g, "glow"), d.id).toBeGreaterThan(0);
      if (d.weapon === "bow") {
        expect(marked(g, "limbs"), d.id).toBe(1);
        expect(marked(g, "nock"), d.id).toBe(1);
        expect(marked(g, "arrow"), d.id).toBe(1);
      }
      if (d.weapon === "staff") expect(marked(g, "orb"), d.id).toBeGreaterThan(0);
    }
    expect(marked(weaponModel("staff", { base: "veyra_lantern", rarity: "common", element: null }), "swing")).toBe(1);
  });

  it("follow the rarity rules: the edge lights from rare, moving parts only on mythics, more bands on finer spears", () => {
    const edgeLit = (rarity: "common" | "rare") => {
      let lit = false;
      weaponModel("sword", { base: "militia_sword", rarity, element: null }).traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && o.name.endsWith("_edge")) lit = !!o.userData.glow;
      });
      return lit;
    };
    expect(edgeLit("common")).toBe(false);
    expect(edgeLit("rare")).toBe(true);
    const moving = (g: THREE.Object3D) => marked(g, "orbit") + marked(g, "spin");
    expect(moving(weaponModel("dagger", { base: "ashen_wake", rarity: "mythic", element: null }))).toBeGreaterThan(0);
    expect(moving(weaponModel("dagger", { base: "ashen_wake", rarity: "common", element: null }))).toBe(0);
    const bands = (rarity: "common" | "legendary") => {
      let n = 0;
      weaponModel("spear", { base: "pike", rarity, element: null }).traverse((o) => (/_band_\d+$/.test(o.name) ? (n += 1) : 0));
      return n;
    };
    expect(bands("common")).toBe(1);
    expect(bands("legendary")).toBe(4);
  });

  it("a mythic's own modelled showpieces move, and none are built from code beside them", () => {
    for (const [id, type] of [["ashen_wake", "dagger"], ["twin_fang", "sword"], ["trials_end", "spear"], ["blank_quill", "staff"]] as const) {
      const g = weaponModel(type, { base: id, rarity: "mythic", element: null });
      let modelled = 0;
      let built = 0;
      g.traverse((o) => {
        if (!(o.userData.orbit || o.userData.spin !== undefined || o.userData.bob)) return;
        // Parts built from code are meshes added straight to the weapon; the model's are its own nodes.
        if (o.name.startsWith(id)) modelled += 1;
        else built += 1;
      });
      expect(modelled, id).toBeGreaterThan(2);
      expect(built, id).toBe(0);
      // They move: a floating or circling node is somewhere else a moment later.
      const before = new Map<THREE.Object3D, string>();
      animateWeapon(g, 0.2);
      g.traverse((o) => (o.name.startsWith(id) && (o.userData.orbit || o.userData.bob || o.userData.spin !== undefined) ? before.set(o, `${o.position.toArray()}${o.rotation.toArray()}`) : 0));
      animateWeapon(g, 0.9);
      for (const [o, was] of before) expect(`${o.position.toArray()}${o.rotation.toArray()}`, o.name).not.toBe(was);
    }
  });

  it("the honed edge is bright steel below rare and lit from rare up", () => {
    const lit = (rarity: "common" | "rare") => {
      let on = false;
      weaponModel("sword", { base: "militia_sword", rarity, element: null }).traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.name.endsWith("_hone")) on = !!o.userData.glow;
      });
      return on;
    };
    expect(lit("common")).toBe(false);
    expect(lit("rare")).toBe(true);
  });

  it("an element adds its own parts to a modelled weapon", () => {
    const parts = (g: THREE.Object3D) => {
      let n = 0;
      g.traverse((o) => ((o as THREE.Mesh).isMesh ? (n += 1) : 0));
      return n;
    };
    for (const d of ids) {
      expect(parts(weaponModel(d.weapon!, { base: d.id, rarity: "common", element: "frost" })), d.id).toBeGreaterThan(parts(weaponModel(d.weapon!, { base: d.id, rarity: "common", element: null })));
    }
  });
});

describe("rooms of different kinds", () => {
  const rooms = Array.from({ length: 40 }, (_, i) => generateDungeon("C", seeded(i + 1)).rooms).flat();

  it("the entrance and the boss room are always the same kind; the rest are drawn from five", () => {
    const seen = new Set<string>();
    for (const room of rooms) {
      const theme = roomTheme("C", room);
      expect(roomTheme("C", room)).toBe(theme);
      if (room.kind === "start") expect(theme).toBe("gate");
      else if (room.kind === "boss") expect(theme).toBe("throne");
      else seen.add(theme);
    }
    expect([...seen].sort()).toEqual([...THEMES].sort());
  });

  it("every kind dresses a room, makes no lights of its own, and puts nothing in a doorway", () => {
    const tex = new THREE.Texture();
    for (const theme of [...THEMES, "gate", "throne"] as const) {
      {
        const group = new THREE.Group();
        const torches = dress(group, theme, 7, { n: 1, w: 2 }, 0x3aa0ff, 80);
        expect(group.children.length, theme).toBeGreaterThan(4);
        // A light made per room would change the scene's light count, and stall the GPU.
        let lights = 0;
        group.traverse((o) => ((o as THREE.Light).isLight ? (lights += 1) : 0));
        expect(lights, theme).toBe(0);
        for (const t of torches) expect([t.x, t.y, t.z].every(Number.isFinite)).toBe(true);
        group.updateMatrixWorld(true);
        for (const child of group.children) {
          const p = new THREE.Vector3().setFromMatrixPosition(child.matrixWorld);
          // The north door is at the middle of the far wall, the west door at the middle of the left one.
          const inNorthDoor = p.z < 60 && Math.abs(p.x - 700) < 80;
          const inWestDoor = p.x < 60 && Math.abs(p.z - 450) < 80;
          expect(inNorthDoor || inWestDoor, `${theme}: something stands in a doorway`).toBe(false);
        }
      }
      expect(pillarFor(theme, { x: 300, y: 300, radius: 34 }, tex, 0x3aa0ff).children.length).toBeGreaterThan(0);
    }
  });
});
