/** The guitar neck you play on: ebony board printed with the song's poster, fret wires on the beats, five strings, five buttons. */
import * as THREE from "three";
import { BOARD_W, FRETS, ICE, LANES, NEAR, REACH, color, laneX, type Frame } from "./look.ts";
import { beatToTime } from "../chart/types.ts";
import type { SongMap } from "../chart/types.ts";

const LEN = REACH + NEAR;

const BOARD_VERT = /* glsl */ `varying vec3 w; varying vec2 vUv2; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; vUv2 = uv; gl_Position = projectionMatrix * viewMatrix * p; }`;
const BOARD_FRAG = /* glsl */ `
varying vec3 w;
uniform sampler2D art; uniform vec3 inkA, inkB, ice, lane[5]; uniform float held[5], flash[5], scroll, star, pulse, time, mirror, glow, calm;
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 91.7) * 4375.5), fract(sin((i + 1.0) * 91.7) * 4375.5), f); }
void main() {
  float x = w.x / ${BOARD_W.toFixed(1)} + 0.5, along = -w.z + scroll, far = clamp(-w.z / ${REACH.toFixed(1)}, 0.0, 1.0);
  // dark streaked wood
  float grain = n1(x * 90.0 + n1(along * 0.35) * 3.0) * 0.6 + n1(x * 260.0 + along * 0.2) * 0.4;
  vec3 c = mix(vec3(0.0075, 0.0062, 0.0058), vec3(0.021, 0.0155, 0.0125), grain * grain);
  // the song's print, lacquered into the board
  vec2 p = texture2D(art, vec2(mirror > 0.5 ? 1.0 - x : x, fract(along / 8.6))).rg;
  float seam = smoothstep(0.0, 0.14, fract(along / 8.6)) * smoothstep(1.0, 0.86, fract(along / 8.6));
  c += (inkA * p.r * 0.032 + inkB * p.g * 0.023) * seam * (0.8 + 0.5 * pulse);
  // edges fall away, lanes sit in shallow grooves
  c *= 1.0 - 0.55 * smoothstep(0.36, 0.5, abs(x - 0.5));
  float g = abs(fract(x * 5.0 + 0.5) - 0.5);
  c *= 0.82 + 0.18 * smoothstep(0.0, 0.05, g);
  c += vec3(0.02) * (1.0 - smoothstep(0.0, 0.012, g));
  for (int i = 0; i < 5; i++) {
    float cx = (float(i) + 0.5) / 5.0, m = smoothstep(0.108, 0.07, abs(x - cx));
    float run = exp(-max(0.0, -w.z) * 0.2) * smoothstep(${NEAR.toFixed(1)}, 0.6, w.z);
    float lum = dot(lane[i], vec3(0.2126, 0.7152, 0.0722)); // yellow would outshine blue
    c += lane[i] * m * held[i] * run * min(0.11, 0.045 / lum);
    c += lane[i] * m * flash[i] * exp(-abs(w.z) * 1.15) * min(0.34, glow / lum);
  }
  // star power runs up the edges
  float side = smoothstep(0.34, 0.5, abs(x - 0.5));
  float surge = calm > 0.5 ? 0.3 : pow(0.5 + 0.5 * sin(along * 1.4 - time * 14.0), 6.0);
  c += ice * star * (0.018 + side * (0.10 + 0.55 * surge) + 0.03 * surge);
  c += vec3(0.05, 0.047, 0.043) * pulse * exp(-abs(w.z) * 0.5) * 0.35;
  gl_FragColor = vec4(c, 1.0 - smoothstep(0.72, 1.0, far));
}`;

