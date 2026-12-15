import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The room props modelled in Blender (tools/blender/props.py): every pillar
 * shape and the low wall's block, the walls, doorways and floor trims, and
 * what stands along the walls, in one file. Until it has loaded, or if it
 * never does, decor.ts and the view build their simpler shapes instead.
 */

/** The architecture and dressing are modelled at a tenth of the game's size. */
export const PROP_SCALE = 10;

const shapes = new Map<string, THREE.Object3D>();

/** Fetch the props. Resolves either way; a failure leaves the built shapes in use. */
export async function loadProps(base: string): Promise<void> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${base}gen/props.glb`);
    for (const child of gltf.scene.children) {
      // Each shape was laid out apart from the others for the preview: bring it home.
      child.position.set(0, 0, 0);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
      });
      shapes.set(child.name, child);
    }
  } catch (err) {
    console.warn("Room props did not load; using built pillars.", err);
  }
}

/**
 * A copy of a named shape with the room's own materials: each of the shape's
 * materials named in `mats` (stone, accent, masonry, wood, cloth...) is
 * replaced by the room's, the rest keep their own. Geometry is shared by
 * every copy and marked so.
 */
export function propCopy(name: string, mats: Partial<Record<string, THREE.Material>>): THREE.Object3D | null {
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

/**
 * Where a placed copy wants its fires: the empties named "flame" in it, in
 * the space of the copy's parent. The copy must already have its place.
 */
export function propFlames(copy: THREE.Object3D): THREE.Vector3[] {
  copy.updateMatrixWorld(true);
  const inverse = copy.parent ? copy.parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  const out: THREE.Vector3[] = [];
  copy.traverse((o) => {
    if (o.name.startsWith("flame")) out.push(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inverse));
  });
  return out;
}

/** Whether the props have arrived. */
export function propsReady(): boolean {
  return shapes.size > 0;
}
