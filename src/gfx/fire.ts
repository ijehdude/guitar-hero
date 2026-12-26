/** What happens when you hit it: flames from the button, sparks that fall, a ring across the board. */
import * as THREE from "three";
import { FRETS, ICE, LANES, color, laneX, type Frame } from "./look.ts";

const FLAME_VERT = /* glsl */ `
attribute vec4 spec; attribute vec3 tint; // birth, strength, seed, hold
varying vec2 p; varying float age, power, seed, keep; varying vec3 c; uniform float time;
void main() {
  age = time - spec.x; power = spec.y; seed = spec.z; keep = spec.w; c = tint; p = uv;
  vec3 at = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 side = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  float grow = keep > 0.5 ? 0.72 : 1.0 + age * 1.4;
  vec3 w = at + side * position.x * 1.5 * (0.7 + 0.4 * power) + vec3(0.0, 1.0, 0.0) * (position.y + 0.42) * 1.75 * power * grow;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FLAME_FRAG = /* glsl */ `
varying vec2 p; varying float age, power, seed, keep; varying vec3 c; uniform float time, heat;
float h(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 q) { vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float life = keep > 0.5 ? 0.7 : 1.0 - smoothstep(0.04, 0.26, age);
  if (life <= 0.001) discard;
  float t = time * 3.4 + seed * 17.0, x = (p.x - 0.5) * 2.0, y = p.y;
  float f = n(vec2(x * 2.6 + seed * 9.0, y * 2.4 - t)) * 0.6 + n(vec2(x * 5.6, y * 5.0 - t * 1.9)) * 0.4;
  x += (f - 0.5) * 0.75 * y;
  float wide = mix(0.52, 0.06, pow(y, 0.75)) * (0.75 + 0.5 * f);
  float body = smoothstep(wide, wide * 0.35, abs(x)) * smoothstep(0.0, 0.08, y) * (1.0 - smoothstep(0.35 + 0.55 * f, 0.95, y));
  float core = smoothstep(wide * 0.55, 0.0, abs(x)) * (1.0 - smoothstep(0.1, 0.55, y));
  vec3 o = c * body * 1.5 + mix(c, vec3(1.0, 0.94, 0.82), 0.75) * core * 1.7;
  gl_FragColor = vec4(o * life * heat, 1.0);
}`;

const SPARK_VERT = /* glsl */ `
attribute vec4 from; attribute vec4 vel; attribute vec3 tint; varying vec3 c; varying float k; varying vec2 q; uniform float time;
vec3 at(float a) { return from.xyz + vel.xyz * a * (1.0 - 0.35 * a) + vec3(0.0, -7.5, 0.0) * a * a * 0.5; }
void main() {
  float age = time - from.w; k = 1.0 - age / vel.w;
  if (age < 0.0 || k <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec4 a = viewMatrix * vec4(at(age), 1.0), b = viewMatrix * vec4(at(max(0.0, age - 0.05)), 1.0);
  vec2 d = a.xy - b.xy; float l = max(length(d), 0.0001); d /= l;
  vec2 s = vec2(-d.y, d.x);
  q = position.xy * 2.0;
  vec4 p = mix(b, a, position.y + 0.5);
  p.xy += s * position.x * 0.034 * (0.35 + k);
  c = tint; gl_Position = projectionMatrix * p;
}`;
const SPARK_FRAG = /* glsl */ `varying vec3 c; varying float k; varying vec2 q; void main() { float a = (1.0 - q.x * q.x) * (1.0 - q.y * q.y * 0.6); gl_FragColor = vec4(mix(c, vec3(1.0, 0.9, 0.7), k * 0.7) * a * k * 4.0, 1.0); }`;

const RING_VERT = /* glsl */ `attribute vec4 spec; attribute vec3 tint; varying vec2 p; varying float age, s; varying vec3 c; uniform float time; void main() { age = time - spec.x; s = spec.y; c = tint; p = uv * 2.0 - 1.0; float g = 0.7 + age * 6.5 * s; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * g, 1.0); }`;
const RING_FRAG = /* glsl */ `varying vec2 p; varying float age, s; varying vec3 c; void main() { float r = length(p), life = 1.0 - age / 0.32; if (life <= 0.0) discard; float w = 0.06 + 0.12 * life; float a = smoothstep(w, 0.0, abs(r - 0.86)); gl_FragColor = vec4((c * 1.5 + 0.5) * a * life * life * s, 1.0); }`;

const FLAMES = 15, SPARKS = 520, RINGS = 10;

export class Fire {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };
  private readonly flame: THREE.InstancedMesh;
  private readonly spark: THREE.InstancedMesh;
  private readonly ring: THREE.InstancedMesh;
  private readonly lefty: boolean;
  private readonly calm: boolean;
  private readonly colors = FRETS.map(color);
  private readonly ice = color(ICE);
  private nextFlame = LANES;
  private nextSpark = 0;
  private nextRing = 0;
  private sparkFrom = SPARKS;
  private sparkTo = 0;

  constructor(lefty: boolean, calm: boolean) {
    this.lefty = lefty;
    this.calm = calm;
    const make = (g: THREE.BufferGeometry, n: number, attrs: Record<string, number>, vertexShader: string, fragmentShader: string) => {
      for (const [k, size] of Object.entries(attrs)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * size).fill(-99), size).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { time: this.time, heat: { value: calm ? 0.1 : 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), n);
      m.frustumCulled = false;
      const id = new THREE.Matrix4();
      for (let i = 0; i < n; i++) m.setMatrixAt(i, id);
      this.group.add(m);
      return m;
    };
    this.ring = make(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), RINGS, { spec: 4, tint: 3 }, RING_VERT, RING_FRAG);
    this.flame = make(new THREE.PlaneGeometry(1, 1), FLAMES, { spec: 4, tint: 3 }, FLAME_VERT, FLAME_FRAG);
    this.spark = make(new THREE.PlaneGeometry(1, 1), SPARKS, { from: 4, vel: 4, tint: 3 }, SPARK_VERT, SPARK_FRAG);
    this.ring.renderOrder = 6; this.flame.renderOrder = 8; this.spark.renderOrder = 9;
  }

  /** `power` around 1 for an ordinary hit, more for perfect timing and star power. */
  burst(lane: number, power: number, star: boolean): void {
    const t = this.time.value, x = laneX(lane, this.lefty), c = star ? this.ice : this.colors[lane];
    if (!this.calm) {
      const i = this.nextFlame;
      this.nextFlame = i + 1 >= FLAMES ? LANES : i + 1;
      this.setFlame(i, x, t, power, 0, c);
    }
    const n = Math.round(9 * power * power + 5);
    const from = this.spark.geometry.attributes.from as THREE.InstancedBufferAttribute, vel = this.spark.geometry.attributes.vel as THREE.InstancedBufferAttribute, tint = this.spark.geometry.attributes.tint as THREE.InstancedBufferAttribute;
    for (let k = 0; k < n; k++) {
      const j = this.nextSpark;
      this.nextSpark = (j + 1) % SPARKS;
      const a = Math.random() * Math.PI * 2, s = (0.6 + 2.2 * Math.random()) * (0.6 + 0.4 * power);
      from.setXYZW(j, x + Math.cos(a) * 0.25, 0.18, Math.sin(a) * 0.25, t);
      vel.setXYZW(j, Math.cos(a) * s, 2.2 + 3.6 * Math.random() * power, Math.sin(a) * s, 0.35 + 0.45 * Math.random());
      tint.setXYZ(j, c.r, c.g, c.b);
      this.sparkFrom = Math.min(this.sparkFrom, j); this.sparkTo = Math.max(this.sparkTo, j + 1);
    }
    if (power > 1.05 && !this.calm) {
      const r = this.nextRing;
      this.nextRing = (r + 1) % RINGS;
      this.ring.setMatrixAt(r, new THREE.Matrix4().makeTranslation(x, 0.05, 0));
      (this.ring.geometry.attributes.spec as THREE.InstancedBufferAttribute).setXYZW(r, t, Math.min(1.6, power), 0, 0);
      (this.ring.geometry.attributes.tint as THREE.InstancedBufferAttribute).setXYZ(r, c.r, c.g, c.b);
      this.ring.instanceMatrix.needsUpdate = true;
      this.ring.geometry.attributes.spec.needsUpdate = this.ring.geometry.attributes.tint.needsUpdate = true;
    }
  }

  private setFlame(i: number, x: number, birth: number, power: number, hold: number, c: THREE.Color): void {
    this.flame.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0.05, 0));
    (this.flame.geometry.attributes.spec as THREE.InstancedBufferAttribute).setXYZW(i, birth, power, Math.random(), hold);
    (this.flame.geometry.attributes.tint as THREE.InstancedBufferAttribute).setXYZ(i, c.r, c.g, c.b);
    this.flame.instanceMatrix.needsUpdate = true;
    this.flame.geometry.attributes.spec.needsUpdate = this.flame.geometry.attributes.tint.needsUpdate = true;
  }

  update(f: Frame, clock: number): void {
    this.time.value = clock;
    // The first five flames burn for as long as a note is held.
    const spec = this.flame.geometry.attributes.spec as THREE.InstancedBufferAttribute;
    for (let l = 0; l < LANES; l++) {
      const on = f.holding >> l & 1, was = spec.getW(l) > 0.5;
      if (on && !was) this.setFlame(l, laneX(l, this.lefty), clock, 0.62, 1, f.starOn ? this.ice : this.colors[l]);
      else if (!on && was) { spec.setXYZW(l, clock - 0.1, 0.62, 0.3, 0); spec.needsUpdate = true; }
      if (on && Math.random() < f.dt * 26) this.ember(l, f.starOn);
    }
    if (this.sparkTo > this.sparkFrom) {
      for (const k of ["from", "vel", "tint"]) {
        const a = this.spark.geometry.attributes[k] as THREE.InstancedBufferAttribute;
        a.clearUpdateRanges();
        a.addUpdateRange(this.sparkFrom * a.itemSize, (this.sparkTo - this.sparkFrom) * a.itemSize);
        a.needsUpdate = true;
      }
      this.sparkFrom = SPARKS; this.sparkTo = 0;
    }
  }

  private ember(l: number, star: boolean): void {
    const j = this.nextSpark, x = laneX(l, this.lefty), c = star ? this.ice : this.colors[l], a = this.spark.geometry.attributes;
    this.nextSpark = (j + 1) % SPARKS;
    (a.from as THREE.InstancedBufferAttribute).setXYZW(j, x + (Math.random() - 0.5) * 0.3, 0.15, 0, this.time.value);
    (a.vel as THREE.InstancedBufferAttribute).setXYZW(j, (Math.random() - 0.5) * 1.6, 2 + 2.4 * Math.random(), 0.8 * (Math.random() - 0.3), 0.5);
    (a.tint as THREE.InstancedBufferAttribute).setXYZ(j, c.r, c.g, c.b);
    this.sparkFrom = Math.min(this.sparkFrom, j); this.sparkTo = Math.max(this.sparkTo, j + 1);
  }
}
