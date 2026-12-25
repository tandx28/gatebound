import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { EnemyKind } from "../game/config";
import type { ActorKind } from "../game/cutscenes";
import type { WeaponType } from "../game/items";
import { loadCity } from "./cityModels";
import { loadProps } from "./props";
import { buildRig, weaponProp, type Anim, type Held, type Pose, type Rig } from "./rigs";
import { animateWeapon, lookKey, weaponModel, type WeaponLook } from "./weapons";

/**
 * Modelled, skinned figures for the hunter and the human and undead enemies
 * (KayKit character packs, CC0, by Kay Lousberg). Everything else, and
 * everything until these have loaded, uses the figures built in rigs.ts.
 *
 * Every character in a pack shares one skeleton, so one file per pack carries
 * the animation clips for all of them.
 */

type Pack = "adventurer" | "skeleton";

/** The file in each pack that holds its clips. */
export const CARRIER: Record<Pack, string> = { adventurer: "rogue_hooded", skeleton: "skeleton_minion" };

export interface ModelSpec {
  file: string;
  pack: Pack;
  /** Height relative to a plain humanoid of the same footprint. */
  size: number;
  /** Multiplied into every colour, to tell kinds that share a model apart. */
  tint?: number;
  /** One flat colour in place of the model's own: a figure seen as a dark shape. */
  flat?: number;
  /** Eyes that burn this colour under the hood. */
  eyes?: number;
  /** Bare-headed: the head keeps the model's own face while the rest goes flat. */
  face?: boolean;
  /** Short tousled hair in the hair colour: a fringe over the brow, layers behind. */
  spikes?: boolean;
  /** Parts of the model left out altogether, by name. */
  hide?: string[];
  /** Hair dyed this colour, in place of the model's own. */
  hair?: number;
  /** Grown proportions: long legs and arms, a longer body and a head a fifth of the height, where the models are half head. */
  lean?: boolean;
  /** A long coat of this colour, hanging from the hips to the shins and open at the front. */
  coat?: number;
  /** Which of the model's own hand-held parts to show; the rest are hidden. */
  show?: string[];
  /** Weapons built by the game and put in the hands. */
  right?: Held;
  left?: Held;
  /** Floats this far above the ground. */
  hover?: number;
  idle?: string;
  /** Clip for a swing, and for the wind-up before it. */
  strike: string;
  thrust?: string;
  cast?: string;
}

export const HUNTER_MODEL: ModelSpec = { file: "knight", pack: "adventurer", size: 1.2, flat: 0x191c2c, face: true, hair: 0x0b0d14, spikes: true, hide: ["Knight_Helmet"], eyes: 0x5ee6ff, lean: true, coat: 0x12141f, show: [], strike: "1H_Melee_Attack_Slice_Horizontal", thrust: "1H_Melee_Attack_Stab" };

/** The hunter's swing for each weapon. */
const HUNTER_STRIKE: Record<WeaponType, string> = {
  dagger: "1H_Melee_Attack_Slice_Horizontal",
  // Swung across the body, left to right, not chopped down.
  sword: "1H_Melee_Attack_Slice_Horizontal",
  spear: "2H_Melee_Attack_Stab",
  bow: "2H_Ranged_Shoot",
  staff: "Spellcast_Shoot",
};

export const MODELS: Partial<Record<EnemyKind, ModelSpec>> = {
  swarmer: { file: "skeleton_minion", pack: "skeleton", size: 0.82, tint: 0x8d8679, right: "dagger", strike: "1H_Melee_Attack_Chop" },
  shooter: { file: "skeleton_rogue", pack: "skeleton", size: 0.88, tint: 0x8d8679, right: "bow", strike: "2H_Ranged_Shoot", thrust: "2H_Ranged_Shoot" },
  healer: { file: "skeleton_mage", pack: "skeleton", size: 0.9, tint: 0x5f9a70, right: "staff", strike: "Spellcast_Raise", cast: "Spellcast_Raise" },
  summoner: { file: "skeleton_mage", pack: "skeleton", size: 0.8, tint: 0x7a5aa8, right: "staff", strike: "Spellcast_Raise", cast: "Spellcast_Raise" },
  monarch: { file: "skeleton_warrior", pack: "skeleton", size: 0.78, tint: 0xbfae70, right: "staff", hover: 8, strike: "Spellcast_Shoot", cast: "Spellcast_Raise" },
  brute: { file: "barbarian", pack: "adventurer", size: 0.74, tint: 0x8f6f5f, show: ["1H_Axe", "Barbarian_Round_Shield"], strike: "1H_Melee_Attack_Chop" },
  knight: { file: "knight", pack: "adventurer", size: 0.78, tint: 0x6a6e7c, show: ["1H_Sword", "Rectangle_Shield"], strike: "1H_Melee_Attack_Chop", thrust: "1H_Melee_Attack_Stab" },
  warder: { file: "knight", pack: "adventurer", size: 0.74, tint: 0x4a6a8f, show: ["Spike_Shield"], idle: "Blocking", strike: "Blocking" },
  duellist: { file: "rogue", pack: "adventurer", size: 0.98, tint: 0xa04848, show: ["Knife", "Knife_Offhand"], strike: "Dualwield_Melee_Attack_Slice", thrust: "1H_Melee_Attack_Stab" },
  assassin: { file: "rogue_hooded", pack: "adventurer", size: 0.96, flat: 0x33244a, eyes: 0xb060ff, show: ["Knife", "Knife_Offhand"], strike: "Dualwield_Melee_Attack_Slice", thrust: "1H_Melee_Attack_Stab" },
  pyro: { file: "mage", pack: "adventurer", size: 0.92, tint: 0x9a4a30, show: ["1H_Wand"], strike: "Spellcast_Shoot", cast: "Spellcast_Shoot" },
  warper: { file: "mage", pack: "adventurer", size: 0.9, tint: 0x3a7a8a, show: ["Spellbook_open"], hover: 7, strike: "Spellcast_Shoot", cast: "Spellcast_Shoot" },
};

