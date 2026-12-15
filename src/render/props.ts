import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/**
 * The room props modelled in Blender (tools/blender/props.py): every pillar
 * shape and the low wall's block, in one file. Until it has loaded, or if it
 * never does, decor.ts builds its simpler shapes instead.
 */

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
 * A copy of a named shape with the room's own materials: stone takes the
 * room's texture and colour, the accent glows in the gate's colour, the rest
 * keep theirs. Geometry is shared by every copy and marked so.
 */
export function propCopy(name: string, stone: THREE.Material, accent: THREE.Material): THREE.Object3D | null {
  const src = shapes.get(name);
  if (!src) return null;
  const copy = src.clone(true);
  copy.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    o.userData.shared = true;
    const own = m.material as THREE.Material;
    m.material = own.name === "stone" ? stone : own.name === "accent" ? accent : own.clone();
  });
  return copy;
}

/** Whether the props have arrived. */
export function propsReady(): boolean {
  return shapes.size > 0;
}
