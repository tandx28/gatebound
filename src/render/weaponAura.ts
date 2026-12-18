import * as THREE from "three";

/**
 * The aura that clings to a weapon: what it is made of (its element, or the
 * weapon's own nature) sets its kind, its rarity how strongly it shows.
 * Embers and small flames for fire, a cold mist for frost, venom dripping,
 * arcs crackling along the steel, dark flame licking up it, motes of light,
 * a wind wound round it, ink.
 *
 * Drawn on the weapon only, between its hilt and its tip, never on the body.
 * Everything is made once and reused; nothing here is a light. Visual only,
 * so it uses Math.random, never the game's dice.
 */

export type AuraStyle = "embers" | "frost" | "venom" | "arcs" | "blood" | "shadow" | "radiant" | "wind" | "ink";

export interface AuraLook {
  style: AuraStyle;
  /** The aura's main colour. */
  color: number;
  /** 0 to 1: how much of it shows (rarity, or an element on a plainer weapon). */
  strength: number;
}

interface Style {
  /** Flame tongues along the weapon, rising whichever way it is held. */
  tongues: number;
  /** Dark tongues under the lit ones (a flame of shadow or ink); their colour. */
  dark: number | null;
  /** Small bright motes per second at full strength, how they move, and their own colour (null: the aura's). */
  sparks: number;
  motion: "rise" | "fall" | "swirl" | "jitter" | "drift";
  sparkColor: number | null;
  /** Large soft motes per second (mist, haze). */
  mist: number;
  /** Arcs of light jumping along the steel. */
  arcs: boolean;
}

const STYLES: Record<AuraStyle, Style> = {
  embers: { tongues: 4, dark: null, sparks: 34, motion: "rise", sparkColor: 0xffd08a, mist: 0, arcs: false },
  frost: { tongues: 0, dark: null, sparks: 10, motion: "drift", sparkColor: 0xf0fbff, mist: 16, arcs: false },
  venom: { tongues: 0, dark: null, sparks: 18, motion: "fall", sparkColor: null, mist: 8, arcs: false },
  arcs: { tongues: 0, dark: null, sparks: 16, motion: "jitter", sparkColor: 0xffffff, mist: 4, arcs: true },
  blood: { tongues: 0, dark: 0x2a0408, sparks: 16, motion: "fall", sparkColor: null, mist: 5, arcs: false },
  shadow: { tongues: 5, dark: 0x12041e, sparks: 16, motion: "rise", sparkColor: null, mist: 6, arcs: false },
  radiant: { tongues: 0, dark: null, sparks: 24, motion: "rise", sparkColor: 0xfff4d0, mist: 3, arcs: false },
  wind: { tongues: 0, dark: null, sparks: 30, motion: "swirl", sparkColor: null, mist: 0, arcs: false },
  ink: { tongues: 3, dark: 0x050508, sparks: 12, motion: "drift", sparkColor: 0xe8e8ff, mist: 0, arcs: false },
};

/** How bright the aura is at full strength: vivid but held back, so a fight stays readable. */
const AURA_LIGHT = { tongue: 0.7, dark: 0.55, spark: 1, mist: 0.2, arc: 1 };
/** A weapon's working length the sizes below are given for; longer ones scale up. */
const SPAN = 20;
/** At most this many tongues and arcs are drawn. */
const MAX_TONGUES = 6;
const MAX_ARC_BITS = 14;

const TONGUE_VERTEX = /* glsl */ `
  uniform float time;
  uniform float seed;
  varying float vUp;
  varying float vFace;
  void main() {
    vUp = uv.y;
    vec3 p = position;
    // A flame's tip wanders and curls; its root holds still on the steel.
    float sway = sin(time * 6.0 + seed * 3.1 + p.y * 3.0) * 0.55 + sin(time * 10.0 + seed) * 0.25;
    p.x += sway * vUp * vUp;
    p.z += cos(time * 7.0 + seed * 1.7 + p.y * 2.0) * 0.35 * vUp * vUp;
    // Swelling above the root before it narrows, so it reads as a tongue rather than a spike.
    p.xz *= 1.0 + 0.9 * vUp;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFace = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;

const TONGUE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float alpha;
  uniform float lit;
  varying float vUp;
  varying float vFace;
  void main() {
    // smoothstep only ever with its edges in order: reversed edges are undefined, and some GPUs return NaN.
    float a = clamp((1.0 - smoothstep(0.05, 1.0, vUp)) * smoothstep(0.0, 0.22, vUp) * pow(clamp(vFace, 0.0, 1.0), 1.6) * alpha, 0.0, 1.0);
    if (lit > 0.5) {
      // Brighter at the root, into the colour toward the tip.
      vec3 c = mix(color, vec3(1.0), (1.0 - smoothstep(0.0, 0.5, vUp)) * 0.35);
      // Additive blending multiplies by alpha itself: the colour goes in unscaled.
      gl_FragColor = vec4(c, a);
    } else {
      gl_FragColor = vec4(color, a);
    }
  }
`;