/** People who appear only in cutscenes. */
export const NPC_MODELS: Record<"mara" | "dov" | "rival", ModelSpec> = {
  mara: { file: "mage", pack: "adventurer", size: 0.98, show: ["Spellbook"], strike: "Spellcast_Shoot" },
  dov: { file: "barbarian", pack: "adventurer", size: 1.05, show: ["Mug"], strike: "1H_Melee_Attack_Chop" },
  rival: { file: "knight", pack: "adventurer", size: 1.08, tint: 0x8a86b0, show: ["2H_Sword"], strike: "2H_Melee_Attack_Slice" },
};

/**
 * The townsfolk of Veyra's plaza, by look (`Townsfolk.look`, FOLK_LOOKS in
 * town.ts): a porter, a scholar, a carter with a mug, a hooded traveller.
 * Same models as the hunters, in plain working colours and empty-handed.
 */
export const TOWNSFOLK_MODELS: ModelSpec[] = [
  { file: "rogue", pack: "adventurer", size: 0.94, tint: 0xb89a74, show: [], strike: "1H_Melee_Attack_Chop" },
  { file: "mage", pack: "adventurer", size: 0.92, tint: 0x7a8a68, show: ["Spellbook"], strike: "Spellcast_Shoot" },
  { file: "barbarian", pack: "adventurer", size: 0.9, tint: 0xa07a5a, show: ["Mug"], strike: "1H_Melee_Attack_Chop" },
  { file: "rogue_hooded", pack: "adventurer", size: 0.95, tint: 0x8a6a8a, show: [], strike: "1H_Melee_Attack_Chop" },
];

/** Every file the game loads. */
export const MODEL_FILES = [
  ...new Set([HUNTER_MODEL, ...Object.values(MODELS), ...Object.values(NPC_MODELS), ...TOWNSFOLK_MODELS].map((s) => s.file).concat(Object.values(CARRIER))),
];

/**
 * Grown proportions for a model that is built half head: each bone's scale
 * (across, along, across), how far that lifts the feet's reach, and how tall
 * the figure then stands. A name ending in a dot means both sides.
 */
const LEAN = {
  bones: [
    ["upperleg.", 1.05, 2.25, 1.05],
    ["spine", 1, 1.18, 1],
    ["upperarm.", 1, 1.45, 1],
    ["head", 0.52, 0.52, 0.52],
  ] as [string, number, number, number][],
  lift: 0.66,
  height: 2.75,
};

/** How tall the models stand in their own units. */
const NATIVE_HEIGHT = 2.2;
/** A plain humanoid is this many times as tall as its footprint is wide. */
const TALL = 3.5;
/** The game's own weapons are built for a figure 46 units tall. */
const PROP_SCALE = NATIVE_HEIGHT / 46;
/**
 * Moving on foot. The walk plays below `runFrom` body heights a second and
 * the run above it; each plays at the rate that sets the planted foot
 * moving back exactly as fast as the body moves forward, so nothing slides.
 * The rate is held between `slowest` and `fastest` times the clip's own,
 * so a dawdle never freezes the legs and a sprint never blurs them.
 */
const GAIT = {
  walk: "Walking_A",
  run: "Running_A",
  runFrom: 1.9,
  slowest: 0.55,
  fastest: 2.6,
  /** The run clip pitches the whole body forward and down, which reads as a crouch from above: this much of it is taken back at the spine (radians). */
  upright: 0.26,
  /** And this much at the neck, so the face looks ahead, not at the floor. */
  chin: 0.14,
};

/** How fast a figure's planted foot travels in each gait clip, in body heights a second at rate 1, by model and build. */
const strides = new Map<string, { walk: number; run: number }>();

/** Where in a strike clip the weapon is drawn back, and where the blow has landed. */
const DRAWN = 0.18;
const LANDED = 0.62;

interface Loaded {
  scene: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
}
const loaded = new Map<string, Loaded>();
let ready = false;

export function modelsReady(): boolean {
  return ready;
}

