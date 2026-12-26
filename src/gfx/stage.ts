/** The whole picture. Feed it a Frame, tell it what was hit, and it draws the show. */
import * as THREE from "three";
import { Pace } from "./pace.ts";
import type { Print } from "../library/catalog.ts";
import { hash } from "../library/catalog.ts";
import { plates } from "../art/motifs.ts";
import { BOARD_W, REACH, color, lightInk, laneX, LANES, type Frame, type Show, type StageOptions } from "./look.ts";
import { framing, solve } from "./camera.ts";
import { fretCount } from "../chart/types.ts";
import { Neck } from "./neck.ts";
import { Gems } from "./gems.ts";
import { Fire } from "./fire.ts";
import { Flare } from "./flare.ts";
import { Venue } from "./venue.ts";
import { Post } from "./post.ts";


export class Stage {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1, 0.1, 160);
  private readonly post: Post;
  private readonly neck: Neck;
  private readonly gems: Gems;
  private readonly fire: Fire;
  private readonly venue: Venue;
  private readonly rich: boolean;
  private readonly opts: StageOptions;
  private readonly touch: boolean;
  private readonly watch: ResizeObserver;
  private readonly home = new THREE.Vector3();
  private pitch = 0;
  private shake = 0;
  private nudge = 0;
  private clock = 0;
  private beat = 0;
  private readonly flare: Flare;
  private readonly pacer = new Pace();
  private maxRatio = 1;
  private sized = "";
  private lost = false;

  constructor(canvas: HTMLCanvasElement, print: Print, seedKey: string, show: Show, opts: StageOptions, touch: boolean) {
    this.canvas = canvas;
    this.opts = opts;
    this.touch = touch;
    this.flare = new Flare(show.stride);
    const small = Math.min(screen.width, screen.height) < 600;
    this.rich = opts.quality === "high" || (opts.quality === "auto" && !small);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", stencil: false });
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.setClearColor(0x020203, 1);
    this.maxRatio = opts.quality === "low" ? 1 : small ? 2 : 2;
    this.post = new Post(this.gl, opts.quality === "low" ? 0 : 4);
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onFound);

    const seed = hash(seedKey), art = this.artwork(print, seed);
    const inks: [THREE.Color, THREE.Color] = [lightInk(print.inks[0]), lightInk(print.inks[1])];
    this.scene.fog = new THREE.Fog(0x030303, REACH * 0.62, REACH * 1.32);
    this.scene.environment = this.studio();
    this.scene.environmentIntensity = 0.85;
    const key = new THREE.DirectionalLight("#fff3e0", 1.5);
    key.position.set(-3, 9, 5);
    const back = new THREE.DirectionalLight(inks[1], 1.1);
    back.position.set(2, 5, -14);
    this.scene.add(key, back);

    const speed = REACH / opts.travel;
    this.neck = new Neck(show.map, art, inks, speed, opts.lefty, opts.calm);
    this.gems = new Gems(show.chart.notes, show.state, speed, opts.lefty, opts.shapes, opts.calm);
    this.fire = new Fire(opts.lefty, opts.calm);
    this.venue = new Venue(art, inks, color(print.paper), seed, this.rich, opts.calm, show.stride);
    this.scene.add(this.venue.group, this.neck.group, this.gems.group, this.fire.group);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  /** The poster's two plates as one texture: red is the first ink, green the second. */
  private artwork(print: Print, seed: number): THREE.Texture {
    const n = 512, p = plates(print.motif, n, n, seed, 0.5, 0.46);
    const a = p.a.getContext("2d")!.getImageData(0, 0, n, n).data, b = p.b.getContext("2d")!.getImageData(0, 0, n, n).data;
    const d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const s = (y * n + x) * 4, t = ((n - 1 - y) * n + x) * 4; d[t] = a[s]; d[t + 1] = b[s]; d[t + 3] = 255; }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    return t;
  }

  /** Softboxes for the chrome to reflect. */
  private studio(): THREE.Texture {
    const s = new THREE.Scene(), card = (hex: string, k: number, w: number, h: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    };
    s.background = new THREE.Color(0.012, 0.011, 0.012);
    card("#fff2dc", 9, 7, 1.6, 0, 8, -4); card("#ffd9a6", 5, 2.5, 5, -9, 3.5, 1); card("#cfe4ff", 4, 2.5, 5, 9, 3.5, 1); card("#ffffff", 2.4, 10, 1, 0, 3, 9); card("#ffffff", 12, 1.2, 1.2, 2.5, 8, 3);
    const g = new THREE.PMREMGenerator(this.gl), t = g.fromScene(s, 0.03).texture;
    g.dispose();
    return t;
  }

  private readonly onLost = (e: Event) => { e.preventDefault(); this.lost = true; };
  private readonly onFound = () => { this.lost = false; this.sized = ""; this.resize(); };

  resize(): void {
    const box = (this.canvas.parentElement ?? this.canvas).getBoundingClientRect();
    const w = Math.max(1, Math.round(box.width)), h = Math.max(1, Math.round(box.height));
    // Never ask for more pixels than the eye or the GPU can use.
    const budget = this.opts.quality === "high" ? 5.2e6 : this.rich ? 3.7e6 : 2.6e6;
    const ratio = Math.min(this.maxRatio, window.devicePixelRatio || 1, Math.sqrt(budget / (w * h))) * this.pacer.scale;
    const key = `${w}x${h}@${ratio.toFixed(3)}`;
    if (key === this.sized) return;
    this.sized = key;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(w, h, false);
    this.post.resize(Math.max(2, Math.floor(w * ratio)), Math.max(2, Math.floor(h * ratio)));
    const aspect = w / h, shot = solve(aspect, framing(aspect, this.touch), REACH, BOARD_W);
    this.camera.fov = shot.fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.home.set(0, shot.y, shot.z);
    this.pitch = shot.pitch;
    this.rest();
    this.venue.fit(this.camera);
  }

  private rest(): void { this.camera.position.copy(this.home); this.camera.rotation.set(-this.pitch, 0, 0); this.camera.updateMatrixWorld(); }

  /** Where each button sits on screen, 0..1 from the left and top, for touch zones and HUD. */
  spots(): { x: number; y: number }[] {
    this.rest();
    return Array.from({ length: LANES }, (_, i) => { const p = new THREE.Vector3(laneX(i, this.opts.lefty), 0.1, 0).project(this.camera); return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 }; });
  }

  hit(frets: number, perfect: boolean, star: boolean): void {
    const chord = (frets & (frets - 1)) !== 0, full = this.flare.next(this.beat, this.clock), three = fretCount(frets) > 2;
    for (let l = 0; l < LANES; l++) if (frets >> l & 1) {
      this.neck.strike(l, this.opts.calm ? 0.2 : full ? (perfect ? 1 : 0.7) : 0.35);
      this.fire.burst(l, full ? (perfect ? 1.1 : 0.88) * (star ? 1.25 : 1) * (chord ? 1.08 : 1) : (star ? 0.4 : 0.5) * (three ? 0.8 : 1), star);
    }
    if (!this.opts.calm) this.nudge = Math.max(this.nudge, chord ? 1 : 0.5);
    this.venue.hit = Math.max(this.venue.hit, chord ? 0.9 : 0.4);
  }

  miss(): void { if (this.opts.shake) this.shake = Math.min(1, this.shake + 0.35); }
  starBurst(): void { if (this.opts.calm) return; this.post.wash = 0.55; this.post.punch = 5; this.nudge = 2.2; }

  render(f: Frame): void {
    if (this.lost) return;
    this.clock += f.dt;
    this.beat = f.beat;
    this.pace(f);
    const k = (r: number) => Math.exp(-f.dt * r);
    this.neck.update(f);
    this.fire.update(f, this.clock);
    this.venue.update(f, this.clock);

    this.shake *= k(9); this.nudge *= k(12);
    this.post.wash *= k(3.2); this.post.punch *= k(4);
    this.post.dim += ((f.paused ? 0.32 : 0.62 + 0.38 * Math.min(1, f.rock * 2.2)) - this.post.dim) * (1 - k(5));
    const calm = this.opts.shake ? 1 : 0, s = this.shake * 0.09;
    this.camera.position.set(this.home.x + Math.sin(this.clock * 71) * s, this.home.y - this.nudge * 0.02 * calm + Math.cos(this.clock * 83) * s, this.home.z + 0.03 * calm * Math.sin(this.clock * 0.4));
    this.camera.rotation.set(-this.pitch, 0, Math.sin(this.clock * 61) * s * 0.06);
    this.post.render(this.scene, this.camera, this.clock);
  }

  drawNotes(f: Frame, holdingNote: number): void { this.gems.update(f, holdingNote); }

  private pace(f: Frame): void {
    if (this.opts.quality !== "high" && !f.paused && f.dt > 0 && f.dt < 0.2 && this.pacer.feed(f.dt)) this.resize();
  }

  get quality(): { scale: number; size: string } { return { scale: this.pacer.scale, size: this.sized }; }

  private gone = false;
  dispose(): void {
    if (this.gone) return;
    this.gone = true;
    this.watch.disconnect();
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onFound);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const x of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) x.dispose();
    });
    this.scene.environment?.dispose();
    this.post.dispose();
    this.gl.dispose();
    this.gl.forceContextLoss();
  }
}