function tongueMaterial(lit: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, seed: { value: Math.random() * 10 }, color: { value: new THREE.Color() }, alpha: { value: 0 }, lit: { value: lit ? 1 : 0 } },
    vertexShader: TONGUE_VERTEX,
    fragmentShader: TONGUE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: lit ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: THREE.DoubleSide,
  });
}

/** A soft round dot, for motes that should read as light rather than squares. */
function dot(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.6)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

interface Mote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  color: THREE.Color;
}

/** A cloud of soft motes of one size: they drift and fade on their own. */
class Cloud {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private items: Mote[] = [];

  constructor(
    private max: number,
    size: number,
    map: THREE.Texture,
  ) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({ size, map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
  }

  set size(s: number) {
    (this.points.material as THREE.PointsMaterial).size = s;
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, color: number, light: number): void {
    if (this.items.length >= this.max) return;
    this.items.push({ x, y, z, vx, vy, vz, life, max: life, color: new THREE.Color(color).multiplyScalar(light) });
  }

  clear(): void {
    this.items.length = 0;
  }

  step(dt: number): void {
    let kept = 0;
    for (const m of this.items) {
      m.life -= dt;
      if (m.life <= 0) continue;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;
      this.items[kept++] = m;
    }
    this.items.length = kept;
    this.items.forEach((m, i) => {
      // In quickly, out slowly.
      const a = Math.min(1, m.life / m.max) * Math.min(1, (m.max - m.life) * 10);
      this.pos[i * 3] = m.x;
      this.pos[i * 3 + 1] = m.y;
      this.pos[i * 3 + 2] = m.z;
      this.col[i * 3] = m.color.r * a;
      this.col[i * 3 + 1] = m.color.g * a;
      this.col[i * 3 + 2] = m.color.b * a;
    });
    const geo = this.points.geometry;
    geo.setDrawRange(0, this.items.length);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

/** A whole number of spawns for a fractional rate this frame: the remainder by chance. */
const spawns = (rate: number): number => Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);

const A = new THREE.Vector3();
const P = new THREE.Vector3();
const Q = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const TURN = new THREE.Quaternion();
const LEAN = new THREE.Vector3(0, 1, -0.9).normalize();

export class WeaponAura {
  readonly group = new THREE.Group();
  private map = dot();
  private sparks = new Cloud(220, 3, this.map);
  private mist = new Cloud(70, 9, this.map);
  private tongueGeo: THREE.ConeGeometry;
  private tongues: THREE.Mesh[] = [];
  private darks: THREE.Mesh[] = [];
  private arcGeo = new THREE.BoxGeometry(1, 1, 1);
  private arcMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  private arcBits: THREE.Mesh[] = [];
  private arcClock = 0;
  private clock = 0;

  /** `boost` scales the aura's light (the board's preview shows it a little stronger). */
  /**
   * Motes are sized against the whole canvas's height; drawn into a smaller
   * viewport (the preview), they must shrink by the same ratio or they swell.
   */
  pointScale = 1;

  constructor(private boost = 1) {
    this.tongueGeo = new THREE.ConeGeometry(1, 1, 10, 4, true);
    this.tongueGeo.translate(0, 0.5, 0);
    for (let i = 0; i < MAX_TONGUES; i++) {
      const lit = new THREE.Mesh(this.tongueGeo, tongueMaterial(true));
      const dark = new THREE.Mesh(this.tongueGeo, tongueMaterial(false));
      // The dark flame is drawn first, the lit one over it.
      dark.renderOrder = 1;
      lit.renderOrder = 2;
      for (const m of [lit, dark]) {
        m.frustumCulled = false;
        m.visible = false;
        this.group.add(m);
      }
      this.tongues.push(lit);
      this.darks.push(dark);
    }
    for (let i = 0; i < MAX_ARC_BITS; i++) {
      const bit = new THREE.Mesh(this.arcGeo, this.arcMat);
      bit.frustumCulled = false;
      bit.visible = false;
      bit.renderOrder = 2;
      this.arcBits.push(bit);
      this.group.add(bit);
    }
    this.group.add(this.mist.points, this.sparks.points);
  }

  /** Drop every mote at once (a different weapon is shown). */
  reset(): void {
    this.sparks.clear();
    this.mist.clear();
  }

  /**
   * One frame: the weapon runs from `a` (hilt) to `b` (tip) in the world, or
   * is not shown (`a` null). `calm` is the reduce-flashing setting: nothing
   * flickers or jumps, the arcs hold still longer and the flames sway slowly.
   */
  update(a: THREE.Vector3 | null, b: THREE.Vector3, look: AuraLook | null, dt: number, calm: boolean): void {
    this.clock += dt;
    const style = look && a ? STYLES[look.style] : null;
    const k = look ? Math.max(0, Math.min(1, look.strength)) * this.boost : 0;
    const len = a ? A.copy(b).sub(a).length() : 0;
    // Never smaller than a sword's: a short head or blade still carries an aura that reads at the game's distance.
    const scale = Math.max(1, len / SPAN);
    for (let i = 0; i < MAX_TONGUES; i++) {
      this.tongues[i].visible = false;
      this.darks[i].visible = false;
    }
    for (const bit of this.arcBits) bit.visible = false;
    // Not shown (a cutscene, no weapon): no motes linger in the air either.
    if (!a) this.reset();
    if (style && a && look && k > 0 && len > 1) {
      const along = (t: number, out: THREE.Vector3) => out.copy(a).lerp(b, t);
      this.tongueFrame(style, look, k, scale, along, calm);
      if (style.arcs) this.arcFrame(look, k, scale, along, dt, calm);
      this.moteFrame(style, look, k, scale, along, a, b, dt);
    }
    this.sparks.size = 3.6 * scale * this.pointScale;
    this.mist.size = 11 * scale * this.pointScale;
    this.sparks.step(dt);
    this.mist.step(dt);
  }

  private tongueFrame(style: Style, look: AuraLook, k: number, scale: number, along: (t: number, out: THREE.Vector3) => THREE.Vector3, calm: boolean): void {
    const n = Math.min(MAX_TONGUES, style.tongues);
    const speed = calm ? 0.35 : 1;
    // Each tongue rises and leans away from the viewer (-z), so it climbs up the screen: the
    // game's camera looks down from high in the south, and a flame standing straight up would be
    // seen end-on.
    const lean = TURN.setFromUnitVectors(UP, LEAN);
    for (let i = 0; i < n; i++) {
      // Spread from just above the hilt to near the tip, more toward the tip.
      const t = 0.18 + 0.78 * ((i + 0.5) / n);
      along(t, P);
      // Not in a row: each a little off the line, by its own fixed amount.
      P.x += ((i * 37) % 5 - 2) * 0.35 * scale;
      const breathe = calm ? 1 : 0.8 + 0.25 * Math.sin(this.clock * 9 + i * 2.3) * Math.sin(this.clock * 5.3 + i);
      const h = (6 + 5 * k) * scale * breathe * (0.7 + 0.25 * ((i * 7) % 4));
      const r = (1.3 + 0.7 * k) * scale;
      const lit = this.tongues[i];
      lit.visible = true;
      // Rooted just above the steel, so the blade does not hide its own fire.
      P.y += 1.2 * scale;
      lit.position.copy(P);
      lit.scale.set(r, h, r);
      lit.quaternion.copy(lean);
      const um = (lit.material as THREE.ShaderMaterial).uniforms;
      um.time.value = this.clock * speed;
      um.color.value.setHex(look.color);
      um.alpha.value = AURA_LIGHT.tongue * k;
      if (style.dark !== null) {
        const dark = this.darks[i];
        dark.visible = true;
        dark.position.copy(P);
        // The dark flame stands a little wider and taller than the lit one, so its rim shows the colour.
        dark.scale.set(r * 1.25, h * 1.15, r * 1.25);
        dark.quaternion.copy(lean);
        const ud = (dark.material as THREE.ShaderMaterial).uniforms;
        ud.time.value = this.clock * speed + 0.4;
        ud.color.value.setHex(style.dark);
        ud.alpha.value = AURA_LIGHT.dark * k;
      }
    }
  }

  /** Arcs: a crooked line of short bars between two points on the steel, redrawn every few hundredths of a second. */
  private arcFrame(look: AuraLook, k: number, scale: number, along: (t: number, out: THREE.Vector3) => THREE.Vector3, dt: number, calm: boolean): void {
    this.arcClock -= dt;
    const hold = calm ? 0.35 : 0.07;
    if (this.arcClock <= 0) {
      this.arcClock = hold;
      let used = 0;
      const arcs = k > 0.5 ? 2 : 1;
      for (let j = 0; j < arcs; j++) {
        // From the steel out past its tip now and then, as a spark leaps.
        const t0 = Math.random() * 0.5;
        const t1 = t0 + 0.4 + Math.random() * 0.45;
        const steps = Math.min(MAX_ARC_BITS - used, 6);
        along(t0, Q);
        const jit = 4.5 * scale;
        for (let s = 1; s <= steps; s++) {
          along(t0 + ((t1 - t0) * s) / steps, P);
          if (s < steps) P.set(P.x + (Math.random() - 0.5) * jit, P.y + (Math.random() - 0.5) * jit, P.z + (Math.random() - 0.5) * jit);
          const bit = this.arcBits[used++];
          const d = A.copy(P).sub(Q);
          const l = d.length();
          bit.position.copy(Q).addScaledVector(d, 0.5);
          bit.quaternion.setFromUnitVectors(UP, d.normalize());
          bit.scale.set(0.6 * scale, l, 0.6 * scale);
          bit.userData.on = true;
          Q.copy(P);
        }
      }
      for (let i = used; i < MAX_ARC_BITS; i++) this.arcBits[i].userData.on = false;
    }
    // A flicker of the whole arc while it holds, steady when calm.
    const flick = calm ? 1 : 0.6 + 0.4 * Math.random();
    this.arcMat.color.setHex(look.color).multiplyScalar(AURA_LIGHT.arc * k * flick);
    this.arcMat.opacity = 1;
    for (const bit of this.arcBits) bit.visible = !!bit.userData.on;
  }

  private moteFrame(style: Style, look: AuraLook, k: number, scale: number, along: (t: number, out: THREE.Vector3) => THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, dt: number): void {
    const axis = A.copy(b).sub(a).normalize();
    const s = 16 * scale;
    for (let i = 0; i < spawns(style.sparks * k * dt); i++) {
      along(0.1 + 0.9 * Math.sqrt(Math.random()), P);
      const j = 2.4 * scale;
      const x = P.x + (Math.random() - 0.5) * j;
      const y = P.y + (Math.random() - 0.5) * j;
      const z = P.z + (Math.random() - 0.5) * j;
      const color = style.sparkColor !== null && Math.random() < 0.45 ? style.sparkColor : look.color;
      const light = AURA_LIGHT.spark * Math.min(1, 0.35 + k);
      if (style.motion === "rise") this.sparks.add(x, y, z, (Math.random() - 0.5) * s * 0.4, s * (0.8 + Math.random()), (Math.random() - 0.5) * s * 0.4, 0.5 + Math.random() * 0.4, color, light);
      else if (style.motion === "fall") this.sparks.add(x, y, z, 0, -s * (0.6 + Math.random() * 0.6), 0, 0.55 + Math.random() * 0.3, color, light);
      else if (style.motion === "drift") this.sparks.add(x, y, z, (Math.random() - 0.5) * s * 0.5, s * 0.15, (Math.random() - 0.5) * s * 0.5, 0.7 + Math.random() * 0.5, color, light);
      else if (style.motion === "jitter") this.sparks.add(x, y, z, (Math.random() - 0.5) * s * 3, (Math.random() - 0.5) * s * 3, (Math.random() - 0.5) * s * 3, 0.12 + Math.random() * 0.1, color, light);
      else {
        // Wound round the weapon: moving across its length, round its axis.
        Q.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).cross(axis).normalize();
        this.sparks.add(x - Q.x * 2 * scale, y - Q.y * 2 * scale, z - Q.z * 2 * scale, Q.x * s * 2.2 + axis.x * s * 0.6, Q.y * s * 2.2 + axis.y * s * 0.6, Q.z * s * 2.2 + axis.z * s * 0.6, 0.28 + Math.random() * 0.15, color, light);
      }
    }
    for (let i = 0; i < spawns(style.mist * k * dt); i++) {
      along(0.15 + 0.85 * Math.random(), P);
      const j = 2.4 * scale;
      const fall = style.motion === "fall" || look.style === "frost" ? -0.25 : 0.25;
      this.mist.add(P.x + (Math.random() - 0.5) * j, P.y + (Math.random() - 0.5) * j, P.z + (Math.random() - 0.5) * j, (Math.random() - 0.5) * s * 0.3, s * fall, (Math.random() - 0.5) * s * 0.3, 0.9 + Math.random() * 0.6, look.color, AURA_LIGHT.mist * k);
    }
  }

  dispose(): void {
    this.tongueGeo.dispose();
    for (const m of [...this.tongues, ...this.darks]) (m.material as THREE.Material).dispose();
    this.arcGeo.dispose();
    this.arcMat.dispose();
    this.sparks.dispose();
    this.mist.dispose();
    this.map.dispose();
    this.group.parent?.remove(this.group);
  }
}
