/** Notes rolling down the neck: gems, chord bars, hold trails. */
import * as THREE from "three";
import type { Note } from "../chart/types.ts";
import { fretCount } from "../chart/types.ts";
import { FRETS, ICE, LANES, NEAR, REACH, color, laneX, type Frame } from "./look.ts";

const MAX = 220;
const lathe = (pts: [number, number][], seg = 36) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), seg);

/** The same turned profile, but following a star outline. */
function starred(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x) + Math.PI / 2;
    const u = Math.abs((((a / (Math.PI * 2)) * 5) % 1 + 1) % 1 - 0.5) * 2; // 1 on a point, 0 in a notch
    const k = r * (0.74 + 0.5 * u ** 1.6);
    p.setX(i, Math.cos(a - Math.PI / 2) * k); p.setZ(i, Math.sin(a - Math.PI / 2) * k);
  }
  g.computeVertexNormals();
  return g;
}

const RIM: [number, number][] = [[0.24, 0.1], [0.32, 0.12], [0.4, 0.1], [0.445, 0.05], [0.455, 0]];
const DOME: [number, number][] = [[0.13, 0.215], [0.2, 0.205], [0.28, 0.175], [0.335, 0.125], [0.35, 0.08]];
const CAP: [number, number][] = [[0, 0.245], [0.08, 0.243], [0.135, 0.232], [0.165, 0.212], [0.17, 0.19]];

/** Lets each instance glow in its own colour, not only reflect it. */
function selfLit(m: THREE.MeshStandardMaterial, amount: number): { value: number } {
  const u = { value: amount };
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlow = u;
    s.fragmentShader = "uniform float uGlow;\n" + s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance += vColor.rgb * uGlow;\n#endif");
  };
  return u;
}

const TRAIL_VERT = /* glsl */ `
attribute vec4 place; attribute vec4 tone; // x, z0, z1, held | rgb, kind
varying vec2 q; varying vec4 c; varying float held, far; uniform float time, whammy;
void main() {
  float z = mix(place.y, place.z, uv.y), along = place.y - z;
  held = place.w;
  float bend = held * whammy * 0.16 * sin(along * 2.6 - time * 26.0) * smoothstep(0.0, 1.5, along);
  vec3 p = vec3(place.x + position.x * mix(0.2, 0.26, held) + bend, 0.055, z);
  q = vec2(uv.x * 2.0 - 1.0, along); c = tone; far = clamp(-z / ${REACH.toFixed(1)}, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const TRAIL_FRAG = /* glsl */ `
