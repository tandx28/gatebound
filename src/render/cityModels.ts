import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The plaza's buildings and pieces modelled in Blender (tools/blender/city.py),
 * in one file, city.glb. Until it has loaded, or if it never does, city.ts
 * draws plain built shapes in their place.
 */

const shapes = new Map<string, THREE.Object3D>();
let ready = false;

/** Fetch the city. Resolves either way; a failure leaves the built shapes in use. */
export async function loadCity(base: string): Promise<void> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${base}gen/city.glb`);
    for (const child of [...gltf.scene.children]) {
      // Each piece was laid out apart from the others for the preview: bring it home.
      child.position.set(0, 0, 0);
      child.updateMatrixWorld(true);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
      });
      shapes.set(child.name, child);
    }
    ready = true;
  } catch (err) {
    console.warn("The city did not load; using built shapes.", err);
  }
}

/** Whether the city's models have arrived. */
export function cityReady(): boolean {
  return ready;
}

/** The loaded piece itself, to read from (instancing); never add it to a scene. */
export function citySource(name: string): THREE.Object3D | null {
  return shapes.get(name) ?? null;
}

/**
 * A copy of a named piece wearing the town's materials, chosen by the name
 * of each material in the file (`mats`); any other keeps a copy of its own.
 * Geometry is shared by every copy and marked so.
 */
export function cityCopy(name: string, mats: Partial<Record<string, THREE.Material>>): THREE.Object3D | null {
  const src = shapes.get(name);
  if (!src) return null;
  const copy = src.clone(true);
  copy.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    o.userData.shared = true;
    const own = m.material as THREE.Material;
    // Own property only: a material named "constructor" must not find Object's.
    m.material = Object.prototype.hasOwnProperty.call(mats, own.name) ? (mats[own.name] ?? own.clone()) : own.clone();
  });
  return copy;
}
