import * as THREE from "three";
import { seeded } from "../engine/rng";
import { KINDS, RANK_IDS, type EnemyKind } from "../game/config";
import { BUILDINGS, PORTALS, TOWN, TOWN_PROPS, type BuildingId, type PortalId } from "../game/hub";
import { itemDef } from "../game/items";
import { isCaller, type World } from "../game/state";
import { PORTAL_RULES } from "../game/town";
import { roomStaged } from "../game/cutscenes";
import { cityCopy, cityReady, citySource } from "./cityModels";
import { flame } from "./fire";
import { modelRig, modelsReady, townRig } from "./models";
import { buildRig, groundSpeed, type Rig } from "./rigs";
import { lookOf, weaponModel } from "./weapons";

/**
 * Veyra's plaza at dusk, drawn in place of a gate room whenever the hunter
 * is in town (`w.town`). Everything here is drawing only: the plaza's rules
 * (where one may walk, who stands where) are in src/game/hub.ts and town.ts.
 *
 * The buildings and pieces come from city.glb (tools/blender/city.py), one
 * unit there being ten here; until it arrives, plain built shapes stand in.
 * The scene's own lights are borrowed and re-set while the town is shown and
 * given back when it goes: their number never changes (see CLAUDE.md).
 */

/** The city is modelled at a tenth of the game's size. */
const S = 10;

/** Lanterns, fires and the Ledger's light: where a borrowed torch light may sit. */
interface Lamp {
  x: number;
  y: number;
  z: number;
  color: number;
  base: number;
  phase: number;
}

/** The scene's lights and settings the town borrows. */
export interface TownLights {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  sun: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  ambient: THREE.AmbientLight;
  player: THREE.PointLight;
  torches: THREE.PointLight[];
  /** How many of the torch lights may be lit at this quality. */
  lit: number;
}

/** What the gate rooms had, to give back on leaving. */
interface Saved {
  sun: [THREE.Color, number, THREE.Vector3, THREE.Vector3];
  rim: [THREE.Color, number, THREE.Vector3, THREE.Vector3];
  hemi: [THREE.Color, THREE.Color, number];
  ambient: [THREE.Color, number];
  fog: THREE.Fog | THREE.FogExp2 | null;
  background: THREE.Color | THREE.Texture | null;
  exposure: number;
}

/** The dusk: a low warm sun from the west, a cool sky, a warm ground bounce. */
const DUSK = {
  sun: 0xffa45c,
  sunIntensity: 2.6,
  /** From the plaza toward the sun: low in the west, a little north. */
  sunFrom: new THREE.Vector3(-0.8, 0.5, -0.33).normalize(),
  rim: 0x7088ff,
  rimIntensity: 0.55,
  sky: 0x9aa4e0,
  ground: 0x4a3a30,
  hemiIntensity: 1.15,
  ambient: 0xe8dcd0,
  ambientIntensity: 0.45,
  fog: 0x40344a,
  fogDensity: 0.00018,
  exposure: 1.35,
  /** The hunter's own lamp, warmer and gentler than in a gate. */
  player: 0xffd2a0,
  playerIntensity: 6000,
};

/** Roughly how high each building's roof stands, for the smoke and the camera's sake. */
const FLAME_LOOK = {
  lamp: { r: 2, h: 5, base: 5500, color: 0xffb050 },
  fire: { r: 4.5, h: 13, base: 7000, color: 0xff8a3c },
  blue: { r: 4, h: 12, base: 8000, color: 0x5ee6ff },
};

/**
 * How a building's model is turned about the vertical (three.js rotation.y):
 * each is built with its front toward the plaza's south (+y) and turned to
 * face its own way; the lodge and trophy hall are built as they stand.
 */
export function buildingTurn(id: BuildingId, facing: number): number {
  if (id === "lodge" || id === "trophies") return 0;
  return -(facing - Math.PI / 2);
}

/** Every piece of city.glb the view asks for by name. */
export const CITY_PIECES = [
  ...BUILDINGS.map((b) => `bld_${b.id}`),
  "portal",
  "lantern_post",
  "stall_0",
  "stall_1",
  "tree",
  "fountain",
  "city_wall",
  "wall_tower",
  "house_0",
  "house_1",
  "house_2",
  "house_3",
  "spire",
];

/** Who stands in for Mara and Dov before the models arrive. */
const STAND_IN = { mara: "pyro", dov: "brute" } as const;

/**
 * Where the extra stalls of a growing city stand: in the market lane behind
 * the plaza's north edge. Only two, from Rank C: the square stays open and calm.
 */
const LANE_STALLS: [number, number][] = [
  [380, -95],
  [1820, -95],
];

/** The rank from which the lane stalls appear. */
const LANE_STALL_RANK = 2;

/** One string of bunting, between the two trees before the Association, clear of the open square. */
const BUNTING: [number, number, number, number] = [1000, 380, 1400, 380];

/**
 * How brightly the town's lit materials glow. Kept low and steady: the plaza
 * is a quiet evening, and glow is saved for what the player must notice.
 */
const GLOW = {
  window: 0.6,
  glass: 0.15,
  accent: 0.55,
  /** The echo yard's violet: for a Caller, and barely at all for anyone else. */
  violetCaller: 0.7,
  violetOther: 0.25,
  forge: 0.6,
  water: 0.18,
  /** The Association's seal and plaque. */
  sign: 0.3,
  plaque: 0.12,
};

/** How near a passer-by may come to anyone acting in a scene in the plaza before it steps out of view. */
const CAST_CLEARANCE = 90;

/** The fountain's spray: droplets in a soft arc from its top. */
const SPRAY = 90;

