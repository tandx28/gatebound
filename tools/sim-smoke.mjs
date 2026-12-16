// Runs the standalone simulation build in plain Node, with no browser at all,
// as an engine would: if this passes, the bundle needs nothing from a web page.
import { createSession } from "../dist-sim/sim.mjs";

const input = (pressed = []) => ({ move: { x: 1, y: 0.3 }, aim: { x: 900, y: 450 }, pointer: { x: 640, y: 360 }, attackHeld: true, pressed, held: [] });
const game = createSession(42);
game.frame(input(["Enter", "Tab"]), 1 / 60, 100);
game.frame(input(["Digit1"]), 1 / 60, 100);
let shot;
for (let i = 0; i < 300; i++) shot = game.frame(input(i % 30 === 0 ? ["KeyQ"] : []), 1 / 60, 100);
if (shot.mode !== "gate" && shot.mode !== "dead" && shot.mode !== "cleared") throw new Error(`expected to be in a gate, got ${shot.mode}`);
JSON.parse(game.save());
console.log(`sim ok: ${shot.mode}, player at ${shot.player.x.toFixed(0)},${shot.player.y.toFixed(0)}, ${shot.enemies.length} enemies, save ${game.save().length} bytes`);
