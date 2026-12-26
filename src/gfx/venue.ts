/** The room: an LED wall playing the song's poster, a rig of moving lights, a drum riser, and a crowd. */
import * as THREE from "three";
import { ICE, color, type Frame } from "./look.ts";
import { rng } from "../dsp/util.ts";

const WALL_VERT = /* glsl */ `varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const WALL_FRAG = /* glsl */ `
varying vec2 v; uniform sampler2D art; uniform vec3 inkA, inkB, paper, ice; uniform float wide, time, beat, kick, low, mid, energy, star, scene, hit;
float rnd(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
void main() {
  // LEDs: everything is sampled on a coarse grid of lamps
  vec2 res = vec2(floor(64.0 * wide), 64.0), cell = floor(v * res), lamp = fract(v * res) - 0.5;
  vec2 p = (cell + 0.5) / res - 0.5; p.x *= wide;
  float s = mod(scene, 4.0);
  vec2 q = p * (1.0 - 0.035 * hit); // your notes push the picture, they do not light it: ten flashes a second would be too many
  if (s < 1.0) q *= 0.98 - 0.10 * kick;                                   // the poster, breathing
  else if (s < 2.0) { q *= rot(time * 0.12); q = abs(q); q = q * (1.0 - 0.12 * kick) - 0.12; } // folded into a mandala
  else if (s < 3.0) { q.x = mod(q.x + time * 0.08 + 0.5, 1.0) - 0.5; q.y *= 1.0 - 0.06 * kick; } // a frieze sliding past
  else { float r = length(q); q *= rot(0.5 * sin(time * 0.2) + r * 0.9 * sin(beat * 0.3927)); q *= 0.7 + 0.35 * fract(beat * 0.125) ; } // drawn into the centre
  vec2 a = texture2D(art, q + 0.5).rg;
  a *= step(abs(q.x), 0.5) * step(abs(q.y), 0.5);
  float level = 0.46 + 0.6 * energy + 0.75 * kick * (0.4 + energy);
  vec3 c = inkA * a.r * (0.75 + 0.6 * mid) + inkB * a.g * (0.6 + 0.9 * kick);
  c += paper * (1.0 - max(a.r, a.g)) * 0.05 * (0.4 + energy);
  // an equaliser glows along the bottom edge
  float col = floor(cell.x / 3.0), tick = time * 9.0;
  float bounce = mix(rnd(vec2(col, floor(tick))), rnd(vec2(col, floor(tick) + 1.0)), fract(tick));
  float bar = 0.03 + 0.26 * bounce * mix(low, mid, abs(v.x - 0.5) * 2.0) * (0.35 + 0.65 * energy);
  c += mix(inkB, inkA, v.x) * step(v.y, bar) * step(0.5, mod(cell.x, 3.0)) * 0.4;
  c = mix(c, ice * (a.r * 0.7 + a.g + 0.1), star * 0.7);
  c *= level;
  float crowded = max(fwidth(v.x * res.x), fwidth(v.y * res.y));
  float dot = mix(smoothstep(0.52, 0.2, length(lamp)), 0.42, smoothstep(0.28, 0.6, crowded));
  float edge = smoothstep(0.0, 0.02, v.x) * smoothstep(1.0, 0.98, v.x) * smoothstep(0.0, 0.03, v.y) * smoothstep(1.0, 0.97, v.y);
  gl_FragColor = vec4(c * dot * edge * 1.7 + vec3(0.004), 1.0);
}`;

const BEAM_VERT = /* glsl */ `
attribute vec4 aim; attribute vec4 tint; varying vec4 c; varying vec3 n, e; varying float along; uniform float len;
void main() {
  // aim: pan, tilt, spread, _
  float d = position.y; // 0 at the lamp, 1 at the far end
  vec3 p = vec3(position.x * mix(0.12, aim.z, d), -d * len, position.z * mix(0.12, aim.z, d));
  vec3 nn = normalize(vec3(position.x, aim.z / len, position.z));
  float ct = cos(aim.y), st = sin(aim.y), cp = cos(aim.x), sp = sin(aim.x);
  mat3 tilt = mat3(1, 0, 0, 0, ct, st, 0, -st, ct), pan = mat3(cp, sp, 0, -sp, cp, 0, 0, 0, 1);
  p = pan * (tilt * p); nn = pan * (tilt * nn);
  vec4 w = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  n = normalize(normalMatrix * mat3(instanceMatrix) * nn); e = normalize(-w.xyz); along = d; c = tint;
  gl_Position = projectionMatrix * w;
}`;
const BEAM_FRAG = /* glsl */ `
varying vec4 c; varying vec3 n, e; varying float along; uniform float time;
void main() {
  float face = abs(dot(normalize(n), normalize(e)));
  float soft = pow(max(face, 0.0), 2.4) * pow(max(0.0, 1.0 - along), 1.35) * smoothstep(0.0, 0.015, along);
  float dust = 0.86 + 0.14 * sin(along * 38.0 - time * 1.3 + c.a * 9.0) * sin(along * 13.0 + time * 0.7);
  gl_FragColor = vec4(c.rgb * soft * dust, 1.0);
}`;

const CROWD_VERT = /* glsl */ `
attribute vec4 who; varying vec2 p; varying vec4 w; varying float up; uniform float beat, energy, rock, calm;
void main() {
  w = who; p = uv * 2.0 - 1.0; p.y += 0.0;
  float keen = clamp(rock * 1.25 - 0.1, 0.0, 1.0);
  float jump = abs(sin(3.14159 * (beat * (energy > 0.55 ? 1.0 : 0.5) + who.x * 0.22))) * (0.06 + 0.32 * energy) * keen;
  up = step(0.62, max(energy, calm * 0.7) * keen * 0.62 + who.y * 0.42);
  vec3 q = position; q.y += jump; q.x += 0.05 * sin(beat * 1.5708 + who.x * 6.28);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(q, 1.0);
}`;
const CROWD_FRAG = /* glsl */ `
varying vec2 p; varying vec4 w; varying float up; uniform vec3 rim; uniform float beat, glow, calm;
float cap(vec2 q, vec2 a, vec2 b, float r) { vec2 d = b - a, e = q - a; return length(e - d * clamp(dot(e, d) / dot(d, d), 0.0, 1.0)) - r; }
float body(vec2 q) {
  float sway = 0.07 * sin(beat * 1.5708 + w.x * 6.28);
  float d = length((q - vec2(0.02 * sway, 0.0)) * vec2(1.0, 0.84)) - 0.155;               // head
  if (w.w > 0.72) d = min(d, length((q - vec2(0.0, -0.06)) * vec2(1.0, 0.72)) - 0.185);  // long hair
  d = min(d, cap(q, vec2(-0.21, -0.6), vec2(0.21, -0.6), 0.255));                        // shoulders
  d = min(d, cap(q, vec2(0.0, -0.15), vec2(0.0, -0.5), 0.085));
  if (up > 0.5) {
    vec2 el = vec2(-0.41, -0.06 - 0.12 * w.w), hl = vec2(-0.33 + sway, 0.4 + 0.24 * w.z);
    float t = clamp((q.y - el.y) / (hl.y - el.y), 0.0, 1.0);
    d = min(d, cap(q, vec2(-0.33, -0.52), el, 0.062));
    d = min(d, min(cap(q, el, hl, mix(0.05, 0.03, t)), length((q - hl - vec2(0.0, 0.03)) * vec2(1.25, 1.0)) - 0.058));
    if (w.z > 0.55) {
      vec2 er = vec2(0.42, -0.1), hr = vec2(0.36 + sway, 0.36 + 0.26 * w.w);
      d = min(d, cap(q, vec2(0.33, -0.52), er, 0.062));
      d = min(d, min(cap(q, er, hr, 0.044), length((q - hr - vec2(0.0, 0.03)) * vec2(1.25, 1.0)) - 0.058));
    }
  }
  return d;
}
void main() {
  vec2 q = p * vec2(0.75, 1.0);
  float d = body(q), a = smoothstep(0.012, -0.012, d);
  if (a < 0.02) discard;
  // light comes from the stage, over and behind them: only upper edges catch it
  float ny = body(q + vec2(0.0, 0.012)) - d, nx = body(q + vec2(0.012, 0.0)) - d;
  float edge = smoothstep(-0.05, 0.0, d) * clamp(ny / 0.012 * 0.8 + abs(nx) / 0.012 * 0.12, 0.0, 1.0) * smoothstep(-0.7, 0.2, q.y);
  vec3 o = vec3(0.0016) + rim * edge * glow * (0.25 + 0.75 * w.y);
  // in the quiet songs, phones come out
  if (up > 0.5 && calm * w.y > 0.34) { vec2 s = abs(q - vec2(-0.33 + 0.07 * sin(beat * 1.5708 + w.x * 6.28), 0.52 + 0.24 * w.z)); o += vec3(1.0, 0.93, 0.8) * 5.0 * calm * smoothstep(0.05, 0.02, max(s.x * 1.6, s.y)); }
  gl_FragColor = vec4(o, a);
}`;

const FLOOR_FRAG = /* glsl */ `varying vec2 v; uniform vec3 inkA, inkB; uniform float energy, kick; void main() { float d = length((v - vec2(0.5, 0.88)) * vec2(1.6, 1.0)); vec3 c = mix(inkA, inkB, smoothstep(0.2, 0.8, v.x)) * exp(-d * 7.0) * (0.05 + 0.10 * energy + 0.08 * kick); gl_FragColor = vec4(c + 0.0015, 1.0); }`;

const BEAMS = 12, WALL_Z = -62, RIG_Z = -46, DECK = -1.3, WIDE = 2.1;

export class Venue {
  readonly group = new THREE.Group();
  private readonly wall: THREE.ShaderMaterial;
  private readonly beams: THREE.InstancedMesh;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly crowd: THREE.ShaderMaterial;
  private readonly floor: THREE.ShaderMaterial;
  private readonly lamps: THREE.InstancedMesh;
  private readonly screen: THREE.Mesh;
  private readonly truss = new THREE.Group();
  private readonly set: THREE.Group;
  private readonly cab = Venue.amp(false);
  private readonly head = Venue.amp(true);
  private readonly inks: [THREE.Color, THREE.Color];
  private readonly seeds: number[];
  private readonly aim = new Float32Array(BEAMS * 4);
  private readonly tint = new Float32Array(BEAMS * 4);
  private readonly c = new THREE.Color();
  private readonly warm = new THREE.Color("#ffe2b8");
  private readonly ice = color(ICE);
  private look = 0;
  private lookBar = -1;
  private readonly calm: boolean;
  private readonly stride: number;
  hit = 0;

  /** `stride`: beats between two pulses of the lights */
  constructor(art: THREE.Texture, inks: [THREE.Color, THREE.Color], paper: THREE.Color, seed: number, rich: boolean, calm: boolean, stride: number) {
    this.inks = inks;
    this.calm = calm;
    this.stride = stride;
    const r = rng(seed);
    this.seeds = Array.from({ length: BEAMS }, () => r());

    this.wall = new THREE.ShaderMaterial({
      vertexShader: WALL_VERT, fragmentShader: WALL_FRAG,
      uniforms: { wide: { value: WIDE }, art: { value: art }, inkA: { value: inks[0] }, inkB: { value: inks[1] }, paper: { value: paper }, ice: { value: this.ice }, time: { value: 0 }, beat: { value: 0 }, kick: { value: 0 }, low: { value: 0 }, mid: { value: 0 }, energy: { value: 0 }, star: { value: 0 }, scene: { value: 0 }, hit: { value: 0 } },
    });
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.wall);
    this.screen.renderOrder = -20;
    this.group.add(this.screen);

    this.floor = new THREE.ShaderMaterial({ vertexShader: WALL_VERT, fragmentShader: FLOOR_FRAG, uniforms: { inkA: { value: inks[0] }, inkB: { value: inks[1] }, energy: { value: 0 }, kick: { value: 0 } } });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(130, 80), this.floor);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -3.4, -34);
    this.group.add(floor);

    this.set = this.backline();
    // Only the meshes: an order on a Group would sort the whole group apart from the screen.
    this.set.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.renderOrder = -10; });
    this.group.add(this.set);

    // Lighting truss, with a lamp and a beam for each fixture.
    const dark = new THREE.MeshStandardMaterial({ color: "#0b0b0c", metalness: 0.8, roughness: 0.5 });
    for (const [y, z] of [[0.9, 0], [1.6, 0], [0.9, 0.8]]) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 74, 6).rotateZ(Math.PI / 2), dark); t.position.set(0, y, z); this.truss.add(t); }
    this.group.add(this.truss);
    const cone = new THREE.CylinderGeometry(1, 1, 1, rich ? 28 : 18, 1, true).translate(0, 0.5, 0);
    cone.setAttribute("aim", new THREE.InstancedBufferAttribute(this.aim, 4).setUsage(THREE.DynamicDrawUsage));
    cone.setAttribute("tint", new THREE.InstancedBufferAttribute(this.tint, 4).setUsage(THREE.DynamicDrawUsage));
    this.beamMat = new THREE.ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: BEAM_FRAG, uniforms: { len: { value: 46 }, time: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.beams = new THREE.InstancedMesh(cone, this.beamMat, BEAMS);
    this.beams.frustumCulled = false;
    this.lamps = new THREE.InstancedMesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: "#ffffff", fog: false }), BEAMS);
    this.lamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(BEAMS * 3), 3);
    this.lamps.frustumCulled = false;
    const m = new THREE.Matrix4();
    for (let i = 0; i < BEAMS; i++) { const x = (i - (BEAMS - 1) / 2) * 4.7; this.beams.setMatrixAt(i, m.makeTranslation(x, 0, -0.6)); this.lamps.setMatrixAt(i, m.makeTranslation(x, 0, 0)); }
    this.truss.add(this.beams, this.lamps);

    // The crowd stands either side of the neck, thickest at the front.
    const people = rich ? 340 : 170, cg = new THREE.PlaneGeometry(2.7, 3.7), who = new Float32Array(people * 4);
    this.crowd = new THREE.ShaderMaterial({ vertexShader: CROWD_VERT, fragmentShader: CROWD_FRAG, uniforms: { beat: { value: 0 }, energy: { value: 0 }, rock: { value: 0.5 }, rim: { value: new THREE.Color() }, glow: { value: 1 }, calm: { value: 0 } }, transparent: true, depthWrite: false });
    const spots = Array.from({ length: people }, () => { const d = r() ** 1.15; return { z: -3.5 - d * 36, x: (r() < 0.5 ? -1 : 1) * (4.7 + r() * (9 + d * 27)), s: 0.9 + r() * 0.28 }; }).sort((a, b) => a.z - b.z);
    cg.setAttribute("who", new THREE.InstancedBufferAttribute(who, 4));
    const crowd = new THREE.InstancedMesh(cg, this.crowd, people);
    spots.forEach((s, i) => { crowd.setMatrixAt(i, m.makeScale(s.s, s.s, 1).setPosition(s.x, -2.5 + s.s * 0.2, s.z)); who.set([r(), r(), r(), r()], i * 4); });
    crowd.frustumCulled = false;
    crowd.renderOrder = -1;
    this.group.add(crowd);
  }

  /** Amps and a drum kit in silhouette against the wall. */
  private backline(): THREE.Group {
    const g = new THREE.Group(), black = new THREE.MeshBasicMaterial({ color: "#020202", depthWrite: false });
    const box = (x: number, y: number, z: number, w: number, h: number, d: number, m = black) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); };
    box(0, DECK - 1.1, -50, 84, 2.2, 13);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const x = s * (13.6 + i * 3.7); box(x, 0.35, -54, 3.4, 3.3, 1.6, this.cab); if (i < 2) box(x, 3.75, -54, 3.4, 3.3, 1.6, this.cab); box(x, i < 2 ? 6 : 2.6, -54, 3.2, 1.1, 1.4, this.head); }
    const kit = new THREE.Group();
    const round = (x: number, y: number, r: number, squash = 1) => { const c = new THREE.Mesh(new THREE.CircleGeometry(r, 32), black); c.position.set(x, y, 0); c.scale.y = squash; kit.add(c); };
    const stick = (x0: number, y0: number, x1: number, y1: number, w = 0.12) => { const l = Math.hypot(x1 - x0, y1 - y0), b = new THREE.Mesh(new THREE.PlaneGeometry(l, w), black); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); b.rotation.z = Math.atan2(y1 - y0, x1 - x0); kit.add(b); };
    round(0, 1.9, 1.95); round(-1.7, 4.5, 1.05, 0.8); round(1.2, 4.6, 1.05, 0.8); round(3.6, 2.4, 1.35, 0.95); round(-3.7, 2.7, 0.95, 0.6);
    for (const [x, y, r, t] of [[-5.1, 6.6, 1.75, 0.12], [-3, 7.9, 1.6, 0.1], [3.2, 7.7, 1.75, 0.11], [5.3, 6.4, 1.9, 0.12], [-5.6, 4.5, 1.1, 0.12]]) { round(x, y, r, t); stick(x, y, x * 0.9, 0); }
    // the drummer: head, shoulders and two arms in the air
    round(0.1, 6.9, 0.62, 1.1); round(0.1, 5, 1.35, 1.05); stick(-0.8, 5.6, -2.5, 6.8, 0.42); stick(-2.5, 6.8, -2.1, 8.6, 0.13); stick(1, 5.6, 2.6, 6.4, 0.42); stick(2.6, 6.4, 3.6, 7.8, 0.13);
    kit.scale.setScalar(0.62);
    kit.position.set(0, DECK + 1, -51.4);
    box(0, DECK + 0.5, -53, 10, 1, 5);
    g.add(kit);
    for (const x of [-7.4, 7.8]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 4.6), black), arm = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.13), black); m.position.set(x, DECK + 2.3, -49); arm.position.set(x - 0.4 * Math.sign(x), DECK + 4.7, -49); arm.rotation.z = -0.35 * Math.sign(x); g.add(m, arm); }
    return g;
  }

  /** Front of a 4x12 cabinet or an amp head: piping, grille cloth, speakers showing through. */
  private static amp(head: boolean): THREE.MeshBasicMaterial {
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    c.width = 192; c.height = head ? 66 : 192;
    g.fillStyle = "#171615"; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = "#c8bda6"; g.lineWidth = 2.5; g.strokeRect(9, 9, c.width - 18, c.height - 18);
    if (head) {
      g.fillStyle = "#a18c5c"; g.fillRect(20, 36, 152, 16);
      g.fillStyle = "#141210"; for (let i = 0; i < 8; i++) { g.beginPath(); g.arc(32 + i * 16, 44, 4.5, 0, 7); g.fill(); }
      g.fillStyle = "#ff3a22"; g.fillRect(160, 40, 7, 8);
    } else {
      g.fillStyle = "#2b2926"; g.fillRect(12, 12, 168, 168);
      for (const [x, y] of [[56, 56], [136, 56], [56, 136], [136, 136]]) { const r = g.createRadialGradient(x, y, 4, x, y, 38); r.addColorStop(0, "#3a3733"); r.addColorStop(0.3, "#1a1917"); r.addColorStop(0.86, "#131211"); r.addColorStop(1, "#2b2926"); g.fillStyle = r; g.beginPath(); g.arc(x, y, 38, 0, 7); g.fill(); }
      g.fillStyle = "#0008"; for (let i = 12; i < 180; i += 3) { g.fillRect(i, 12, 1, 168); g.fillRect(12, i, 168, 1); }
      g.fillStyle = "#d9cfb8"; g.fillRect(70, 17, 52, 8);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: t, fog: false, depthWrite: false });
  }

  /** Hang the screen and the lighting rig where this camera can see them. */
  fit(camera: THREE.PerspectiveCamera): void {
    const top = (z: number, ndc: number) => { const p = new THREE.Vector3(0, ndc, 0.5).unproject(camera).sub(camera.position); return camera.position.y + (p.y / p.z) * (z - camera.position.z); };
    const hi = top(WALL_Z, 0.985), h = hi - (DECK + 0.4);
    this.screen.scale.set(h * WIDE, h, 1);
    this.screen.position.set(0, (hi + DECK + 0.4) / 2, WALL_Z);
    const y = top(RIG_Z, 0.93);
    this.truss.position.set(0, y, RIG_Z);
    this.beamMat.uniforms.len.value = (y + 3.4) * 1.25;
  }

  update(f: Frame, clock: number): void {
    const u = this.wall.uniforms, bar = Math.floor(f.beat / 4);
    const kick = f.kick, slow = 1 - Math.exp(-f.dt * 4);
    this.hit *= Math.exp(-f.dt * 9);
    u.time.value = clock; u.beat.value = f.beat; u.kick.value = kick; u.hit.value = this.calm ? 0 : this.hit;
    u.low.value += (f.low - u.low.value) * slow; u.mid.value += (f.mid - u.mid.value) * slow; // every note would flicker otherwise
    u.energy.value += (f.energy - u.energy.value) * (1 - Math.exp(-f.dt * 2.5));
    u.star.value += ((f.starOn ? 1 : 0) - u.star.value) * (1 - Math.exp(-f.dt * 6));
    u.scene.value = Math.max(0, Math.floor(bar / 8));
    const e = u.energy.value as number, st = u.star.value as number;

    // Pick a new pattern for the rig every four bars.
    if (Math.floor(bar / 4) !== this.lookBar) { this.lookBar = Math.floor(bar / 4); this.look = this.calm ? this.lookBar & 3 : e < 0.35 ? this.lookBar & 1 : 2 + (this.lookBar & 3); }
    const B = f.beat;
    for (let i = 0; i < BEAMS; i++) {
      const k = i - (BEAMS - 1) / 2, side = k / BEAMS * 2, s = this.seeds[i];
      let pan = 0, tilt = 0.35, power = 0.55, wide = 3.4, swap = i % 2;
      switch (this.look) {
        case 0: pan = -side * 0.5 + 0.12 * Math.sin(B * 0.196 + s * 6); tilt = 0.55; power = i % 3 === 0 ? 0.5 : 0.12; wide = 5; break; // a few slow washes
        case 1: pan = 0.35 * Math.sin(B * 0.2618 + i * 0.5); tilt = 0.4 + 0.2 * Math.cos(B * 0.196 + i * 0.4); power = 0.34; break;
        case 2: pan = side * 0.7 * Math.cos(B * 0.7854); tilt = 0.25; power = 0.5 + 0.7 * kick; break; // fan, opening and closing
        case 3: pan = 0.55 * Math.sin(B * 0.7854 + k * 0.55); tilt = 0.3 + 0.25 * Math.sin(B * 0.3927 + k * 0.4); power = 0.75; if (!this.calm) swap = Math.floor(B / 2 + i) & 1; break; // wave
        case 4: pan = (i % 2 ? 0.5 : -0.5) * Math.sin(B * 0.3927); tilt = 0.45; power = (Math.floor(B / this.stride) & 1) === i % 2 ? 1.25 * kick ** 0.48 + 0.1 : 0.08; wide = 2.6; break; // chase
        case 5: pan = side * 1.05; tilt = 0.12 + 0.3 * Math.abs(Math.sin(B * 0.19635)); power = 0.3 + 1.2 * kick; wide = 2.2; break; // spread
      }
      power *= 0.34 + 0.95 * e;
      this.c.copy(this.inks[swap]).lerp(this.warm, i % 5 === 2 ? 0.55 : 0.08).lerp(this.ice, st * 0.85);
      if (st > 0.3) power = Math.max(power, 0.55 + 0.7 * (this.calm ? 0.4 : ((Math.floor(B / this.stride) % 3) + 3) % 3 === i % 3 ? 1 : 0.2));
      this.aim.set([pan, tilt, wide, 0], i * 4);
      this.tint.set([this.c.r * power * 0.55, this.c.g * power * 0.55, this.c.b * power * 0.55, s], i * 4);
      this.lamps.setColorAt(i, this.c.multiplyScalar(0.4 + 3.4 * power));
    }
    this.beams.geometry.attributes.aim.needsUpdate = this.beams.geometry.attributes.tint.needsUpdate = true;
    this.lamps.instanceColor!.needsUpdate = true;
    this.beamMat.uniforms.time.value = clock;
    this.floor.uniforms.energy.value = e; this.floor.uniforms.kick.value = kick;
    this.cab.color.copy(this.inks[0]).lerp(this.warm, 0.5).lerp(this.ice, st * 0.7).multiplyScalar(0.3 + 0.5 * e + 0.8 * kick * (0.3 + e));
    this.head.color.copy(this.cab.color).lerp(this.warm, 0.4);
    const cu = this.crowd.uniforms;
    cu.beat.value = f.beat; cu.energy.value = e; cu.rock.value = f.rock;
    (cu.rim.value as THREE.Color).copy(this.inks[Math.floor(bar / 2) & 1]).lerp(this.warm, 0.25).lerp(this.ice, st * 0.8);
    cu.glow.value = 0.07 + 0.18 * e + 0.22 * kick;
    cu.calm.value = Math.max(0, Math.min(1, (0.42 - e) * 5));
  }
}