/** Fetch every model. Until this resolves, `modelRig` returns null. */
export async function loadModels(base: string): Promise<void> {
  const loader = new GLTFLoader();
  const one = async (file: string) => {
    const gltf = await loader.loadAsync(`${base}${file}.glb`);
    gltf.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = true;
      // A skinned figure's bounds do not follow its pose.
      m.frustumCulled = false;
    });
    loaded.set(file, { scene: gltf.scene, clips: new Map(gltf.animations.map((c) => [c.name, c])) });
  };
  // The creatures are optional: one that fails to load keeps its built figure.
  const creatures = Promise.allSettled(CREATURE_FILES.map((file) => one(`gen/${file}`)));
  const props = loadProps(base);
  const city = loadCity(base);
  await Promise.all(MODEL_FILES.map(one));
  await Promise.all([creatures, props, city]);
  ready = true;
}

/** How a creature modelled in Blender is drawn. */
export interface CreatureSpec {
  /** Height relative to the built figure it replaces. */
  size: number;
  /**
   * A second model for the boss's later phases (the Knight Commander thrown
   * from his mount), drawn from phase 2 on and in death, at its own size
   * relative to the built figure.
   */
  later?: { file: string; size: number };
  /** Parts left out when the model is measured: reach, not body (a raised lance, the slabs circling the Redactor). */
  ignore?: string[];
  /** A node of floating parts that circles the body, faster while it casts, and falls to the floor when it dies. */
  orbit?: string;
}

/**
 * Creatures modelled in Blender (tools/blender/creatures.py): the kinds that
 * are not people or skeletons, and the bosses drawn their own way. Each
 * stands as tall as the built figure it replaces, times `size`, so labels,
 * hit flashes and the fights' sense of scale stay as they were tuned.
 */
export const CREATURES: Partial<Record<EnemyKind, CreatureSpec>> = {
  charger: { size: 1.1 },
  leaper: { size: 1.1 },
  exploder: { size: 1 },
  egg: { size: 1 },
  totem: { size: 1 },
  queen: { size: 1.1 },
  warden: { size: 1 },
  colossus: { size: 1 },
  commander: { size: 1.2, later: { file: "commander_foot", size: 0.95 }, ignore: ["lance", "lance_tip"] },
  redactor: { size: 1.1, ignore: ["orbit"], orbit: "orbit" },
  // Weekly rush masters (tools/blender/boss_<kind>.py).
  tidewarden: { size: 1.15, ignore: ["shaft", "crossbar", "prong_0", "prong_1", "prong_2"] },
  gravewyrm: { size: 3 },
  forgeheart: { size: 1.1 },
  // The weekly rush's duellists and deceivers (tools/blender/boss_ashduelist.py, boss_twins.py, boss_choir.py).
  ashduelist: { size: 1.05, ignore: ["sword_r", "sword_edge_r"] },
  lumen: { size: 1.0, ignore: ["blade_l", "blade_r", "blade_edge_l", "blade_edge_r"] },
  umbra: { size: 1.0, ignore: ["crescent_r", "crescent_edge_r"] },
  choir: { size: 1.05 },
  // The weekly rush's rhythm masters (tools/blender/boss_hierophant.py, boss_magistrate.py, boss_herald.py).
  hierophant: { size: 1.1, ignore: ["staff", "hook", "staff_bell", "staff_tongue"] },
  magistrate: { size: 1.05 },
  herald: { size: 1.05, ignore: ["shaft", "fork_1", "fork_-1", "spear_spark"] },
  // The Thornmother (tools/blender/boss_thornmother.py).
  thornmother: { size: 1.2, ignore: ["root_0", "root_1", "root_2", "root_3", "root_4", "root_5", "root_6", "root_7", "root_8"] },
};

/** Every Blender-made file a creature needs, by name under gen/. */
export const CREATURE_FILES = Object.entries(CREATURES).flatMap(([kind, spec]) => (spec.later ? [kind, spec.later.file] : [kind]));

/** The built figure's height for a kind and radius, measured once. */
const builtHeight = new Map<string, number>();
function heightOf(kind: EnemyKind, radius: number): number {
  const key = `${kind}:${radius}`;
  let h = builtHeight.get(key);
  if (h === undefined) {
    const rig = buildRig(kind, radius);
    h = rig.height;
    // Measured only: its geometry was never drawn, but free it all the same.
    rig.root.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
    builtHeight.set(key, h);
  }
  return h;
}

/** Which of a creature's clips each pose plays. */
const CREATURE_CLIP: Record<Pose, string> = {
  idle: "idle",
  windup: "windup",
  attack: "attack",
  thrust: "attack",
  bow: "attack",
  cast: "cast",
  guard: "idle",
  slump: "windup",
  leap: "leap",
  down: "die",
  die: "die",
};

/** The box round a model's meshes, leaving out the named parts and all they carry. */
function measure(body: THREE.Object3D, ignore: string[]): THREE.Box3 {
  const box = new THREE.Box3();
  body.updateMatrixWorld(true);
  const skip = (o: THREE.Object3D | null): boolean => !!o && (ignore.includes(o.name) || skip(o.parent));
  body.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !skip(o)) box.expandByObject(o);
  });
  return box;
}

interface Figure {
  body: THREE.Object3D;
  height: number;
  /** Play the clip for this frame and advance by dt; `fresh` restarts it after the figure was hidden. */
  play(a: Anim, dt: number): void;
  restart(): void;
  mats: THREE.MeshStandardMaterial[];
  accents: THREE.MeshStandardMaterial[];
}

