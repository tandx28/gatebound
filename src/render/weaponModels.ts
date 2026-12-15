import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The named weapons modelled in Blender (tools/blender/weapons.py), one
 * object per weapon id in weapons.glb. Until the file has loaded, or if it
 * never does, weapons.ts builds each weapon from code instead.
 */

const templates = new Map<string, THREE.Object3D>();

/** Fetch the weapons. Resolves either way; a failure leaves the code-built weapons in use. */
export async function loadWeapons(base: string): Promise<void> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${base}gen/weapons.glb`);
    for (const child of [...gltf.scene.children]) {
      // Each weapon was laid out apart from the others for the preview: bring it home.
      child.position.set(0, 0, 0);
      templates.set(child.name, child);
    }
  } catch (err) {
    console.warn("Weapon models did not load; using built weapons.", err);
  }
}

/** The modelled weapon for a base id, or null if there is none (yet). Never shown itself: copy it. */
export function weaponTemplate(base: string): THREE.Object3D | null {
  return templates.get(base) ?? null;
}

/** Whether the weapon models have arrived, so a weapon built before then can be rebuilt. */
export function weaponsReady(): boolean {
  return templates.size > 0;
}

/** For tests: use these objects as the loaded templates (or none). */
export function setWeaponTemplates(list: THREE.Object3D[]): void {
  templates.clear();
  for (const o of list) templates.set(o.name, o);
}