/** The plaza's cobbles: rounded stones in rows, each its own warm grey, grit between. */
function cobbles(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#2e2620";
  ctx.fillRect(0, 0, size, size);
  const rows = 22;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -Math.random() * 40;
    while (x < size) {
      const w = h * (0.8 + Math.random() * 0.7);
      const v = 112 + Math.floor(Math.random() * 46);
      const warm = Math.random() * 8;
      const draw = (ox: number) => {
        const cx = x + w / 2 + ox;
        const cy = r * h + h / 2;
        const g = ctx.createRadialGradient(cx - w * 0.15, cy - h * 0.2, 1, cx, cy, w * 0.6);
        g.addColorStop(0, `rgb(${v + 16 + warm},${v + 13},${v + 10})`);
        g.addColorStop(1, `rgb(${v - 34 + warm},${v - 36},${v - 38})`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, w / 2 - 3, h / 2 - 3, (Math.random() - 0.5) * 0.2, 0, Math.PI * 2);
        ctx.fill();
      };
      draw(0);
      // Stones cut by the edge carry on from the other side, so the tiling has no seam.
      if (x + w > size) draw(-size);
      x += w;
    }
  }
  for (let k = 0; k < 9000; k++) {
    ctx.fillStyle = `rgba(${Math.random() < 0.5 ? "20,14,10" : "255,240,220"},${Math.random() * 0.08})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** A small square texture painted in code. */
function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Distance from a point to a segment, for worn paths. */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - dx * k, py - ay - dy * k);
}

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 sunDir;
  uniform float time;
  varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float up = clamp(vDir.y, -0.2, 1.0);
    vec3 horizon = vec3(1.0, 0.62, 0.38);
    vec3 mid = vec3(0.72, 0.42, 0.52);
    vec3 zenith = vec3(0.16, 0.17, 0.36);
    vec3 c = mix(horizon, mid, smoothstep(0.0, 0.25, up));
    c = mix(c, zenith, smoothstep(0.2, 0.8, up));
    float sun = max(0.0, dot(vDir, sunDir));
    c += vec3(1.0, 0.7, 0.4) * pow(sun, 10.0) * 0.6 + vec3(1.0, 0.85, 0.6) * pow(sun, 300.0) * 2.0;
    // Soft clouds in bands, lit from beneath on the sun's side.
    vec2 uv = vDir.xz / max(0.15, vDir.y + 0.25) * 1.6 + vec2(time * 0.004, 0.0);
    float n = noise(uv * 2.0) * 0.6 + noise(uv * 5.0) * 0.3 + noise(uv * 11.0) * 0.1;
    float cloud = smoothstep(0.55, 0.8, n) * smoothstep(-0.05, 0.25, up) * (1.0 - smoothstep(0.6, 0.95, up));
    vec3 lit = mix(vec3(0.55, 0.36, 0.45), vec3(1.0, 0.72, 0.5), pow(sun, 3.0));
    c = mix(c, lit, cloud * 0.7);
    gl_FragColor = vec4(c, 1.0);
  }
`;

/**
 * The portal's oval opening in the file (tools/blender/city.py portal()), in
 * game units for a dais of 70: its half-width, half-height and centre's height.
 */
const PORTAL_OPEN = { rx: 42, rz: 72, y: 88 };

const SWIRL_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SWIRL_FRAGMENT = /* glsl */ `
  uniform float time;
  uniform float open;
  uniform vec3 color;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float a = atan(p.y, p.x);
    float arms = sin(a * 3.0 + r * 9.0 - time * 2.2) * 0.5 + 0.5;
    float fine = sin(a * 7.0 - r * 16.0 + time * 3.1) * 0.5 + 0.5;
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    float rim = smoothstep(0.75, 0.98, r) * (1.0 - smoothstep(0.98, 1.0, r));
    float k = 0.25 + 0.35 * arms + 0.15 * fine + core * 0.3 + rim * 0.5;
    // Deep blue with cyan arms and a brighter rim: it should read as a way through, not a mirror.
    vec3 deep = vec3(0.02, 0.04, 0.13);
    vec3 c = mix(deep, color * 0.6, k * (0.15 + 0.45 * open));
    c += color * rim * 0.25 * open;
    c += vec3(0.6, 0.85, 1.0) * core * core * 0.1 * open;
    // Worked out as display colours; the renderer's output pass brightens linear ones, so convert back.
    gl_FragColor = vec4(pow(c, vec3(2.2)), 0.92);
  }
`;

/** Soft round puffs of chimney smoke, each its own size and fade. */
const SMOKE_VERTEX = /* glsl */ `
  attribute float alpha;
  attribute float size;
  varying float vAlpha;
  void main() {
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (900.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const SMOKE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float k = smoothstep(0.5, 0.1, length(d));
    gl_FragColor = vec4(color, k * vAlpha);
  }
`;

const MAX_SMOKE = 420;
const PUFFS = 14;
/** Fireflies and a few embers: enough to feel alive, few enough to stay calm. */
const MOTES = 48;
/** The lamps' lent lights, scaled down so the plaza glows warm without glare. */
const LAMP_SCALE = 0.7;

interface Person {
  key: string;
  rig: Rig;
}

export class TownView {
  private root = new THREE.Group();
  private active = false;
  private built = "";
  private saved: Saved | null = null;
  /** Materials every copy of the city shares, freed when the town goes. */
  private mats: Record<string, THREE.MeshStandardMaterial> = {};
  private textures: THREE.Texture[] = [];
  private lamps: Lamp[] = [];
  private swayers: { o: THREE.Object3D; x: number; z: number; phase: number }[] = [];
  private rankers: { o: THREE.Object3D; rank: number }[] = [];
  private locks: THREE.Object3D[] = [];
  private portals: { id: PortalId; mat: THREE.ShaderMaterial }[] = [];
  private smokeAt: THREE.Vector3[] = [];
  /** Where each fountain's water leaves its top, and the droplets in flight. */
  private spoutAt: THREE.Vector3[] = [];
  private spray: THREE.Points | null = null;
  private drops: { x: number; y: number; z: number; vx: number; vy: number; vz: number; from: number }[] = [];
  private smoke: THREE.Points | null = null;
  private puffs: { x: number; y: number; z: number; age: number; life: number; vx: number; vz: number; size: number }[] = [];
  private motes: THREE.Points | null = null;
  private mote: { x: number; y: number; z: number; vx: number; vy: number; vz: number; phase: number }[] = [];
  private sky: THREE.Mesh | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private people = new Map<number, Person>();
  private instanced: THREE.InstancedMesh[] = [];

  constructor(
    scene: THREE.Scene,
    private free: (root: THREE.Object3D) => void,
  ) {
    this.root.visible = false;
    scene.add(this.root);
  }

  /** True while the town is on show. */
  get shown(): boolean {
    return this.active;
  }

  /**
   * Draw the town for this frame, or put it away. Call every frame after the
   * room's own torches are set, so the town's lighting wins while it shows.
   */
  sync(w: World, dt: number, clock: number, alpha: number, L: TownLights, target: THREE.Vector3): boolean {
    if (!w.town || roomStaged(w)) {
      if (this.active) this.leave(L);
      return false;
    }
    if (!this.active) this.enter(L);
    const key = this.keyOf(w);
    if (key !== this.built) {
      this.teardown();
      this.build(w);
      this.built = key;
    }
    this.light(L, target, clock);
    this.animate(w, dt, clock, target);
    this.syncPeople(w, alpha, clock);
    return true;
  }

  /** Everything the town's look depends on that can change while the hunter is in it. */
  private keyOf(w: World): string {
    const pr = w.profile;
    const trophies = this.trophyKinds(w).join(",");
    return [cityReady(), modelsReady(), pr.hunterRank, isCaller(pr), trophies, this.mythics(w).join(",")].join("|");
  }

  private trophyKinds(w: World): EnemyKind[] {
    return (Object.keys(KINDS) as EnemyKind[]).filter((k) => KINDS[k].boss && (w.profile.bossKills[k] ?? 0) > 0).slice(0, 8);
  }

  /** The mythic weapons the hunter owns, worn first, at most one rack each. */
  private mythics(w: World): string[] {
    const pr = w.profile;
    const all = [pr.equipped.weapon, pr.equipped.weapon2, ...pr.inventory].filter((x): x is string => !!x);
    const out: string[] = [];
    for (const it of all) {
      const d = itemDef(it);
      if (d?.rarity === "mythic" && d.weapon && !out.includes(it)) out.push(it);
    }
    return out.slice(0, 4);
  }

  private enter(L: TownLights): void {
    this.active = true;
    this.root.visible = true;
    const s = L.scene;
    this.saved = {
      sun: [L.sun.color.clone(), L.sun.intensity, L.sun.position.clone(), L.sun.target.position.clone()],
      rim: [L.rim.color.clone(), L.rim.intensity, L.rim.position.clone(), L.rim.target.position.clone()],
      hemi: [L.hemi.color.clone(), L.hemi.groundColor.clone(), L.hemi.intensity],
      ambient: [L.ambient.color.clone(), L.ambient.intensity],
      fog: s.fog,
      background: s.background as THREE.Color | THREE.Texture | null,
      exposure: L.renderer.toneMappingExposure,
    };
    // The same kind of fog as the rooms (a change of kind would rebuild every shader), in dusk colours.
    s.fog = new THREE.FogExp2(DUSK.fog, DUSK.fogDensity);
    s.background = new THREE.Color(DUSK.fog);
  }

  private leave(L: TownLights): void {
    this.active = false;
    this.root.visible = false;
    this.teardown();
    this.built = "";
    const v = this.saved;
    if (!v) return;
    L.sun.color.copy(v.sun[0]);
    L.sun.intensity = v.sun[1];
    L.sun.position.copy(v.sun[2]);
    L.sun.target.position.copy(v.sun[3]);
    L.rim.color.copy(v.rim[0]);
    L.rim.intensity = v.rim[1];
    L.rim.position.copy(v.rim[2]);
    L.rim.target.position.copy(v.rim[3]);
    L.hemi.color.copy(v.hemi[0]);
    L.hemi.groundColor.copy(v.hemi[1]);
    L.hemi.intensity = v.hemi[2];
    L.ambient.color.copy(v.ambient[0]);
    L.ambient.intensity = v.ambient[1];
    L.scene.fog = v.fog;
    L.scene.background = v.background;
    L.renderer.toneMappingExposure = v.exposure;
    for (const t of L.torches) t.intensity = 0;
    this.saved = null;
  }

  /** Set the borrowed lights for the dusk, the sun following the camera so its shadows cover the view. */
  private light(L: TownLights, target: THREE.Vector3, clock: number): void {
    L.sun.color.setHex(DUSK.sun);
    L.sun.intensity = DUSK.sunIntensity;
    L.sun.position.copy(target).addScaledVector(DUSK.sunFrom, 1500);
    L.sun.target.position.copy(target);
    L.sun.target.updateMatrixWorld();
    L.rim.color.setHex(DUSK.rim);
    L.rim.intensity = DUSK.rimIntensity;
    L.rim.position.set(target.x + 700, 500, target.z + 300);
    L.rim.target.position.copy(target);
    L.rim.target.updateMatrixWorld();
    L.hemi.color.setHex(DUSK.sky);
    L.hemi.groundColor.setHex(DUSK.ground);
    L.hemi.intensity = DUSK.hemiIntensity;
    L.ambient.color.setHex(DUSK.ambient);
    L.ambient.intensity = DUSK.ambientIntensity;
    L.renderer.toneMappingExposure = DUSK.exposure;
    if (L.player.intensity > 0) {
      L.player.color.setHex(DUSK.player);
      L.player.intensity = DUSK.playerIntensity;
    }
    // Lend the torch lights to the lamps nearest the view, fading them in and out with distance.
    const near = this.lamps
      .map((l) => ({ l, d: Math.hypot(l.x - target.x, l.z - target.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, L.lit);
    L.torches.forEach((light, i) => {
      const n = near[i];
      light.userData.torch = null;
      if (!n) {
        light.intensity = 0;
        return;
      }
      const fade = 1 - THREE.MathUtils.smoothstep(n.d, 650, 1050);
      light.position.set(n.l.x, n.l.y, n.l.z);
      light.color.setHex(n.l.color);
      // Lamps breathe a little rather than flicker: a calm evening.
      light.intensity = n.l.base * LAMP_SCALE * fade * (0.94 + 0.06 * Math.sin(clock * 1.3 + n.l.phase));
    });
  }

  // ------------------------------------------------------------ building

  private material(name: string, make: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
    let m = this.mats[name];
    if (!m) {
      m = make();
      // Shared by every copy: freed once, with the town.
      m.userData.shared = true;
      this.mats[name] = m;
    }
    return m;
  }

  /** The town's own materials, by the names the Blender file gives them. */
  private cityMats(): Record<string, THREE.MeshStandardMaterial> {
    const std = (p: THREE.MeshStandardMaterialParameters) => () => new THREE.MeshStandardMaterial({ vertexColors: true, ...p });
    return {
      paint: this.material("paint", std({ roughness: 0.9 })),
      metal: this.material("metal", std({ roughness: 0.45, metalness: 0.7 })),
      glass: this.material("glass", std({ roughness: 0.2, emissive: 0xffb070, emissiveIntensity: GLOW.glass })),
      window: this.material("window", std({ roughness: 0.5, emissive: 0xffa040, emissiveIntensity: GLOW.window })),
      accent: this.material("accent", std({ roughness: 0.4, emissive: 0x5ee6ff, emissiveIntensity: GLOW.accent })),
      violet: this.material("violet", std({ roughness: 0.4, emissive: 0x8a6cff, emissiveIntensity: GLOW.violetOther })),
      forge: this.material("forge", std({ roughness: 0.8, emissive: 0xff5a1a, emissiveIntensity: GLOW.forge })),
      water: this.material("water", std({ color: 0x8ab8d0, roughness: 0.08, metalness: 0.3, emissive: 0x1a4a6a, emissiveIntensity: GLOW.water })),
    };
  }

  /** A copy of a piece from city.glb placed at a plaza point, or null before the file arrives. */
  private piece(name: string, x: number, y: number, turn: number, scale = 1, flames = true): THREE.Object3D | null {
    const made = cityCopy(name, this.cityMats());
    if (!made) return null;
    made.scale.setScalar(S * scale);
    made.position.set(x, 0, y);
    made.rotation.y = turn;
    this.root.add(made);
    made.updateMatrixWorld(true);
    made.traverse((o) => {
      const n = o.name;
      if (n.startsWith("flame") && flames) this.addFlame(o, n.includes("blue"), scale);
      else if (n.startsWith("smoke")) this.smokeAt.push(o.getWorldPosition(new THREE.Vector3()));
      else if (n.startsWith("spout")) this.spoutAt.push(o.getWorldPosition(new THREE.Vector3()));
      else if (n.startsWith("ledger")) {
        const at = o.getWorldPosition(new THREE.Vector3());
        this.lamps.push({ x: at.x, y: at.y, z: at.z, color: 0x5ee6ff, base: 18000, phase: 0 });
      }
      const rank = /^rank(\d)/.exec(n);
      if (rank) this.rankers.push({ o, rank: Number(rank[1]) });
      if (n.includes("sway")) this.swayers.push({ o, x: o.rotation.x, z: o.rotation.z, phase: Math.random() * 10 });
      if (n.startsWith("lock")) this.locks.push(o);
    });
    return made;
  }

  /** A fire at a marked place: a lamp's small flame up high, a brazier's or hearth's low down. */
  private addFlame(mark: THREE.Object3D, blue: boolean, scale: number): void {
    const at = mark.getWorldPosition(new THREE.Vector3());
    const look = blue ? FLAME_LOOK.blue : at.y > 30 * scale ? FLAME_LOOK.lamp : FLAME_LOOK.fire;
    const f = flame(look.color, look.r * scale, look.h * scale);
    f.position.copy(at).sub(new THREE.Vector3(0, look === FLAME_LOOK.lamp ? 3 : 0, 0));
    this.root.add(f);
    this.lamps.push({ x: at.x, y: at.y + look.h * 0.6, z: at.z, color: look.color, base: look.base, phase: Math.random() * 10 });
  }

  private build(w: World): void {
    const pr = w.profile;
    const rank = RANK_IDS.indexOf(pr.hunterRank);
    const rng = seeded(4242);
    this.buildGround();
    this.buildSky();

    for (const b of BUILDINGS) {
      const made = this.piece(`bld_${b.id}`, b.x, b.y, buildingTurn(b.id, b.facing));
      if (!made) this.root.add(this.standIn(b.w * 0.92, b.h * 0.92, b.id === "archive" || b.id === "merchant" ? 70 : 140, b.x, b.y, 0xb89a78));
      if (made && b.id === "association") this.signs(made, pr.hunterRank);
      if (made && b.id === "trophies") this.trophies(made, w);
      if (made && b.id === "lodge") this.racks(made, w);
    }
    TOWN_PROPS.forEach((p, i) => {
      const name = p.kind === "lantern" ? "lantern_post" : p.kind === "stall" ? `stall_${i % 2}` : p.kind;
      const scale = p.kind === "fountain" ? p.r / 100 : 1;
      if (!this.piece(name, p.x, p.y, p.kind === "stall" ? 0 : rng() * 6, scale)) this.root.add(this.standIn(p.r * 1.4, p.r * 1.4, p.kind === "lantern" ? 100 : 60, p.x, p.y, 0x6a5a48));
    });
    for (const p of PORTALS) this.portal(p.id, p.x, p.y, p.r);
    // A growing city: a couple of stalls open in the market lane once the hunter is known.
    if (rank >= LANE_STALL_RANK) LANE_STALLS.forEach(([x, y], i) => this.piece(`stall_${i % 2}`, x, y, 0));
    this.bunting(...BUNTING, 0);
    this.ring();
    this.makeSmoke();
    this.makeMotes();
    this.makeSpray();
  }

  /** A plain block with a darker roof, standing in for a model not yet loaded. */
  private standIn(w: number, d: number, h: number, x: number, y: number, colour: number): THREE.Object3D {
    const g = new THREE.Group();
    const wall = this.material("standin_wall", () => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9 }));
    const top = this.material("standin_roof", () => new THREE.MeshStandardMaterial({ color: 0x7a3a2a, roughness: 0.85 }));
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
    body.position.y = h / 2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2, h * 0.5, 4), top);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(w / Math.hypot(w, d) * 1.45, 1, d / Math.hypot(w, d) * 1.45);
    roof.position.y = h + h * 0.25;
    for (const m of [body, roof]) {
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    g.position.set(x, 0, y);
    return g;
  }

  /** Cobbles over the whole plaza and the lanes beyond, worn lighter along the paths people walk. */
  private buildGround(): void {
    const tex = cobbles();
    this.textures.push(tex);
    const margin = 900;
    const W = TOWN.w + margin * 2;
    const H = TOWN.h + margin * 2;
    tex.repeat.set(W / 160, H / 160);
    const geo = new THREE.PlaneGeometry(W, H, 120, 80);
    geo.rotateX(-Math.PI / 2);
    geo.translate(TOWN.w / 2, 0, TOWN.h / 2);
    const pos = geo.attributes.position;
    const colours = new Float32Array(pos.count * 3);
    const paths: [number, number, number, number][] = [];
    const hub = PORTALS[0];
    for (const b of BUILDINGS) paths.push([hub.x, hub.y, b.door.x, b.door.y]);
    for (const p of PORTALS) paths.push([hub.x, hub.y, p.x, p.y]);
    const rng = seeded(77);
    const stains = Array.from({ length: 40 }, () => [rng() * TOWN.w, rng() * TOWN.h, 40 + rng() * 120] as const);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getZ(i);
      let k = 0.92;
      // Worn smooth and paler along the ways to every door and portal.
      const d = Math.min(...paths.map((p) => toSegment(x, y, ...p)));
      k += 0.14 * (1 - THREE.MathUtils.smoothstep(d, 20, 110));
      for (const [sx, sy, sr] of stains) k -= 0.12 * (1 - THREE.MathUtils.smoothstep(Math.hypot(x - sx, y - sy), sr * 0.3, sr));
      // Soot round the smithy's yard.
      k -= 0.2 * (1 - THREE.MathUtils.smoothstep(Math.hypot(x - 470, y - 470), 40, 220));
      // Beyond the plaza, the lanes between the houses lie in the houses' shade.
      const out = Math.max(-x, x - TOWN.w, -y, y - TOWN.h, 0);
      k *= 1 - 0.35 * THREE.MathUtils.smoothstep(out, 0, 200);
      colours[i * 3] = k * 0.96;
      colours[i * 3 + 1] = k * 0.92;
      colours[i * 3 + 2] = k * 0.88;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    const mat = new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.93, metalness: 0.02 });
    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    ground.position.y = 0.2;
    this.root.add(ground);
    // A kerb of pale stone round the plaza's edge, where the lanes begin.
    const kerb = this.material("kerb", () => new THREE.MeshStandardMaterial({ color: 0xa89880, roughness: 0.9 }));
    for (const [x, y, w, d] of [
      [TOWN.w / 2, -6, TOWN.w + 12, 12],
      [TOWN.w / 2, TOWN.h + 6, TOWN.w + 12, 12],
      [-6, TOWN.h / 2, 12, TOWN.h],
      [TOWN.w + 6, TOWN.h / 2, 12, TOWN.h],
    ] as const) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 3, d), kerb);
      m.position.set(x, 1.5, y);
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  /** The dusk sky: a dome painted in a shader, the sun low in the west, clouds lit from beneath. */
  private buildSky(): void {
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { sunDir: { value: DUSK.sunFrom.clone().setY(0.12).normalize() }, time: { value: 0 } },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4200, 32, 16), this.skyMat);
    this.sky.renderOrder = -1;
    this.root.add(this.sky);
  }

  /** The Association's seal shows the hunter's rank, and its name runs along the entablature. */
  private signs(made: THREE.Object3D, rank: string): void {
    const RANK_HUE: Record<string, string> = { E: "#7fc8ff", D: "#6ff0c0", C: "#d0a0ff", B: "#ffbe70", A: "#ff8098", S: "#fff0b0" };
    const letter = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#162238";
      ctx.beginPath();
      ctx.arc(128, 128, 118, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#d8b050";
      ctx.stroke();
      ctx.font = "bold 170px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = RANK_HUE[rank] ?? "#ffffff";
      ctx.shadowBlur = 24;
      ctx.fillStyle = RANK_HUE[rank] ?? "#ffffff";
      ctx.fillText(rank, 128, 138);
    });
    const plaque = canvasTexture(1024, 64, (ctx) => {
      ctx.fillStyle = "#3a3026";
      ctx.fillRect(0, 0, 1024, 64);
      ctx.font = "bold 40px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#e0c070";
      ctx.fillText("H U N T E R   A S S O C I A T I O N", 512, 35);
    });
    this.textures.push(letter, plaque);
    made.traverse((o) => {
      if (o.name.startsWith("sign")) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(2.1, 32), new THREE.MeshStandardMaterial({ map: letter, emissive: 0xffffff, emissiveMap: letter, emissiveIntensity: GLOW.sign, roughness: 0.5 }));
        m.rotation.x = 0;
        o.add(m);
      }
      if (o.name.startsWith("plaque")) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(30, 1.6), new THREE.MeshStandardMaterial({ map: plaque, roughness: 0.6, emissive: 0xffffff, emissiveMap: plaque, emissiveIntensity: GLOW.plaque }));
        m.position.z = 0.05;
        o.add(m);
      }
    });
  }

  /** One trophy per boss kind slain: the boss in bronze, small, on its pedestal. */
  private trophies(made: THREE.Object3D, w: World): void {
    const kinds = this.trophyKinds(w);
    const bronze = this.material("bronze", () => new THREE.MeshStandardMaterial({ color: 0xc09050, roughness: 0.35, metalness: 0.85, emissive: 0x3a2410, emissiveIntensity: 0.4 }));
    made.traverse((o) => {
      const m = /^trophy(\d)/.exec(o.name);
      if (!m) return;
      const kind = kinds[Number(m[1])];
      if (!kind) return;
      const rig = modelRig(kind, 12) ?? buildRig(kind, 12);
      rig.animate({ time: 0, moving: false, pose: "idle", swing: 0, flash: false, glow: 0, phase: 1 });
      rig.root.traverse((c) => {
        const mesh = c as THREE.Mesh;
        if (mesh.isMesh) {
          const old = mesh.material as THREE.Material | THREE.Material[];
          if (Array.isArray(old)) old.forEach((x) => !x.userData.shared && x.dispose());
          else if (!old.userData.shared) old.dispose();
          mesh.material = bronze;
          mesh.castShadow = true;
        }
      });
      // A statue about the hunter's height, facing the plaza.
      const at = o.getWorldPosition(new THREE.Vector3());
      rig.root.scale.setScalar(42 / Math.max(1, rig.height));
      rig.root.position.copy(at);
      rig.root.rotation.y = Math.PI * 0.75;
      this.root.add(rig.root);
    });
  }

  /** The lodge's racks hold the mythic weapons the hunter owns. */
  private racks(made: THREE.Object3D, w: World): void {
    const owned = this.mythics(w);
    made.traverse((o) => {
      const m = /^rack(\d)/.exec(o.name);
      if (!m) return;
      const it = owned[Number(m[1])];
      const type = it ? itemDef(it)?.weapon : undefined;
      if (!it || !type) return;
      const weapon = weaponModel(type, lookOf(it, 0.7));
      const holder = new THREE.Group();
      holder.add(weapon);
      // Weapons are built upright: it stands on its pommel, point up, its flat to the plaza.
      const box = new THREE.Box3().setFromObject(holder);
      weapon.position.y -= box.min.y;
      holder.position.copy(o.getWorldPosition(new THREE.Vector3()));
      holder.scale.setScalar(1.1);
      holder.traverse((c) => ((c as THREE.Mesh).isMesh ? ((c as THREE.Mesh).castShadow = true) : null));
      this.root.add(holder);
    });
  }

  /**
   * The gate portal: an upright stone ring on a dais from the file (or a
   * plain ring), and a swirl filling its opening, facing the plaza's south
   * where the hunter arrives. Dim while shut (it never is, but the rule is
   * kept for a portal that might be).
   */
  private portal(id: PortalId, x: number, y: number, r: number): void {
    const scale = r / 70;
    if (!this.piece("portal", x, y, 0, scale)) {
      // TorusGeometry lies in the xy plane: standing, facing +z, as the file's ring does.
      const ring = new THREE.Mesh(new THREE.TorusGeometry((PORTAL_OPEN.rz + 7) * scale, 7 * scale, 8, 40), this.material("standin_ring", () => new THREE.MeshStandardMaterial({ color: 0x8a8a90, roughness: 0.8 })));
      ring.scale.x = (PORTAL_OPEN.rx + 7) / (PORTAL_OPEN.rz + 7);
      ring.position.set(x, PORTAL_OPEN.y * scale, y);
      this.root.add(ring);
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, open: { value: 1 }, color: { value: new THREE.Color(0x5ee6ff) } },
      vertexShader: SWIRL_VERTEX,
      fragmentShader: SWIRL_FRAGMENT,
      transparent: true,
      depthWrite: false,
      // Seen from behind as well, for a hunter walking round it.
      side: THREE.DoubleSide,
    });
    // A circle stretched to the oval: the swirl works in the disc's own uv, so it stretches with it.
    const disc = new THREE.Mesh(new THREE.CircleGeometry(PORTAL_OPEN.rz * scale, 48), mat);
    disc.scale.x = PORTAL_OPEN.rx / PORTAL_OPEN.rz;
    disc.position.set(x, PORTAL_OPEN.y * scale, y);
    this.root.add(disc);
    this.portals.push({ id, mat });
    // Its light hangs in the opening, a little toward the plaza, so the square in front of it takes the blue.
    this.lamps.push({ x, y: PORTAL_OPEN.y * scale, z: y + 30 * scale, color: 0x5ec8ff, base: 7000 * scale, phase: x });
  }

  /** Little flags on a sagging string between two posts, high over the plaza. */
  private bunting(ax: number, ay: number, bx: number, by: number, seed: number): void {
    const n = Math.max(6, Math.round(Math.hypot(bx - ax, by - ay) / 28));
    // Faded cloth, close in tone, so the string reads as a soft line rather than confetti.
    const hues = [0x8a5a4a, 0xa89060, 0x5a6a80, 0x6a7a5a, 0xb0a490];
    const pos: number[] = [];
    const col: number[] = [];
    const c = new THREE.Color();
    const height = (k: number) => 106 - 26 * Math.sin(Math.PI * k);
    for (let i = 0; i < n; i++) {
      const k0 = (i + 0.15) / n;
      const k1 = (i + 0.85) / n;
      const x0 = ax + (bx - ax) * k0;
      const z0 = ay + (by - ay) * k0;
      const x1 = ax + (bx - ax) * k1;
      const z1 = ay + (by - ay) * k1;
      const km = (k0 + k1) / 2;
      pos.push(x0, height(k0), z0, x1, height(k1), z1, (x0 + x1) / 2, height(km) - 14, (z0 + z1) / 2);
      c.setHex(hues[(i + seed) % hues.length]);
      for (let v = 0; v < 3; v++) col.push(c.r, c.g, c.b);
    }
    // The string itself: thin quads along the sag.
    for (let i = 0; i < n * 2; i++) {
      const k0 = i / (n * 2);
      const k1 = (i + 1) / (n * 2);
      const p = (k: number) => [ax + (bx - ax) * k, height(k), ay + (by - ay) * k];
      const a = p(k0);
      const b = p(k1);
      pos.push(...a, ...b, b[0], b[1] - 1.2, b[2]);
      for (let v = 0; v < 3; v++) col.push(0.25, 0.2, 0.16);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mat = this.material("bunting", () => new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }));
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.userData.sway = true;
    this.root.add(m);
  }

  /**
   * Houses round the plaza, the city wall beyond them, towers at its corners
   * and far spires: drawn as instances, one draw per kind of piece.
   */
  private ring(): void {
    const rng = seeded(9001);
    const houses: THREE.Matrix4[][] = [[], [], [], []];
    const widths = [140, 120, 160, 110];
    const put = (list: THREE.Matrix4[], x: number, y: number, turn: number, s = 1) =>
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(S * s, S * s, S * s)));
    /** A row of houses from a to b along one side, their fronts toward the plaza. */
    const row = (fixed: number, a: number, b: number, side: "n" | "w" | "e" | "s", skip?: (at: number) => boolean) => {
      let at = a;
      while (at < b) {
        const v = Math.floor(rng() * 4);
        const wd = widths[v];
        const mid = at + wd / 2;
        if (!skip || !skip(mid)) {
          if (side === "n") put(houses[v], mid, fixed, 0);
          else if (side === "s") put(houses[v], mid, fixed, Math.PI);
          else if (side === "w") put(houses[v], fixed, mid, Math.PI / 2);
          else put(houses[v], fixed, mid, -Math.PI / 2);
        }
        at += wd + 6 + rng() * 20;
      }
    };
    // The first ring faces the plaza across the market lane and the side lanes.
    row(-220, -500, TOWN.w + 500, "n", (x) => x > 880 && x < 1520);
    row(-70, -380, TOWN.h + 360, "w");
    row(TOWN.w + 70, -380, TOWN.h + 360, "e");
    // A second ring behind, back to back with the first.
    row(-360, -700, TOWN.w + 700, "s");
    row(-500, -800, TOWN.w + 800, "n");
    row(-230, -500, TOWN.h + 500, "e");
    row(TOWN.w + 230, -500, TOWN.h + 500, "w");
    row(-380, -600, TOWN.h + 600, "w");
    row(TOWN.w + 380, -600, TOWN.h + 600, "e");
    row(TOWN.h + 260, -500, TOWN.w + 500, "n");
    houses.forEach((list, i) => this.instances(`house_${i}`, list));
    // The city wall: low along the near side so it never hides the plaza, full height far off.
    const walls: THREE.Matrix4[] = [];
    const towers: THREE.Matrix4[] = [];
    for (let x = -100; x < TOWN.w + 200; x += 200) walls.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, TOWN.h + 70), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI), new THREE.Vector3(S, S * 0.32, S)));
    for (let x = -800; x < TOWN.w + 900; x += 200) put(walls, x, -950, 0);
    for (let y = -850; y < TOWN.h + 600; y += 200) {
      put(walls, -900, y, Math.PI / 2);
      put(walls, TOWN.w + 900, y, -Math.PI / 2);
    }
    for (const [x, y] of [
      [-900, -950],
      [TOWN.w + 900, -950],
      [-900, 300],
      [TOWN.w + 900, 300],
      [-900, TOWN.h + 500],
      [TOWN.w + 900, TOWN.h + 500],
      [400, -950],
      [1200, -950],
      [2000, -950],
    ])
      put(towers, x, y, 0);
    for (const [x, y] of [
      [-120, TOWN.h + 80],
      [TOWN.w + 120, TOWN.h + 80],
    ])
      put(towers, x, y, 0, 0.6);
    this.instances("city_wall", walls);
    this.instances("wall_tower", towers);
    const spires: THREE.Matrix4[] = [];
    put(spires, 300, -1500, 0);
    put(spires, 2100, -1700, 0);
    put(spires, 3600, 400, 0);
    put(spires, -1300, 700, 0);
    this.instances("spire", spires);
    // Smoke from about one chimney in two: a lived-in town at supper time.
    houses.forEach((list, i) => {
      const src = citySource(`house_${i}`);
      let mark: THREE.Object3D | undefined;
      src?.traverse((o) => {
        if (!mark && o.name.startsWith("smoke")) mark = o;
      });
      if (!mark) return;
      const local = mark.getWorldPosition(new THREE.Vector3());
      list.forEach((m, j) => {
        if (j % 2 === 0 && this.smokeAt.length < MAX_SMOKE / PUFFS) this.smokeAt.push(local.clone().applyMatrix4(m));
      });
    });
  }

  /** One instanced draw per mesh of a piece, at every given placement. Before the file arrives, plain blocks. */
  private instances(name: string, list: THREE.Matrix4[]): void {
    if (!list.length) return;
    const src = citySource(name);
    if (!src) {
      const geo = new THREE.BoxGeometry(120, 110, 100);
      geo.translate(0, 55, 0);
      const im = new THREE.InstancedMesh(geo, this.material("standin_house", () => new THREE.MeshStandardMaterial({ color: 0x9a8268, roughness: 0.9 })), list.length);
      list.forEach((m, i) => im.setMatrixAt(i, new THREE.Matrix4().copy(m).scale(new THREE.Vector3(1 / S, 1 / S, 1 / S))));
      im.castShadow = im.receiveShadow = true;
      this.root.add(im);
      this.instanced.push(im);
      return;
    }
    const mats = this.cityMats();
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const own = mesh.material as THREE.Material;
      const mat = Object.prototype.hasOwnProperty.call(mats, own.name) ? mats[own.name] : mats.paint;
      const im = new THREE.InstancedMesh(mesh.geometry, mat, list.length);
      // The geometry belongs to the loaded file.
      im.userData.shared = true;
      const inner = mesh.matrixWorld;
      list.forEach((m, i) => im.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(m, inner)));
      im.castShadow = true;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.root.add(im);
      this.instanced.push(im);
    });
  }

  private makeSmoke(): void {
    const n = Math.min(MAX_SMOKE, this.smokeAt.length * PUFFS);
    if (!n) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("alpha", new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array(n), 1));
    const mat = new THREE.ShaderMaterial({ uniforms: { color: { value: new THREE.Color(0x6a5a60) } }, vertexShader: SMOKE_VERTEX, fragmentShader: SMOKE_FRAGMENT, transparent: true, depthWrite: false });
    this.smoke = new THREE.Points(geo, mat);
    this.smoke.frustumCulled = false;
    this.root.add(this.smoke);
    this.puffs = Array.from({ length: n }, (_, i) => ({ x: 0, y: 0, z: 0, age: (i % PUFFS) / PUFFS, life: 1, vx: 0, vz: 0, size: 0 }));
  }

  /** Each fountain's spray: pale droplets that rise a little and fall back into the bowl. */
  private makeSpray(): void {
    if (!this.spoutAt.length) return;
    const n = SPRAY * this.spoutAt.length;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.spray = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3, color: 0xd8ecf6, transparent: true, opacity: 0.75, depthWrite: false }));
    this.spray.frustumCulled = false;
    this.root.add(this.spray);
    // Spread over their flight from the start, so the water is running on arrival.
    this.drops = Array.from({ length: n }, (_, i) => ({ x: 0, y: -1, z: 0, vx: 0, vy: 0, vz: 0, from: i % this.spoutAt.length }));
  }

  private stepSpray(dt: number): void {
    if (!this.spray) return;
    const pos = this.spray.geometry.attributes.position as THREE.BufferAttribute;
    this.drops.forEach((d, i) => {
      const at = this.spoutAt[d.from];
      // A droplet back down at the upper bowl's rim starts again at the spout.
      if (d.y < at.y - 11) {
        const a = Math.random() * Math.PI * 2;
        const out = 9 + Math.random() * 5;
        d.x = at.x;
        d.y = at.y + Math.random() * 6;
        d.z = at.z;
        d.vx = Math.cos(a) * out;
        d.vz = Math.sin(a) * out;
        d.vy = 16 + Math.random() * 8;
      }
      d.vy -= 60 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      pos.setXYZ(i, d.x, d.y, d.z);
    });
    pos.needsUpdate = true;
  }

  private makeMotes(): void {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({ size: 5, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.motes.frustumCulled = false;
    this.root.add(this.motes);
    this.mote = [];
  }

  // ------------------------------------------------------------ every frame

  private animate(w: World, dt: number, clock: number, target: THREE.Vector3): void {
    const pr = w.profile;
    const rank = RANK_IDS.indexOf(pr.hunterRank);
    for (const r of this.rankers) r.o.visible = rank >= r.rank;
    const caller = isCaller(pr);
    for (const l of this.locks) l.visible = !caller;
    const m = this.mats;
    // Steady glows with at most a slow breath: nothing in the plaza flickers or flashes.
    if (m.forge) m.forge.emissiveIntensity = GLOW.forge * (0.9 + 0.1 * Math.sin(clock * 0.9));
    // The echo yard wakes for a Caller; to anyone else it barely glows.
    if (m.violet) m.violet.emissiveIntensity = caller ? GLOW.violetCaller * (0.9 + 0.1 * Math.sin(clock * 0.7)) : GLOW.violetOther;
    for (const s of this.swayers) {
      s.o.rotation.x = s.x + 0.06 * Math.sin(clock * 1.7 + s.phase) + 0.03 * Math.sin(clock * 4.1 + s.phase * 2);
      s.o.rotation.z = s.z + 0.03 * Math.sin(clock * 1.3 + s.phase);
    }
    for (const p of this.portals) {
      const open = PORTAL_RULES[p.id].open(w);
      p.mat.uniforms.time.value = clock;
      // A shut portal slows and greys; an open one runs bright, and brighter still with the hunter in it.
      const want = open ? (w.town?.near === p.id ? 1.25 : 1) : 0.15;
      p.mat.uniforms.open.value += (want - p.mat.uniforms.open.value) * Math.min(1, dt * 4);
      p.mat.uniforms.color.value.setHex(open ? 0x5ee6ff : 0x5a6a88);
    }
    if (this.sky && this.skyMat) {
      this.sky.position.set(target.x, 0, target.z);
      this.skyMat.uniforms.time.value = clock;
    }
    this.stepSmoke(dt);
    this.stepMotes(dt, clock, target);
    this.stepSpray(dt);
  }

  private stepSmoke(dt: number): void {
    if (!this.smoke) return;
    const pos = this.smoke.geometry.attributes.position as THREE.BufferAttribute;
    const alpha = this.smoke.geometry.attributes.alpha as THREE.BufferAttribute;
    const size = this.smoke.geometry.attributes.size as THREE.BufferAttribute;
    this.puffs.forEach((p, i) => {
      const from = this.smokeAt[Math.floor(i / PUFFS)];
      p.age += dt / 5;
      if (p.age >= 1 || p.life === 1) {
        // Drawing-only randomness: the smoke never touches the game's dice.
        p.age = p.life === 1 ? p.age % 1 : 0;
        p.life = 0;
        p.x = from.x + (Math.random() - 0.5) * 6;
        p.y = from.y;
        p.z = from.z + (Math.random() - 0.5) * 6;
        // The evening breeze carries smoke east, away from the sun.
        p.vx = 10 + Math.random() * 8;
        p.vz = (Math.random() - 0.5) * 6;
        p.size = 10 + Math.random() * 8;
      }
      const k = p.age;
      pos.setXYZ(i, p.x + p.vx * k * 5, p.y + 70 * k, p.z + p.vz * k * 5);
      alpha.setX(i, 0.45 * Math.sin(Math.PI * Math.min(1, k * 1.2)) * (1 - k));
      size.setX(i, p.size * (1 + 2.5 * k));
    });
    pos.needsUpdate = alpha.needsUpdate = size.needsUpdate = true;
  }

  /** Embers and early fireflies drifting through the dusk round the hunter. */
  private stepMotes(dt: number, clock: number, target: THREE.Vector3): void {
    if (!this.motes) return;
    const pos = this.motes.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.motes.geometry.attributes.color as THREE.BufferAttribute;
    while (this.mote.length < MOTES) this.mote.push({ x: 0, y: -1000, z: 0, vx: 0, vy: 0, vz: 0, phase: Math.random() * 10 });
    this.mote.forEach((m, i) => {
      if (m.y < 0 || m.y > 220 || Math.abs(m.x - target.x) > 1000 || Math.abs(m.z - target.z) > 800) {
        m.x = target.x + (Math.random() - 0.5) * 1900;
        m.z = target.z - 200 + (Math.random() - 0.5) * 1300;
        m.y = 10 + Math.random() * 120;
        m.vx = (Math.random() - 0.3) * 10;
        m.vy = 2 + Math.random() * 6;
        m.vz = (Math.random() - 0.5) * 10;
      }
      m.x += (m.vx + 6 * Math.sin(clock * 0.7 + m.phase)) * dt;
      m.y += m.vy * dt;
      m.z += (m.vz + 6 * Math.cos(clock * 0.9 + m.phase)) * dt;
      pos.setXYZ(i, m.x, m.y, m.z);
      // A slow fade in and out, never a blink.
      const k = 0.55 * Math.max(0, 0.45 + 0.55 * Math.sin(clock * 0.6 + m.phase * 5)) * Math.min(1, (220 - m.y) / 60);
      // Most are warm embers; one in four is a pale green firefly.
      if (i % 4 === 0) col.setXYZ(i, 0.6 * k, 0.9 * k, 0.4 * k);
      else col.setXYZ(i, 1.0 * k, 0.6 * k, 0.25 * k);
    });
    pos.needsUpdate = col.needsUpdate = true;
  }

  /** The townsfolk, Mara and Dov, drawn with the hunters' own figures. */
  private syncPeople(w: World, alpha: number, clock: number): void {
    const people = w.town?.people ?? [];
    for (const [i, p] of this.people) {
      if (i >= people.length) {
        this.root.remove(p.rig.root);
        this.free(p.rig.root);
        this.people.delete(i);
      }
    }
    people.forEach((f, i) => {
      const key = `${f.who}:${f.look}:${modelsReady()}`;
      let p = this.people.get(i);
      if (p && p.key !== key) {
        this.root.remove(p.rig.root);
        this.free(p.rig.root);
        p = undefined;
      }
      if (!p) {
        const rig = f.who === "mara" || f.who === "dov" ? (modelRig(f.who) ?? buildRig(STAND_IN[f.who])) : (townRig(f.look) ?? buildRig("knight"));
        p = { key, rig };
        this.people.set(i, p);
        this.root.add(rig.root);
      }
      const jump = Math.hypot(f.x - f.px, f.y - f.py) > 120;
      const x = jump ? f.x : f.px + (f.x - f.px) * alpha;
      const y = jump ? f.y : f.py + (f.y - f.py) * alpha;
      p.rig.root.position.set(x, 0, y);
      p.rig.root.rotation.y = -f.facing;
      // Mara and Dov play their own parts in a scene; while one runs, their standing figures step aside,
      // and passers-by keep out of the cast's way rather than walking through them.
      const cast = w.cutscene?.actors ?? [];
      const inTheWay = cast.some((c) => Math.hypot(c.x - x, c.y - y) < CAST_CLEARANCE);
      p.rig.root.visible = !(w.cutscene && (f.path < 0 || inTheWay));
      p.rig.animate({ time: clock + i * 0.37, moving: f.moving, speed: groundSpeed(f), pose: "idle", swing: 0, flash: false, glow: 0.3, phase: 1 });
    });
  }

  // ------------------------------------------------------------ letting go

  /** Free everything the town built, keeping the root for next time. */
  private teardown(): void {
    for (const im of this.instanced) im.dispose();
    this.instanced = [];
    for (const child of [...this.root.children]) {
      this.root.remove(child);
      this.free(child);
    }
    for (const m of Object.values(this.mats)) m.dispose();
    this.mats = {};
    for (const t of this.textures) t.dispose();
    this.textures = [];
    this.people.clear();
    this.lamps = [];
    this.swayers = [];
    this.rankers = [];
    this.locks = [];
    this.portals = [];
    this.smokeAt = [];
    this.smoke = null;
    this.spoutAt = [];
    this.spray = null;
    this.drops = [];
    this.puffs = [];
    this.motes = null;
    this.mote = [];
    this.sky = null;
    this.skyMat = null;
  }

  /** Let go of everything, before the view itself goes. */
  dispose(): void {
    this.teardown();
    this.root.removeFromParent();
  }

  /** For checks by hand: how much of the town is built. */
  get stats(): { objects: number; lamps: number; people: number } {
    let objects = 0;
    this.root.traverse(() => objects++);
    return { objects, lamps: this.lamps.length, people: this.people.size };
  }
}