/** One loaded model as a figure: sized, with its own materials and its own clips. */
function figureOf(src: Loaded, tall: number, radius: number, ignore: string[]): Figure {
  const body = cloneSkinned(src.scene);
  // As tall as asked, but never reaching more than 2.2 times its radius from
  // its centre: hits land on the circle the simulation uses, so the body must
  // not stretch far past it.
  const size = measure(body, ignore).getSize(new THREE.Vector3());
  const scale = Math.min(tall / (size.y || 1), (radius * 2.2) / (Math.max(size.x, size.z) / 2 || 1));
  body.scale.setScalar(scale);
  const mats: THREE.MeshStandardMaterial[] = [];
  const accents: THREE.MeshStandardMaterial[] = [];
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // Geometry is the loaded model's, shared by every copy; materials are this figure's own.
    o.userData.shared = true;
    const mat = (m.material as THREE.MeshStandardMaterial).clone();
    m.material = mat;
    if (mat.name === "accent") accents.push(mat);
    else mats.push(mat);
  });
  const mixer = new THREE.AnimationMixer(body);
  let current: THREE.AnimationAction | null = null;
  let currentKey = "";
  return {
    body,
    height: size.y * scale,
    mats,
    accents,
    restart() {
      currentKey = "";
    },
    play(a, dt) {
      const name = a.pose === "idle" && a.moving ? "walk" : CREATURE_CLIP[a.pose];
      const clip = src.clips.get(name) ?? src.clips.get("idle");
      const looping = name === "idle" || name === "walk" || name === "cast";
      if (clip && name !== currentKey) {
        const next = mixer.clipAction(clip);
        next.reset();
        next.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        next.clampWhenFinished = true;
        next.fadeIn(0.12).play();
        if (current !== next) current?.fadeOut(0.12);
        current = next;
        currentKey = name;
      }
      if (current && name === "attack") {
        // The blow follows the simulation's swing.
        current.paused = true;
        current.time = current.getClip().duration * Math.min(1, a.swing);
      } else if (current) current.paused = false;
      mixer.update(dt);
    },
  };
}

/** A creature's Blender model as a rig, or null if it has not loaded. */
function creatureRig(kind: EnemyKind, radius: number): Rig | null {
  const spec = CREATURES[kind];
  const src = loaded.get(`gen/${kind}`);
  if (!spec || !src) return null;
  const ignore = spec.ignore ?? [];
  const first = figureOf(src, heightOf(kind, radius) * spec.size, radius, ignore);
  const laterSrc = spec.later ? loaded.get(`gen/${spec.later.file}`) : undefined;
  const second = spec.later && laterSrc ? figureOf(laterSrc, heightOf(kind, radius) * spec.later.size, radius, ignore) : null;
  const root = new THREE.Group();
  root.add(first.body);
  if (second) root.add(second.body);
  const all = second ? [first, second] : [first];
  // Eyes and runes glow, but held back: the game keeps bright glow for warnings.
  const accents = all.flatMap((f) => f.accents);
  const glowBase = accents.map((m) => Math.min(2.2, m.emissiveIntensity || 1));

  // The Redactor's ring of struck lines: turned and bobbed here, not by its clips.
  const orbit = spec.orbit ? first.body.getObjectByName(spec.orbit) : undefined;
  const slabs = orbit ? orbit.children.map((c) => ({ o: c, y: c.position.y })) : [];
  let spin = 0;
  let fellAt = Number.NaN;

  let shown: Figure | null = null;
  let last = Number.NaN;
  let flashed = false;
  return {
    root,
    height: Math.max(...all.map((f) => f.height)),
    animate(a: Anim) {
      const dt = Number.isNaN(last) ? 0 : Math.min(0.1, Math.max(0, a.time - last));
      last = a.time;
      // The later form from its phase on; a fallen boss always lies in its last form.
      const fig = second && (a.phase >= 2 || a.pose === "die" || a.pose === "down") ? second : first;
      if (fig !== shown) {
        for (const f of all) f.body.visible = f === fig;
        fig.restart();
        shown = fig;
      }
      fig.play(a, dt);
      if (a.flash !== flashed) {
        flashed = a.flash;
        for (const f of all) {
          for (const m of f.mats) {
            m.emissive.setHex(a.flash ? 0xffffff : 0x000000);
            m.emissiveIntensity = a.flash ? 0.9 : 0;
          }
        }
      }
      accents.forEach((m, i) => (m.emissiveIntensity = glowBase[i] * (0.35 + 0.65 * a.glow)));
      if (orbit) {
        const dead = a.pose === "die" || a.pose === "down";
        if (!dead) {
          fellAt = Number.NaN;
          // Faster while it writes.
          spin += dt * (a.pose === "cast" || a.pose === "windup" ? 2.6 : 0.7);
          orbit.rotation.y = spin;
          slabs.forEach((s, i) => (s.o.position.y = s.y + Math.sin(a.time * 2 + i) * 0.12));
        } else {
          if (Number.isNaN(fellAt)) fellAt = a.time;
          // The struck lines drop where they were and lie on the floor.
          const k = Math.min(1, (a.time - fellAt) / 0.7);
          slabs.forEach((s) => (s.o.position.y = Math.max(0.04, s.y * (1 - k * k))));
        }
      }
    },
  };
}

