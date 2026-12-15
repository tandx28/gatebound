// @ts-expect-error Node's own types are not installed; vitest runs these tests in Node.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CREATURES } from "./models";

/** The JSON part of a .glb file: names of its nodes, materials and clips. */
function gltf(file: string): { nodes: { name?: string }[]; materials?: { name?: string }[]; animations?: { name?: string }[] } {
  const buf: Uint8Array = readFileSync(file);
  // A .glb: a 12-byte header, then the JSON chunk's length, its type, and the JSON.
  const length = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + length)));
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

  it("props.glb holds the walls, doorways, floor trims and every prop the rooms dress with", () => {
    const g = gltf("public/models/gen/props.glb");
    const names = new Set(g.nodes.map((n) => n.name));
    const shapes = ["wall_0", "wall_1", "wall_2", "wall_low", "wall_cave", "wall_buttress", "door_arch", "door_low", "floor_trim"];
    for (const prop of ["sarcophagus", "bones", "spear_rack", "crate", "barrel", "brazier", "statue", "banner", "rubble", "crystals", "rocks", "candles", "sconce"]) shapes.push(`prop_${prop}`);
    for (const name of shapes) expect(names.has(name), name).toBe(true);
    // Fires are lit where the models mark them: the brazier, the sconce and each candle.
    expect([...names].filter((n) => n?.startsWith("flame")).length).toBeGreaterThanOrEqual(8);
    // The materials the rooms swap for their own are named as decor.ts and scene3d.ts expect.
    const mats = new Set((g.materials ?? []).map((m) => m.name));
    for (const m of ["stone", "accent", "masonry", "wood", "iron", "bone", "cloth", "crystal", "wax", "dark"]) expect(mats.has(m), m).toBe(true);
  });
});
