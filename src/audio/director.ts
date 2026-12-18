import type { Dungeon } from "../game/dungeon";
import { roomTheme } from "../game/rooms";
import type { World } from "../game/state";
import type { SongKind } from "./compose";
import { tierOf, type PieceTheme } from "./score";

/**
 * Decides what the music should be doing from the state of the game:
 * which scene, how intense, and which song. Pure, so it can be tested.
 */

/** "explore" is a gate room with nothing left to fight: the calm bed between fights. */
export type Scene = "title" | "board" | "gate" | "explore" | "boss" | "penalty" | "rest" | "town" | "townboard";
export type Layer = "pad" | "bass" | "drums" | "arp" | "snare" | "lead" | "boss";
export const LAYERS: Layer[] = ["pad", "bass", "drums", "arp", "snare", "lead", "boss"];

export interface MusicState {
  scene: Scene;
  /** 0 = nothing happening, 1 = everything at once. */
  intensity: number;
  /** Which song to play. The same gate always gives the same number. */
  seed: number;
  kind: SongKind;
  /** In a gate: the room's theme, which picks the piece (absent elsewhere). */
  theme?: PieceTheme;
  /** In a gate: 0 to 2 by rank, for the piece's tempo and darkness. */
  tier?: number;
  /** In a gate: the room the hunter is in; a new room moves the music to a new section. */
  room?: number;
  /** In a boss fight: the boss's phase (1 fresh), which tightens the boss song. */
  phase?: number;
}

/** A number that identifies a dungeon's layout, so each gate has its own song. */
export function dungeonSeed(d: Dungeon): number {
  let h = d.rank.charCodeAt(0) * 131 + d.rooms.length;
  for (const r of d.rooms) h = (Math.imul(h, 31) + (r.gx + 50) * 101 + (r.gy + 50) * 7 + r.spawns.length) >>> 0;
  return (h % 100000) + 10;
}

/** The town has a few tunes and plays one per calendar day, so the plaza does not wear thin over weeks. */
export const TOWN_SEEDS = [601, 602, 603];

export function musicState(w: World): MusicState {
  if (w.mode === "title") return { scene: "title", intensity: 0, seed: 1, kind: "calm" };
  if (w.mode === "select" && w.town) {
    // The board opened in town keeps the town's song, thinned, rather than
    // cross-fading to another: the board opens and shuts every few seconds
    // there (E at a door, Tab), and a song swapping each time would grate.
    const seed = TOWN_SEEDS[Math.abs(Math.floor(w.today)) % TOWN_SEEDS.length];
    return { scene: w.town.boardOpen ? "townboard" : "town", intensity: 0, seed, kind: "town" };
  }
  if (w.mode === "select") return { scene: "board", intensity: 0, seed: 2, kind: "calm" };

  const seed = w.dungeon ? dungeonSeed(w.dungeon) : 3;
  // The room's theme picks the piece, the rank its tier; the room itself its section.
  const node = w.dungeon?.rooms.find((r) => r.id === w.roomId) ?? null;
  const theme = roomTheme(w.rank, w.gateKind === "normal" || w.gateKind === "key" ? node : null);
  const where = { theme, tier: tierOf(w.rank), room: w.roomId };
  // After a death or a clear the gate's own song thins out to its pad.
  if (w.mode !== "gate") return { scene: "rest", intensity: 0, seed, kind: "gate", ...where };
  if (w.gateKind === "penalty") return { scene: "penalty", intensity: 1, seed: 4242, kind: "boss" };
  // The rite is one long boss fight.
  if (w.gateKind === "rite") return { scene: "boss", intensity: 1, seed: 5151, kind: "boss" };

  const p = w.player;
  const boss = w.enemies.some((e) => e.boss);
  // Each enemy adds less than the one before; a boss counts as three.
  const threat = w.enemies.reduce((sum, e) => sum + (e.boss ? 3 : 1), 0);
  let intensity = 1 - Math.exp(-threat / 4);
  if (threat > 0 && p.hp / p.d.maxHp < 0.34) intensity += 0.2;
  if (w.emergency) intensity += 0.15;
  if (w.sealed) intensity += 0.1;
  intensity = Math.max(0, Math.min(1, intensity));

  if (boss) {
    // The song tightens with the boss's phase, or its stage (hurt, nearly dead) where that is further on.
    const phase = Math.min(3, w.enemies.reduce((m, e) => (e.boss ? Math.max(m, e.phase, 1 + e.stage) : m), 1));
    return { scene: "boss", intensity: Math.max(0.6, intensity), seed: seed + 7919, kind: "boss", phase };
  }
  // Nothing left to fight: the calm bed, until the next wave or room.
  return { scene: threat === 0 ? "explore" : "gate", intensity, seed, kind: "gate", ...where };
}

/** 0 below `lo`, 1 above `hi`, a straight line between. */
function ramp(x: number, lo: number, hi: number): number {
  return Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
}

/**
 * How loud each layer should be. Layers enter one by one as a fight builds:
 * pad, then bass, drums, arpeggio, snare, and the lead last.
 */
export function layerGains(scene: Scene, intensity: number): Record<Layer, number> {
  const off = { pad: 0, bass: 0, drums: 0, arp: 0, snare: 0, lead: 0, boss: 0 };
  switch (scene) {
    case "title":
      return { ...off, pad: 0.8, arp: 0.25 };
    case "board":
      return { ...off, pad: 0.7, arp: 0.4, bass: 0.3 };
    case "rest":
      return { ...off, pad: 0.5 };
    case "explore":
      // A cleared room: no drums, the bass and a soft line over the pad.
      return { ...off, pad: 0.7, bass: 0.35, arp: 0.45, lead: 0.4 };
    case "town":
      return { ...off, pad: 0.6, bass: 0.6, arp: 0.55, drums: 0.6, lead: 0.9 };
    case "townboard":
      // Under the board: the percussion rests and the lute steps back, so reading is calm.
      return { ...off, pad: 0.6, bass: 0.5, arp: 0.5, lead: 0.3 };
    case "boss":
      return { pad: 0.6, bass: 1, drums: 1, arp: 0.8, snare: 1, lead: ramp(intensity, 0.55, 0.85), boss: 1 };
    case "penalty":
      return { pad: 0.5, bass: 1, drums: 1, arp: 1, snare: 1, lead: 0, boss: 0.7 };
    case "gate":
      return {
        pad: 0.7,
        bass: ramp(intensity, 0.1, 0.3),
        drums: ramp(intensity, 0.25, 0.45),
        arp: ramp(intensity, 0.4, 0.6),
        snare: ramp(intensity, 0.5, 0.7),
        lead: ramp(intensity, 0.7, 0.9),
        boss: 0,
      };
  }
}