/** three.js strips dots from node names when it loads a file. */
const bone = (root: THREE.Object3D, name: string): THREE.Object3D | undefined => root.getObjectByName(name.replace(/\./g, ""));

/** Hair-coloured textures already made, by the texture they came from and the colour. */
const dyed = new Map<string, THREE.Texture>();

/**
 * A copy of a face texture with its hair dyed. The models paint hair in a
 * strong orange-brown and skin in a pale one, so strongly coloured warm
 * pixels are hair and are replaced, keeping their shading.
 */
function recolourHair(map: THREE.Texture, colour: number): THREE.Texture {
  const key = `${map.uuid}:${colour}`;
  const done = dyed.get(key);
  if (done) return done;
  const img = map.image as CanvasImageSource & { width: number; height: number };
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return map;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = data.data;
  const dye = new THREE.Color(colour).convertLinearToSRGB();
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    const max = Math.max(r, g, b);
    const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
    // Warm (red over green over blue) and strongly coloured: hair, not skin.
    if (!(r > g && g > b && sat > 0.5)) continue;
    const shade = max / 255;
    d[i] = dye.r * 255 * (0.6 + shade);
    d[i + 1] = dye.g * 255 * (0.6 + shade);
    d[i + 2] = dye.b * 255 * (0.6 + shade);
  }
  ctx.putImageData(data, 0, 0);
  const out = new THREE.CanvasTexture(canvas);
  out.flipY = map.flipY;
  out.colorSpace = map.colorSpace;
  out.wrapS = map.wrapS;
  out.wrapT = map.wrapT;
  out.magFilter = map.magFilter;
  out.minFilter = map.minFilter;
  dyed.set(key, out);
  return out;
}

