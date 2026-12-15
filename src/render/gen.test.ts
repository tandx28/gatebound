import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CREATURES } from "./models";

/** The JSON part of a .glb file: names of its nodes, materials and clips. */
function gltf(file: string): { nodes: { name?: string }[]; materials?: { name?: string }[]; animations?: { name?: string }[] } {
  const buf = readFileSync(file);
  const length = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + length).toString("utf8"));
}

describe("the Blender-made models", () => {
  it("every creature the game expects is built, with every clip it plays", () => {
    for (const kind of Object.keys(CREATURES)) {
      const g = gltf(`public/models/gen/${kind}.glb`);
      const clips = (g.animations ?? []).map((a) => a.name);
      for (const clip of ["idle", "walk", "windup", "attack", "leap", "die"]) expect(clips, `${kind} ${clip}`).toContain(clip);
      // Its glowing parts are named so the game can find and hold them back.
      expect((g.materials ?? []).some((m) => m.name === "accent"), kind).toBe(true);
    }
  });

  it("props.glb holds every pillar shape a room can ask for", () => {
    const names = new Set(gltf("public/models/gen/props.glb").nodes.map((n) => n.name));
    for (const family of ["drum", "pier", "cave"]) for (let style = 0; style < 4; style++) expect(names.has(`pillar_${family}_${style}`), `${family} ${style}`).toBe(true);
    expect(names.has("wall_block")).toBe(true);
  });
});
