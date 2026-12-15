// @ts-expect-error Node's own types are not installed; vitest runs these tests in Node.
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CREATURE_FILES, CREATURES } from "./models";

/** The JSON part of a .glb file: names of its nodes, materials and clips. */
function gltf(file: string): { nodes: { name?: string; children?: number[] }[]; materials?: { name?: string }[]; animations?: { name?: string }[] } {
  const buf: Uint8Array = readFileSync(file);
  // A .glb: a 12-byte header, then the JSON chunk's length, its type, and the JSON.
  const length = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + length)));
}

describe("the Blender-made models", () => {
  it("every creature the game expects is built, with every clip it plays", () => {
    // Every kind's own file, and any second form a boss changes into.
    expect(CREATURE_FILES).toContain("commander_foot");
    for (const file of CREATURE_FILES) {
      const g = gltf(`public/models/gen/${file}.glb`);
      const clips = (g.animations ?? []).map((a) => a.name);
      for (const clip of ["idle", "walk", "windup", "attack", "cast", "leap", "die"]) expect(clips, `${file} ${clip}`).toContain(clip);
      // Its glowing parts are named so the game can find and hold them back.
      expect((g.materials ?? []).some((m) => m.name === "accent"), file).toBe(true);
    }
  });

  it("every creature file stays small", () => {
    for (const file of CREATURE_FILES) expect(statSync(`public/models/gen/${file}.glb`).size, file).toBeLessThan(400 * 1024);
  });

  it("the parts a creature is measured without, and the ring the Redactor carries, are in its file", () => {
    for (const [kind, spec] of Object.entries(CREATURES)) {
      const names = new Set(gltf(`public/models/gen/${kind}.glb`).nodes.map((n) => n.name));
      for (const name of [...(spec.ignore ?? []), ...(spec.orbit ? [spec.orbit] : [])]) expect(names.has(name), `${kind} ${name}`).toBe(true);
    }
    // The ring holds the struck lines that circle it.
    const g = gltf("public/models/gen/redactor.glb");
    const ring = g.nodes.find((n) => n.name === "orbit");
    expect(ring?.children?.length ?? 0).toBeGreaterThanOrEqual(6);
  });

  it("props.glb holds every pillar shape a room can ask for", () => {
    const names = new Set(gltf("public/models/gen/props.glb").nodes.map((n) => n.name));
    for (const family of ["drum", "pier", "cave"]) for (let style = 0; style < 4; style++) expect(names.has(`pillar_${family}_${style}`), `${family} ${style}`).toBe(true);
    expect(names.has("wall_block")).toBe(true);
  });
});