function build(spec: ModelSpec, radius: number, hunter: boolean): Rig | null {
  const src = loaded.get(spec.file);
  const clips = loaded.get(CARRIER[spec.pack])?.clips;
  if (!ready || !src || !clips) return null;

  const height = radius * TALL * spec.size;
  const k = height / NATIVE_HEIGHT;
  const body = cloneSkinned(src.scene);
  const inner = new THREE.Group();
  inner.add(body);
  inner.scale.setScalar(k);
  // Grown proportions make the figure taller in its own units: size it by that height.
  const kLean = height / LEAN.height;
  if (spec.lean) {
    inner.scale.set(kLean * 0.9, kLean, kLean * 0.9);
    // Longer legs reach further down, so the whole body is lifted to keep the feet on the floor.
    body.position.y = LEAN.lift;
  }
  if (spec.hide) for (const name of spec.hide) body.getObjectByName(name)?.removeFromParent();
  // Bones stretched or shrunk for those proportions. Animation resets a bone's
  // scale every frame, so these are put back after each update.
  const reshaped: [THREE.Object3D, number, number, number][] = [];
  if (spec.lean) {
    for (const [name, x, y, z] of LEAN.bones) {
      for (const side of name.endsWith(".") ? ["l", "r"] : [""]) {
        const b = bone(body, name + side);
        if (b) reshaped.push([b, x, y, z]);
      }
    }
  }
  const reshape = () => {
    for (const [b, x, y, z] of reshaped) b.scale.set(x, y, z);
  };
  reshape();
  // The models face +Z; the game's figures face +X.
  inner.rotation.y = Math.PI / 2;
  const root = new THREE.Group();
  root.add(inner);
  // Shared with every other copy of this model: not to be freed with this one.
  body.traverse((o) => (o.userData.shared = true));

  // Each copy has its own materials, so it can flash and be tinted alone.
  const mats: THREE.MeshStandardMaterial[] = [];
  const eyes: THREE.MeshStandardMaterial[] = [];
  const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const old = m.material as THREE.MeshStandardMaterial;
    // A bare head keeps its face: its own copy of the material, texture and all.
    if (spec.face && m.name.endsWith("_Head")) {
      const skin = old.clone();
      skin.roughness = 0.8;
      // Toned down: bare skin under the hunter's own light burns white otherwise.
      skin.color.multiplyScalar(0.72);
      if (spec.hair !== undefined && skin.map) skin.map = recolourHair(skin.map, spec.hair);
      mats.push(skin);
      m.material = skin;
      return;
    }
    let mat = copies.get(old);
    if (!mat) {
      mat = old.clone();
      copies.set(old, mat);
      if (old.name === "Glow") eyes.push(mat);
      else {
        mats.push(mat);
        mat.roughness = 0.75;
        if (spec.flat !== undefined) {
          mat.map = null;
          mat.color.setHex(spec.flat);
          mat.roughness = 0.6;
        } else if (spec.tint !== undefined) mat.color.multiply(new THREE.Color(spec.tint));
      }
    }
    m.material = mat;
  });

  // Two points of light where the eyes are. Under a hood they are all that shows of the
  // face; on a bare face they burn only while the hunter's power is up.
  const burning: THREE.Mesh[] = [];
  const head = bone(body, "head");
  if (spec.spikes && spec.hair !== undefined && head) {
    // The skull is a ball about half a unit across, centred a little above the neck.
    const strands = new THREE.MeshStandardMaterial({ color: spec.hair, roughness: 0.5 });
    const centre = new THREE.Vector3(0, 0.52, 0);
    const up = new THREE.Vector3(0, 1, 0);
    // A close cap of hair, then layered locks over it; the face stays clear.
    // Level, and well clear of the skull all round, so no scalp shows from any side.
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.64, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.47), strands);
    cap.position.copy(centre).add(new THREE.Vector3(0, 0.02, -0.03));
    head.add(cap);
    const down = new THREE.Vector3(0, -1, 0);
    // A lock of hair lying on the skull: it starts at a point on the head and
    // falls along the surface, a little outward, swept to one side.
    const lock = (turn: number, rise: number, len: number, width: number, sweep: number, lift = 0.22) => {
      const dir = new THREE.Vector3(Math.cos(rise) * Math.sin(turn), Math.sin(rise), Math.cos(rise) * Math.cos(turn));
      const fall = down.clone().addScaledVector(dir, -down.dot(dir)).normalize();
      const side = new THREE.Vector3().crossVectors(dir, fall);
      const tip = fall.addScaledVector(side, sweep).addScaledVector(dir, lift).normalize();
      const strand = new THREE.Mesh(new THREE.ConeGeometry(width, len, 5), strands);
      strand.position.copy(centre).addScaledVector(dir, 0.6).addScaledVector(tip, len * 0.42);
      strand.quaternion.setFromUnitVectors(up, tip);
      head.add(strand);
    };
    // The fringe: uneven locks over the brow, swept across, stopping short of the eyes.
    [-0.62, -0.38, -0.14, 0.08, 0.3, 0.52].forEach((turn, i) => lock(turn, 0.62, 0.34 + 0.07 * ((i * 5) % 3), 0.15, 0.45));
    // Layers round the sides and the back, longer behind.
    for (let i = 0; i < 11; i++) {
      const turn = 0.85 + (i / 10) * (Math.PI * 2 - 1.7);
      lock(turn, 0.42, 0.42 + 0.08 * (i % 3), 0.17, i % 2 ? 0.25 : -0.2);
      lock(turn + 0.25, 0.85, 0.36, 0.16, 0.3);
    }
    // Locks over the top, lying forward from the crown, so the cap never shows bare.
    for (let i = 0; i < 8; i++) lock((i / 8) * Math.PI * 2 + 0.2, 1.12, 0.5, 0.2, i % 2 ? 0.3 : -0.3, 0.3);
    // A few wisps standing off the crown: tousled, not spiked.
    for (const [turn, rise] of [[2.6, 1.25], [3.6, 1.15], [0.6, 1.3], [4.6, 1.2]]) lock(turn, rise, 0.2, 0.07, 0.9, 1.4);
  }
  if (spec.eyes !== undefined && head) {
    const lit = new THREE.MeshStandardMaterial({ color: spec.eyes, emissive: spec.eyes, emissiveIntensity: 2.4 });
    eyes.push(lit);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(spec.face ? 0.05 : 0.07, 8, 6), lit);
      burning.push(eye);
      eye.position.set(side * 0.17, 0.42, 0.49);
      head.add(eye);
    }
  }

  // The coat: a long skirt of cloth from the hips, open at the front, that sways with the stride.
  const hips = bone(body, "hips");
  let coat: THREE.Mesh | null = null;
  if (spec.coat !== undefined && hips) {
    const cloth = new THREE.MeshStandardMaterial({ color: spec.coat, roughness: 0.85, side: THREE.DoubleSide });
    // Open over a fifth of the way round, and that gap faces forward (+Z).
    coat = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 1.25, 14, 1, true, Math.PI * 0.2, Math.PI * 1.6), cloth);
    coat.position.y = -0.52;
    coat.castShadow = true;
    hips.add(coat);
  }

  // The aura: a column of cold fire that only shows when the hunter's power is up.
  let aura: THREE.Mesh | null = null;
  if (hunter) {
    aura = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.75, 3.1, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x3050ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    aura.position.y = 1.45;
    inner.add(aura);
  }

  // Hand-held parts that came with the model.
  const slots = [bone(body, "handslot.r"), bone(body, "handslot.l")];
  const arsenal = new Map<WeaponType, THREE.Object3D>();
  for (const slot of slots) for (const part of slot?.children ?? []) part.visible = spec.show?.includes(part.name) ?? false;

  const give = (slot: THREE.Object3D | undefined, kind: Held, metal?: number): THREE.Object3D | null => {
    if (!slot) return null;
    const holder = new THREE.Group();
    // Built hanging down from the hand; the model's grip points up.
    holder.rotation.x = Math.PI;
    holder.scale.setScalar(PROP_SCALE);
    const prop = weaponProp(kind, metal);
    // A spear is gripped well forward, so its point clears the floor at rest.
    if (kind === "spear") prop.position.y = 16;
    holder.add(prop);
    slot.add(holder);
    return holder;
  };
  if (spec.right) give(slots[0], spec.right);
  if (spec.left) give(slots[1], spec.left);
  if (hunter) {
    // One holder for each weapon type; what hangs in it is rebuilt when the gear changes.
    for (const type of ["dagger", "sword", "spear", "bow", "staff"] as const) {
      if (!slots[0]) continue;
      const holder = new THREE.Group();
      holder.rotation.x = Math.PI;
      holder.scale.setScalar(PROP_SCALE);
      slots[0].add(holder);
      arsenal.set(type, holder);
    }
  }
  let made = "";
  /** Put the weapon in hand into its holder, built for its rarity and element. */
  const arm = (type: WeaponType, look: WeaponLook) => {
    const key = lookKey(type, look);
    if (key === made) return;
    made = key;
    const holder = arsenal.get(type);
    if (!holder) return;
    for (const old of [...holder.children]) {
      holder.remove(old);
      old.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | undefined;
        if (mat && !mat.userData.shared) mat.dispose();
      });
    }
    const model = weaponModel(type, look);
    // A spear is gripped well forward, so its point clears the floor at rest.
    if (type === "spear") model.position.y = 16;
    holder.add(model);
  };

  const mixer = new THREE.AnimationMixer(body);
  const actions = new Map<string, THREE.AnimationAction>();
  const action = (name: string): THREE.AnimationAction | null => {
    let a = actions.get(name);
    if (!a) {
      const clip = clips.get(name);
      if (!clip) return null;
      a = mixer.clipAction(clip);
      actions.set(name, a);
    }
    return a;
  };

  // How fast the planted foot moves in the walk and the run, measured once per model and build.
  const strideKey = `${spec.file}:${spec.lean ? "lean" : ""}`;
  let stride = strides.get(strideKey);
  if (!stride) {
    stride = { walk: footSpeed(root, body, mixer, clips.get(GAIT.walk), reshape) / height, run: footSpeed(root, body, mixer, clips.get(GAIT.run), reshape) / height };
    strides.set(strideKey, stride);
  }
  const spine = bone(body, "spine");
  const neck = bone(body, "head");

  let current: THREE.AnimationAction | null = null;
  let currentKey = "";
  let last = Number.NaN;
  let flashed = false;

  return {
    root,
    height,
    animate(a: Anim) {
      const dt = Number.isNaN(last) ? 0 : Math.min(0.1, Math.max(0, a.time - last));
      last = a.time;

      const strike = hunter && a.weapon ? HUNTER_STRIKE[a.weapon] : hunter ? "Unarmed_Melee_Attack_Punch_A" : spec.strike;
      const thrust = hunter && a.weapon === "spear" ? "2H_Melee_Attack_Stab" : (spec.thrust ?? strike);
      // Walk or run by how fast the figure really goes; with no speed given, run as before.
      const pace = a.speed === undefined ? -1 : a.speed / height;
      const gait = pace >= 0 && pace < GAIT.runFrom && stride.walk > 0 ? GAIT.walk : GAIT.run;
      const clipFor: Record<Pose, string> = {
        idle: a.moving ? gait : (spec.idle ?? "Idle"),
        windup: strike,
        attack: strike,
        thrust,
        bow: "2H_Ranged_Shoot",
        cast: spec.cast ?? "Spellcast_Shoot",
        guard: "Blocking",
        slump: "Hit_A",
        leap: "Jump_Idle",
        down: "Lie_Idle",
        die: "Death_A",
      };
      const name = clipFor[a.pose];
      const looping = a.pose === "idle" || a.pose === "guard" || a.pose === "leap" || a.pose === "down" || name === "Blocking";
      const next = action(name);

      if (next && name !== currentKey) {
        next.reset();
        next.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        next.clampWhenFinished = true;
        next.fadeIn(0.1).play();
        if (!looping) next.time = next.getClip().duration * DRAWN;
        current?.fadeOut(0.1);
        current = next;
        currentKey = name;
      }
      if (current && !looping) {
        const length = current.getClip().duration;
        if (hunter) {
          // The hunter's swing follows the simulation exactly.
          current.paused = true;
          current.time = length * (DRAWN + (LANDED - DRAWN) * a.swing);
        } else if (a.pose === "windup" || a.pose === "slump") {
          // Held drawn back until the blow is let go.
          current.paused = true;
          current.time = length * (a.pose === "slump" ? 0.4 : DRAWN);
        } else {
          current.paused = false;
          current.timeScale = 1.6;
        }
      } else if (current) {
        current.paused = false;
        const own = name === GAIT.walk ? stride.walk : name === GAIT.run ? stride.run : 0;
        // Feet keep pace with the ground: the clip's rate is the speed over the clip's own foot speed.
        current.timeScale = own > 0 && pace >= 0 ? Math.min(GAIT.fastest, Math.max(GAIT.slowest, pace / own)) : name === GAIT.run ? 1.25 : 1;
      }
      mixer.update(dt);
      reshape();
      if (name === GAIT.run) {
        // Stand the run up: the clip's forward pitch, taken back at the spine and the neck.
        if (spine) spine.rotation.x -= GAIT.upright;
        if (neck) neck.rotation.x -= GAIT.chin;
      }

      if (spec.hover) inner.position.y = spec.hover + Math.sin(a.time * 2.4) * 2;

      if (a.flash !== flashed) {
        flashed = a.flash;
        for (const m of mats) {
          m.emissive.setHex(a.flash ? 0xffffff : 0x000000);
          m.emissiveIntensity = a.flash ? 0.9 : 0;
        }
      }
      for (const m of eyes) m.emissiveIntensity = (hunter ? 2.2 : 0.6) + a.glow * 2.4;
      if (spec.face) for (const eye of burning) eye.visible = a.glow > 0.31;
      if (coat) coat.rotation.x = a.moving ? -0.22 + Math.sin(a.time * 9) * 0.06 : Math.sin(a.time * 1.4) * 0.02;
      if (aura) {
        // Nothing at rest; full when Surge, Fury or Blood Price is running.
        const power = Math.max(0, (a.glow - 0.3) / 0.7);
        if (a.aura !== undefined) (aura.material as THREE.MeshBasicMaterial).color.setHex(a.aura);
        (aura.material as THREE.MeshBasicMaterial).opacity = power * (0.13 + 0.05 * Math.sin(a.time * 11));
        aura.rotation.y = a.time * 2.5;
        aura.scale.y = 1 + 0.12 * Math.sin(a.time * 7);
        aura.visible = power > 0;
      }

      // Bare hands show nothing at all.
      for (const [type, g] of arsenal) g.visible = type === a.weapon;
      if (hunter && a.weapon) arm(a.weapon, a.gear ?? { rarity: null, element: null });
      if (hunter && a.weapon) {
        const held = arsenal.get(a.weapon);
        if (held) animateWeapon(held, a.time);
      }
      if (hunter && a.weapon === "bow") bend(arsenal.get("bow"), a.draw ?? 0);
      if (hunter && a.weapon === "staff") {
        // The staff's head turns slowly and swells as a bolt leaves it.
        arsenal.get("staff")?.traverse((o) => {
          if (o.userData.orb) {
            o.rotation.y = a.time * 1.6;
            o.scale.setScalar(1 + 0.35 * Math.max(0, 1 - a.swing * 2) * (a.pose === "bow" || a.pose === "attack" ? 1 : 0));
          }
        });
      }
    },
  };
}

