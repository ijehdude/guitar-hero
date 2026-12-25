/** Light that spills: a multi-scale bloom, then film response, vignette and grain. */
import * as THREE from "three";

const VERT = /* glsl */ `varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */ `
varying vec2 v; uniform sampler2D src; uniform vec2 px; uniform float first;
vec3 s(vec2 o) { return min(texture2D(src, v + o * px).rgb, vec3(24.0)); }
void main() {
  // 13 taps in overlapping boxes: no shimmer from single bright pixels
  vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2)), d = s(vec2(-2, 0)), e = s(vec2(0)), f = s(vec2(2, 0));
  vec3 g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2)), j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1));
  vec3 o = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  if (first > 0.5) { float y = max(o.r, max(o.g, o.b)); o *= smoothstep(0.75, 2.2, y); }
  gl_FragColor = vec4(o, 1.0);
}`;

const UP = /* glsl */ `
varying vec2 v; uniform sampler2D src; uniform vec2 px; uniform float gain;
void main() {
  vec3 o = texture2D(src, v).rgb * 4.0;
  o += (texture2D(src, v + vec2(px.x, 0)).rgb + texture2D(src, v - vec2(px.x, 0)).rgb + texture2D(src, v + vec2(0, px.y)).rgb + texture2D(src, v - vec2(0, px.y)).rgb) * 2.0;
  o += texture2D(src, v + px).rgb + texture2D(src, v - px).rgb + texture2D(src, v + vec2(px.x, -px.y)).rgb + texture2D(src, v + vec2(-px.x, px.y)).rgb;
  gl_FragColor = vec4(o / 16.0 * gain, 1.0);
}`;

const FINAL = /* glsl */ `
varying vec2 v; uniform sampler2D src, bloom; uniform float time, punch, dim, aspect, wash; uniform vec3 tint;
vec3 film(vec3 x) { x *= 0.82; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
void main() {
  vec2 c = v - 0.5;
  float r = dot(c, c);
  vec2 split = c * r * punch * 0.05;
  vec3 o = vec3(texture2D(src, v - split).r, texture2D(src, v).g, texture2D(src, v + split).b);
  o += texture2D(bloom, v).rgb;
  o += tint * wash * (0.35 + r);
  o *= 1.0 - 0.75 * smoothstep(0.12, 0.62, r * (0.8 + 0.2 * aspect));
  o = film(o * dim);
  o = pow(o, vec3(1.0 / 2.2));
  o += (rnd(gl_FragCoord.xy) - 0.5) * 0.022;
  gl_FragColor = vec4(o, 1.0);
}`;

export class Post {
  punch = 0;
  dim = 1;
  wash = 0;
  readonly tint = new THREE.Color("#7fe8ff");
  private readonly gl: THREE.WebGLRenderer;
  private scene: THREE.WebGLRenderTarget;
  private chain: THREE.WebGLRenderTarget[] = [];
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly down: THREE.ShaderMaterial;
  private readonly up: THREE.ShaderMaterial;
  private readonly final: THREE.ShaderMaterial;
  private levels = 5;

  constructor(gl: THREE.WebGLRenderer, samples: number) {
    this.gl = gl;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending });
    this.down = mat(DOWN, { src: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = mat(UP, { src: { value: null }, px: { value: new THREE.Vector2() }, gain: { value: 1 } }, THREE.AdditiveBlending);
    this.final = mat(FINAL, { src: { value: null }, bloom: { value: null }, time: { value: 0 }, punch: { value: 0 }, dim: { value: 1 }, aspect: { value: 1 }, wash: { value: 0 }, tint: { value: this.tint } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.down);
    this.quad.frustumCulled = false;
  }

  resize(w: number, h: number): void {
    this.scene.setSize(w, h);
    for (const t of this.chain) t.dispose();
    this.chain = [];
    let x = w, y = h;
    for (let i = 0; i < 6 && Math.min(x, y) > 12; i++) {
      x = Math.max(1, x >> 1); y = Math.max(1, y >> 1);
      this.chain.push(new THREE.WebGLRenderTarget(x, y, { type: THREE.HalfFloatType, depthBuffer: false }));
    }
    this.levels = this.chain.length;
    this.final.uniforms.aspect.value = w / h;
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number): void {
    const { gl, quad, down, up, final, chain } = this;
    gl.autoClear = true;
    gl.setRenderTarget(this.scene);
    gl.render(scene, camera);

    let from: THREE.WebGLRenderTarget = this.scene;
    quad.material = down;
    for (let i = 0; i < this.levels; i++) {
      down.uniforms.src.value = from.texture;
      down.uniforms.px.value.set(1 / from.width, 1 / from.height);
      down.uniforms.first.value = i === 0 ? 1 : 0;
      gl.setRenderTarget(chain[i]);
      gl.render(quad, this.cam);
      from = chain[i];
    }
    quad.material = up;
    gl.autoClear = false;
    for (let i = this.levels - 1; i > 0; i--) {
      up.uniforms.src.value = chain[i].texture;
      up.uniforms.px.value.set(1 / chain[i].width, 1 / chain[i].height);
      up.uniforms.gain.value = 0.78;
      gl.setRenderTarget(chain[i - 1]);
      gl.render(quad, this.cam);
    }
    gl.autoClear = true;
    quad.material = final;
    const u = final.uniforms;
    u.src.value = this.scene.texture;
    u.bloom.value = chain[0].texture;
    u.time.value = time % 10;
    u.punch.value = this.punch;
    u.dim.value = this.dim;
    u.wash.value = this.wash;
    gl.setRenderTarget(null);
    gl.render(quad, this.cam);
  }

  dispose(): void {
    this.scene.dispose();
    for (const t of this.chain) t.dispose();
    this.down.dispose(); this.up.dispose(); this.final.dispose();
    this.quad.geometry.dispose();
  }
}