varying vec2 q; varying vec4 c; varying float held, far; uniform float time, calm;
void main() {
  float x = abs(q.x), core = exp(-x * x * 9.0), body = smoothstep(1.0, 0.82, x);
  float run = calm > 0.5 ? 0.3 : pow(0.5 + 0.5 * sin(q.y * 3.2 - time * 22.0), 3.0);
  vec3 o = c.rgb * (body * 0.34 + core * 0.5);
  o += held * (c.rgb * (0.7 + 1.5 * run) * core + vec3(1.0) * core * core * (0.5 + run));
  gl_FragColor = vec4(o, body * (c.a > 1.5 ? 0.35 : 0.95) * (1.0 - smoothstep(0.7, 1.0, far)));
}`;

export class Gems {
  readonly group = new THREE.Group();
  private readonly notes: readonly Note[];
  private readonly state: Uint8Array;
  private readonly speed: number;
  private readonly calm: boolean;
  private readonly lefty: boolean;
  private readonly sets: { rim: THREE.InstancedMesh; dome: THREE.InstancedMesh; cap: THREE.InstancedMesh }[];
  private readonly marks: THREE.InstancedMesh[] = [];
  private readonly bars: THREE.InstancedMesh;
  private readonly trail: THREE.InstancedMesh;
  private readonly place = new Float32Array(48 * 4);
  private readonly tone = new Float32Array(48 * 4);
  private readonly colors = FRETS.map(color);
  private first = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly tmp = new THREE.Color();
  private readonly longest: number;

  constructor(notes: readonly Note[], state: Uint8Array, speed: number, lefty: boolean, shapes: boolean, calm: boolean) {
    this.notes = notes;
    this.state = state;
    this.speed = speed;
    this.lefty = lefty;
    this.calm = calm;
    this.longest = notes.reduce((m, n) => Math.max(m, n.len), 0);
    const rimMat = new THREE.MeshStandardMaterial({ color: "#ffffff", metalness: 1, roughness: 0.24 });
    const domeMat = new THREE.MeshStandardMaterial({ color: "#ffffff", metalness: 0.05, roughness: 0.2, envMapIntensity: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ color: "#ffffff", metalness: 0, roughness: 0.25 });
    selfLit(rimMat, 0.02); selfLit(domeMat, 0.42); selfLit(capMat, 0.55);
    const inst = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const i = new THREE.InstancedMesh(g, m, MAX);
      i.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3).fill(1), 3);
      i.frustumCulled = false;
      i.renderOrder = 4;
      this.group.add(i);
      return i;
    };
    this.sets = [false, true].map((star) => {
      const g = (p: [number, number][]) => (star ? starred(lathe(p, 60)) : lathe(p));
      return { rim: inst(g(RIM), rimMat), dome: inst(g(DOME), domeMat), cap: inst(g(CAP), capMat) };
    });
    this.bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.07, 0.17), new THREE.MeshStandardMaterial({ color: "#b9b2a6", metalness: 1, roughness: 0.3 }), 64);
    this.bars.frustumCulled = false;
    this.group.add(this.bars);

    if (shapes) {
      const flat = (n: number, r: number, turn = 0) => new THREE.CircleGeometry(r, n, turn).rotateX(-Math.PI / 2);
      const cross = new THREE.ShapeGeometry(new THREE.Shape([[-1, -3], [1, -3], [1, -1], [3, -1], [3, 1], [1, 1], [1, 3], [-1, 3], [-1, 1], [-3, 1], [-3, -1], [-1, -1]].map(([x, y]) => new THREE.Vector2(x * 0.042, y * 0.042)))).rotateX(-Math.PI / 2);
      const ink = new THREE.MeshBasicMaterial({ color: "#050505" });
      for (const g of [flat(24, 0.105), flat(3, 0.15, Math.PI / 2), flat(4, 0.14, Math.PI / 4), flat(4, 0.145), cross]) {
        const i = new THREE.InstancedMesh(g, ink, 64);
        i.frustumCulled = false;
        i.renderOrder = 5;
        this.marks.push(i);
        this.group.add(i);
      }
    }

    const tg = new THREE.PlaneGeometry(1, 1, 1, 40);
    tg.setAttribute("place", new THREE.InstancedBufferAttribute(this.place, 4).setUsage(THREE.DynamicDrawUsage));
    tg.setAttribute("tone", new THREE.InstancedBufferAttribute(this.tone, 4).setUsage(THREE.DynamicDrawUsage));
    this.trail = new THREE.InstancedMesh(tg, new THREE.ShaderMaterial({ vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: { value: 0 }, whammy: { value: 0 }, calm: { value: calm ? 1 : 0 } } }), 48);
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 3;
    this.group.add(this.trail);
  }

  update(f: Frame, holdingNote: number): void {
    const { notes, state, speed } = this;
    while (this.first > 0 && notes[this.first - 1].t > f.t - NEAR / speed - this.longest) this.first--;
    while (this.first < notes.length && notes[this.first].t + this.longest < f.t - NEAR / speed) this.first++;
    const count = [0, 0], marks = [0, 0, 0, 0, 0];
    let bars = 0, trails = 0;
    const throb = this.calm ? 0.5 : 0.5 + 0.5 * Math.cos((f.beat - Math.floor(f.beat)) * Math.PI * 2);
    for (let i = this.first; i < notes.length; i++) {
      const n = notes[i], z = -(n.t - f.t) * speed;
      if (z < -REACH) break;
      const st = state[i], held = i === holdingNote;
      const star = n.phrase >= 0;

      if (n.len > 0) {
        const tail = -(n.t + n.len - f.t) * speed, head = held ? 0 : z;
        if (tail < Math.min(head, NEAR) && (st !== 1 || held)) for (let l = 0; l < LANES && trails < 48; l++) if (n.frets >> l & 1) {
          const c = st === 2 ? DEAD : f.starOn ? ICE_C : this.colors[l];
          this.place.set([laneX(l, this.lefty), Math.min(head, NEAR), Math.max(tail, -REACH), held ? 1 : 0], trails * 4);
          this.tone.set([c.r, c.g, c.b, st === 2 ? 2 : 1], trails * 4);
          trails++;
        }
      }
      if (st === 1 || z > NEAR) continue;

      const set = this.sets[star ? 1 : 0], k = star ? 1 : 0;
      const missed = st === 2, near = Math.min(1, (z + REACH) / 2.2), lift = near * near * (3 - 2 * near);
      const gems = fretCount(n.frets);
      let lo = 9, hi = -1;
      for (let l = 0; l < LANES; l++) {
        if (!(n.frets >> l & 1) || count[k] >= MAX) continue;
        lo = Math.min(lo, l); hi = Math.max(hi, l);
        const j = count[k]++, x = laneX(l, this.lefty), size = (star ? 1.06 : 1) * lift * (n.hopo ? 0.94 : 1);
        this.q.setFromAxisAngle(this.up, star ? f.t * 1.6 : 0);
        this.m.compose(this.v.set(x, 0.02, z), this.q, this.s.set(size, size * (missed ? 0.35 : 1), size));
        set.rim.setMatrixAt(j, this.m); set.dome.setMatrixAt(j, this.m); set.cap.setMatrixAt(j, this.m);
        const c = missed ? DEAD : this.colors[l];
        // Picked notes wear a dark collar; hammer-ons are lit all the way to the edge.
        set.rim.setColorAt(j, missed ? DEAD : n.hopo ? LIT : f.starOn ? ICE_C : star ? this.tmp.set(ICE_C).lerp(WHITE, 0.4 * throb) : STEEL);
        set.dome.setColorAt(j, f.starOn && !missed ? this.tmp.copy(c).lerp(ICE_C, 0.35) : c);
        set.cap.setColorAt(j, missed ? DEAD : n.hopo ? HOT : star ? this.tmp.copy(WHITE).lerp(ICE_C, 0.6 * throb) : WHITE);
        if (this.marks.length && marks[l] < 64 && !missed) { this.m.makeScale(size, size, size).setPosition(x, 0.02 + 0.25 * size, z); this.marks[l].setMatrixAt(marks[l]++, this.m); }
      }
      if (gems > 1 && bars < 64) {
        const a = laneX(lo, this.lefty), b = laneX(hi, this.lefty);
        this.m.makeScale(Math.abs(b - a), lift, 1).setPosition((a + b) / 2, 0.07, z);
        this.bars.setMatrixAt(bars++, this.m);
      }
    }
    this.sets.forEach((s, k) => { for (const i of [s.rim, s.dome, s.cap]) { i.count = count[k]; i.instanceMatrix.needsUpdate = true; i.instanceColor!.needsUpdate = true; } });
    this.marks.forEach((i, l) => { i.count = marks[l]; i.instanceMatrix.needsUpdate = true; });
    this.bars.count = bars; this.bars.instanceMatrix.needsUpdate = true;
    this.trail.count = trails;
    const tm = this.trail.material as THREE.ShaderMaterial;
    tm.uniforms.time.value = f.t; tm.uniforms.whammy.value = f.whammy;
    this.trail.geometry.attributes.place.needsUpdate = true;
    this.trail.geometry.attributes.tone.needsUpdate = true;
  }
}
const WHITE = new THREE.Color(0.92, 0.9, 0.86), STEEL = color("#4a4744"), DEAD = color("#2b2a2a"), LIT = new THREE.Color(1.5, 1.45, 1.35), HOT = new THREE.Color(1.6, 1.55, 1.45), ICE_C = color(ICE);