/**
 * How fast the planted foot moves back in a looping gait clip at rate 1, in
 * the figure's own units a second: sampled once, over the lowest part of the
 * foot's path, with the figure facing +X. Zero if there is no such clip.
 */
function footSpeed(root: THREE.Object3D, body: THREE.Object3D, mixer: THREE.AnimationMixer, clip: THREE.AnimationClip | undefined, reshape: () => void): number {
  const foot = bone(body, "foot.l");
  if (!clip || !foot) return 0;
  const act = mixer.clipAction(clip);
  act.reset().play();
  const at = new THREE.Vector3();
  const steps = 48;
  const path: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    act.time = (clip.duration * i) / steps;
    mixer.update(0);
    reshape();
    root.updateMatrixWorld(true);
    root.worldToLocal(foot.getWorldPosition(at));
    path.push({ x: at.x, y: at.y });
  }
  act.stop();
  mixer.uncacheAction(clip);
  const low = Math.min(...path.map((p) => p.y));
  const high = Math.max(...path.map((p) => p.y));
  const planted = low + (high - low) * 0.2;
  const dt = clip.duration / steps;
  let sum = 0;
  let n = 0;
  for (let i = 1; i < path.length; i++) {
    if (path[i].y > planted || path[i - 1].y > planted) continue;
    sum += (path[i - 1].x - path[i].x) / dt;
    n++;
  }
  return n > 0 ? Math.max(0, sum / n) : 0;
}