const STRING_VERT = /* glsl */ `
attribute float lane; varying float vLane; varying float vz; varying float vx;
uniform float ring[5], time;
void main() {
  vec3 p = position; vLane = lane; vx = uv.x * 2.0 - 1.0;
  int i = int(lane + 0.5);
  float a = i == 0 ? ring[0] : i == 1 ? ring[1] : i == 2 ? ring[2] : i == 3 ? ring[3] : ring[4];
  float u = clamp(-p.z / ${REACH.toFixed(1)}, 0.0, 1.0);
  // pinned at the button, loose in the middle, like a real string
  p.x += a * 0.13 * sin(u * 3.1416) * sin(time * (92.0 + lane * 13.0)) + a * 0.05 * sin(u * 9.42) * sin(time * 170.0);
  p.y += a * 0.05 * sin(u * 6.28) * cos(time * 120.0);
  vz = p.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const STRING_FRAG = /* glsl */ `
varying float vLane, vz, vx; uniform vec3 lane[5]; uniform float ring[5], held[5];
void main() {
  int i = int(vLane + 0.5);
  vec3 c = i == 0 ? lane[0] : i == 1 ? lane[1] : i == 2 ? lane[2] : i == 3 ? lane[3] : lane[4];
  float a = i == 0 ? ring[0] : i == 1 ? ring[1] : i == 2 ? ring[2] : i == 3 ? ring[3] : ring[4];
  float h = i == 0 ? held[0] : i == 1 ? held[1] : i == 2 ? held[2] : i == 3 ? held[3] : held[4];
  float shine = pow(max(0.0, 1.0 - abs(vx)), 1.5);
  vec3 o = mix(vec3(0.20, 0.19, 0.18), vec3(0.62, 0.6, 0.56), shine) * 0.55 + c * (a * 2.2 + h * 0.5) * shine;
  float far = clamp(-vz / ${REACH.toFixed(1)}, 0.0, 1.0);
  gl_FragColor = vec4(o, (1.0 - smoothstep(0.62, 1.0, far)) * smoothstep(1.0, 0.7, abs(vx)));
}`;

export class Neck {
  readonly group = new THREE.Group();
  private readonly board: THREE.ShaderMaterial;
  private readonly strings: THREE.ShaderMaterial;
  private readonly wires: THREE.InstancedMesh;
  private readonly rails: THREE.MeshStandardMaterial[] = [];
  private readonly pistons: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private readonly rims: THREE.MeshStandardMaterial[] = [];
  private readonly lights: THREE.MeshStandardMaterial[] = [];
  private readonly press = new Float32Array(LANES);
  private readonly flash = new Float32Array(LANES);
  private readonly ring = new Float32Array(LANES);
  private readonly heldBy = new Float32Array(LANES);
  private readonly map: SongMap;
  private readonly speed: number;
  private readonly lefty: boolean;
  private readonly inkGlow: THREE.Color;
  private readonly calm: boolean;
  private readonly m = new THREE.Matrix4();
  private readonly isBar: Uint8Array;

  constructor(map: SongMap, art: THREE.Texture, inks: [THREE.Color, THREE.Color], speed: number, lefty: boolean, calm: boolean) {
    this.calm = calm;
    this.map = map;
    this.speed = speed;
    this.lefty = lefty;
    this.inkGlow = inks[1].clone();
    this.isBar = new Uint8Array(map.beats.length);
    for (const b of map.bars) this.isBar[b] = 1;
    const lanes = Array.from({ length: LANES }, (_, i) => color(FRETS[lefty ? LANES - 1 - i : i]));

    this.board = new THREE.ShaderMaterial({
      vertexShader: BOARD_VERT, fragmentShader: BOARD_FRAG, transparent: true,
      uniforms: {
        art: { value: art }, inkA: { value: inks[0] }, inkB: { value: inks[1] }, ice: { value: color(ICE) }, lane: { value: lanes },
        held: { value: this.heldBy }, flash: { value: new Float32Array(LANES) }, scroll: { value: 0 }, star: { value: 0 }, pulse: { value: 0 }, time: { value: 0 }, mirror: { value: 0 }, glow: { value: 0.1 }, calm: { value: calm ? 1 : 0 },
      },
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, LEN, 1, 1), this.board);
    plane.rotation.x = -Math.PI / 2;
    plane.position.z = (NEAR - REACH) / 2;
    plane.renderOrder = 0;
    this.group.add(plane);

    // Fret wires, one per beat, a double-height one on each bar line.
    const wireMat = new THREE.MeshStandardMaterial({ color: "#c9c2b4", metalness: 1, roughness: 0.28 });
    this.wires = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.03, BOARD_W - 0.12, 3, 8).rotateZ(Math.PI / 2), wireMat, 64);
    this.wires.frustumCulled = false;
    this.group.add(this.wires);

    // Strings, as ribbons fine enough to bend.
    const geo: THREE.BufferGeometry[] = [];
    const ribbon = new THREE.PlaneGeometry(1, LEN, 1, 72).rotateX(-Math.PI / 2).translate(0, 0, (NEAR - REACH) / 2);
    const pos: number[] = [], uv: number[] = [], lane: number[] = [], index: number[] = [];
    for (let i = 0; i < LANES; i++) {
      const p = ribbon.attributes.position, u = ribbon.attributes.uv, base = pos.length / 3, wide = 0.05 + 0.012 * (LANES - 1 - i);
      for (let k = 0; k < p.count; k++) { pos.push(p.getX(k) * wide + (i - 2), 0.045, p.getZ(k)); uv.push(u.getX(k), u.getY(k)); lane.push(i); }
      for (const q of ribbon.index!.array) index.push(q + base);
    }
    ribbon.dispose(); geo.length = 0;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    sg.setAttribute("lane", new THREE.Float32BufferAttribute(lane, 1));
    sg.setIndex(index);
    this.strings = new THREE.ShaderMaterial({ vertexShader: STRING_VERT, fragmentShader: STRING_FRAG, transparent: true, depthWrite: false, uniforms: { ring: { value: this.ring }, held: { value: this.heldBy }, lane: { value: lanes }, time: { value: 0 } } });
    const strings = new THREE.Mesh(sg, this.strings);
    strings.frustumCulled = false;
    strings.renderOrder = 2;
    this.group.add(strings);

    // Binding along both edges, with a light in it.
    for (const s of [-1, 1]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, LEN), new THREE.MeshStandardMaterial({ color: "#2a2624", metalness: 0.9, roughness: 0.35 }));
      body.position.set(s * (BOARD_W / 2 + 0.08), -0.02, (NEAR - REACH) / 2);
      const strip = new THREE.MeshStandardMaterial({ color: "#000", emissive: "#ffffff", emissiveIntensity: 0.6, fog: true });
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.03, LEN), strip);
      line.position.set(s * (BOARD_W / 2 + 0.07), 0.12, (NEAR - REACH) / 2);
      this.rails.push(strip);
      this.group.add(body, line);
    }

    // Buttons: a chrome collar around a dark well, with a coloured ring that lights and a plunger that sinks.
    const turned = (pts: [number, number][], seg = 44) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), seg);
    const collar = turned([[0.335, 0.02], [0.345, 0.1], [0.375, 0.13], [0.42, 0.125], [0.455, 0.085], [0.475, 0]]);
    const ringGeo = turned([[0.25, 0.03], [0.262, 0.075], [0.3, 0.088], [0.335, 0.07], [0.34, 0.01]]);
    const well = new THREE.CircleGeometry(0.34, 32).rotateX(-Math.PI / 2);
    const cap = turned([[0, 0.05], [0.1, 0.052], [0.17, 0.064], [0.205, 0.058], [0.222, 0.03], [0.225, -0.1]], 32);
    const wellMat = new THREE.MeshBasicMaterial({ color: "#020202" });
    for (let i = 0; i < LANES; i++) {
      const c = color(FRETS[i]), g = new THREE.Group();
      const rim = new THREE.MeshStandardMaterial({ color: "#a8a29a", metalness: 1, roughness: 0.2, emissive: c, emissiveIntensity: 0 });
      this.rims.push(rim);
      const ring = new THREE.MeshStandardMaterial({ color: c, metalness: 0.1, roughness: 0.35, emissive: c, emissiveIntensity: 0.3 });
      this.lights.push(ring);
      const piston = new THREE.Mesh(cap, new THREE.MeshStandardMaterial({ color: new THREE.Color("#161514").lerp(c, 0.12), metalness: 0.4, roughness: 0.3, emissive: c, emissiveIntensity: 0 }));
      this.pistons.push(piston);
      const hole = new THREE.Mesh(well, wellMat);
      hole.position.y = 0.012;
      g.add(new THREE.Mesh(collar, rim), new THREE.Mesh(ringGeo, ring), hole, piston);
      g.position.set(laneX(i, lefty), 0.01, 0);
      this.group.add(g);
    }
  }

  /** A note was played on this fret. */
  strike(lane: number, force: number): void {
    this.flash[lane] = Math.max(this.flash[lane], force);
    const at = this.lefty ? LANES - 1 - lane : lane;
    this.ring[at] = Math.min(1.2, this.ring[at] + force);
    this.press[lane] = 1.25;
  }

  update(f: Frame): void {
    const u = this.board.uniforms, k = (r: number) => Math.exp(-f.dt * r);
    u.scroll.value = f.t * this.speed;
    u.time.value = this.strings.uniforms.time.value = f.t;
    u.star.value += ((f.starOn ? 1 : 0) - u.star.value) * (1 - k(5));
    u.pulse.value = f.kick;
    const fl = u.flash.value as Float32Array;
    for (let i = 0; i < LANES; i++) {
      const at = this.lefty ? LANES - 1 - i : i, down = f.held >> i & 1, on = f.holding >> i & 1;
      this.heldBy[at] += (down - this.heldBy[at]) * (1 - k(down ? 12 : 9)); // builds up while you hold: a run of quick taps must not flash the lanes
      this.flash[i] *= k(11);
      if (on) this.flash[i] = Math.max(this.flash[i], 0.42 + (this.calm ? 0 : 0.1 * Math.sin(f.t * 40)));
      fl[at] = this.flash[i];
      this.ring[at] = on ? Math.max(this.ring[at] * k(5), 0.5 + 0.5 * f.whammy) : this.ring[at] * k(5);
      this.press[i] += ((down ? -0.55 : 0) - this.press[i]) * (1 - k(down ? 40 : 18));
      const p = this.pistons[i], lit = this.calm ? 0.5 * this.heldBy[at] : down;
      p.position.y = 0.06 + this.press[i] * 0.11;
      p.material.emissiveIntensity = 0.55 * lit + 1.4 * this.flash[i];
      this.lights[i].emissiveIntensity = 0.32 + 1.1 * lit + 1.6 * this.flash[i];
      this.rims[i].emissiveIntensity = 0.12 * lit + 0.5 * this.flash[i];
    }
    const hot = f.starOn ? 2.6 : [0.35, 0.7, 1.1, 1.7][f.streakMult - 1] ?? 0.35;
    for (const r of this.rails) {
      r.emissive.lerp(f.starOn ? ICE_C : this.inkGlow, 1 - k(6));
      r.emissiveIntensity += (hot * (0.75 + 0.5 * u.pulse.value) - r.emissiveIntensity) * (1 - k(8));
    }
    // Fret wires roll towards the player with the beat.
    let n = 0;
    const first = Math.max(0, Math.floor(f.beat - 3));
    for (let b = first; n < 64; b++) {
      const z = -(beatToTime(this.map.beats, b) - f.t) * this.speed;
      if (z < -REACH) break;
      if (z > NEAR) continue;
      const bar = this.isBar[b] === 1;
      this.m.makeScale(1, bar ? 1.5 : 0.7, bar ? 1.7 : 0.75).setPosition(0, 0.012, z);
      this.wires.setMatrixAt(n++, this.m);
    }
    this.wires.count = n;
    this.wires.instanceMatrix.needsUpdate = true;
  }
}
const ICE_C = color(ICE);
