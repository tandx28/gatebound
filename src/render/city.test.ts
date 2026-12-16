// @ts-expect-error Node's own types are not installed; vitest runs these tests in Node.
import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUILDINGS } from "../game/hub";
import { buildingTurn, CITY_PIECES } from "./city";

/** The JSON part of a .glb file. */
function gltf(file: string): { nodes: { name?: string; children?: number[] }[]; materials?: { name?: string }[] } {
  const buf: Uint8Array = readFileSync(file);
  const length = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + length)));
}

const FILE = "public/models/gen/city.glb";

describe("the city of Veyra", () => {
  it("city.glb holds every piece the town asks for, and stays under 3 MB", () => {
    const names = new Set(gltf(FILE).nodes.map((n) => n.name));
    for (const piece of CITY_PIECES) expect(names.has(piece), piece).toBe(true);
    expect(statSync(FILE).size).toBeLessThan(3 * 1024 * 1024);
  });

  it("the marks the view fills in are in their buildings", () => {
    const g = gltf(FILE);
    // three.js drops the dots Blender adds to repeated names (flame.001 becomes flame001).
    const under = (root: string): string[] => {
      const start = g.nodes.findIndex((n) => n.name === root);
      const out: string[] = [];
      const walk = (i: number) => {
        out.push((g.nodes[i].name ?? "").replace(/\./g, ""));
        for (const c of g.nodes[i].children ?? []) walk(c);
      };
      walk(start);
      return out;
    };
    const assoc = under("bld_association");
    expect(assoc).toContain("sign");
    expect(assoc).toContain("plaque");
    expect(assoc.some((n) => /^rank[1-5]/.test(n))).toBe(true);
    const trophies = under("bld_trophies");
    for (let i = 0; i < 8; i++) expect(trophies).toContain(`trophy${i}`);
    const lodge = under("bld_lodge");
    for (let i = 0; i < 4; i++) expect(lodge).toContain(`rack${i}`);
    expect(under("bld_echoyard").filter((n) => n.startsWith("lock")).length).toBeGreaterThan(0);
    expect(under("portal")).toContain("surface");
    expect(under("bld_smithy").some((n) => n.startsWith("smoke"))).toBe(true);
    // The glowing materials are named for what the game does with them.
    const mats = new Set((g.materials ?? []).map((m) => m.name));
    for (const m of ["paint", "window", "accent", "violet", "forge"]) expect(mats.has(m), m).toBe(true);
  });

  it("every building is turned so its front faces its door", () => {
    for (const b of BUILDINGS) {
      const turn = buildingTurn(b.id, b.facing);
      // A model's front faces three.js +z (the plaza's +y); rotation.y turns +z to (sin, cos).
      const front = { x: Math.sin(turn), y: Math.cos(turn) };
      const toDoor = { x: b.door.x - b.x, y: b.door.y - b.y };
      const len = Math.hypot(toDoor.x, toDoor.y);
      if (b.id === "lodge" || b.id === "trophies") {
        // Built in place: their doors are on the corner toward the plaza's middle.
        expect(Math.sign(toDoor.y)).toBe(-1);
        continue;
      }
      expect(front.x * (toDoor.x / len) + front.y * (toDoor.y / len), b.id).toBeGreaterThan(0.9);
    }
  });
});