/**
 * Draw the bow: the string's two halves pulled back to the nock, the limbs
 * bending in, and the arrow on the string while it is drawn.
 */
export function bend(holder: THREE.Object3D | undefined, draw: number): void {
  if (!holder) return;
  const d = Math.max(0, Math.min(1, draw)) * 9;
  holder.traverse((o) => {
    if (o.userData.nock) {
      for (const half of o.children) {
        const side = half.userData.half as number;
        // Each bow's string is as long as its limbs reach.
        const r = (half.userData.len as number | undefined) ?? 11;
        const len = Math.hypot(d, r);
        half.position.set(-d / 2, (side * r) / 2, 0);
        half.rotation.z = side * Math.atan2(d, r);
        half.scale.y = len / r;
      }
    }
    if (o.userData.limbs) o.scale.x = 1 - d * 0.02;
    if (o.userData.arrow) {
      o.visible = d > 0.5;
      o.position.x = -d;
    }
  });
}

/** A modelled townsperson of the given look, or null until the models have loaded. */
export function townRig(look: number, radius = 14): Rig | null {
  const n = TOWNSFOLK_MODELS.length;
  return build(TOWNSFOLK_MODELS[((Math.floor(look) % n) + n) % n], radius, false);
}

/** A modelled figure for an enemy kind, or null if it has none or they have not loaded. */
export function modelRig(kind: ActorKind, radius = 14): Rig | null {
  if (kind === "player") return build(HUNTER_MODEL, radius, true);
  if (kind === "mara" || kind === "dov" || kind === "rival") return build(NPC_MODELS[kind], radius, false);
  const made = creatureRig(kind, radius);
  if (made) return made;
  const spec = MODELS[kind];
  return spec ? build(spec, radius, false) : null;
}
