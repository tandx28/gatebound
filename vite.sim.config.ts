import { defineConfig } from "vite";

/**
 * The simulation alone, for engines other than the browser (the Unreal
 * version loads it through a JavaScript plugin; see docs/UNREAL.md). No
 * three.js, no DOM: just the rules of the game, behind src/game/bridge.ts.
 */
export default defineConfig({
  build: {
    outDir: "dist-sim",
    emptyOutDir: true,
    minify: false,
    lib: {
      entry: "src/game/bridge.ts",
      formats: ["es", "cjs"],
      fileName: (format) => (format === "es" ? "sim.mjs" : "sim.cjs"),
    },
  },
});
