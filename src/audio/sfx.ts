/** Every incidental sound, made from scratch the first time it is needed. */
import { audio, master } from "./context.ts";
import { biquad, rng } from "../dsp/util.ts";
import { pluckString } from "../dsp/strings.ts";

export type Sfx = "tick" | "pick" | "back" | "stick" | "clank" | "charge" | "star" | "tap" | "cheer" | "fail" | "stamp";

type Maker = (sr: number) => Float32Array<ArrayBuffer>;
const buf = (sr: number, s: number) => new Float32Array(Math.round(sr * s));
const noise = (x: Float32Array<ArrayBuffer>, seed: number) => { const r = rng(seed); for (let i = 0; i < x.length; i++) x[i] = r() * 2 - 1; return x; };
const shape = (x: Float32Array<ArrayBuffer>, sr: number, f: (t: number) => number) => { for (let i = 0; i < x.length; i++) x[i] *= f(i / sr); return x; };

const MAKE: Record<Sfx, Maker> = {
  tick: (sr) => { const x = buf(sr, 0.05); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t / 0.006) * 0.25; } return x; },
  pick: (sr) => { const x = buf(sr, 0.5); const r = rng(3); for (const m of [52, 59, 64]) pluckString(x, sr, { start: 0.002 + (m - 52) * 0.0012, end: 0.4, midi: m, vel: 0.9, mute: 0.25 }, { pick: 0.15, pickup: 0.12, bright: 0.85, sustain: 2 }, r); return x; },
  back: (sr) => { const x = buf(sr, 0.2); pluckString(x, sr, { start: 0.001, end: 0.12, midi: 45, vel: 0.7, mute: 0.9 }, { pick: 0.15, pickup: 0.1, bright: 0.6, sustain: 1 }, rng(4)); return x; },
  stick: (sr) => { const x = buf(sr, 0.12); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = (Math.sin(2 * Math.PI * 2350 * t) * 0.6 + Math.sin(2 * Math.PI * 3870 * t) * 0.3) * Math.exp(-t / 0.012) * 0.7; } return x; },
  clank: (sr) => { const x = noise(buf(sr, 0.14), 11); biquad(x, sr, "bp", 950, 1.4); shape(x, sr, (t) => Math.exp(-t / 0.02) * 0.9); pluckString(x, sr, { start: 0, end: 0.07, midi: 41, vel: 0.8, mute: 1 }, { pick: 0.1, pickup: 0.1, bright: 0.5, sustain: 1 }, rng(12)); return x; },
  tap: (sr) => { const x = noise(buf(sr, 0.04), 21); biquad(x, sr, "bp", 2600, 1.2); return shape(x, sr, (t) => Math.exp(-t / 0.005) * 0.6); },
  charge: (sr) => {
    const x = buf(sr, 0.7);
    [76, 81, 83, 88].forEach((m, k) => pluckString(x, sr, { start: 0.001 + k * 0.055, end: 0.6, midi: m, vel: 0.8, mute: 0 }, { pick: 0.2, pickup: 0.3, bright: 0.9, sustain: 2 }, rng(30 + k)));
    return shape(x, sr, () => 0.7);
  },
  star: (sr) => {
    const x = noise(buf(sr, 1.6), 41);
    let lp = 0;
    for (let i = 0; i < x.length; i++) { const t = i / sr, c = Math.min(0.9, ((300 + 7000 * Math.min(1, t / 0.35) ** 2) * 6.283) / sr); lp += (x[i] - lp) * c; x[i] = lp * 0.5 * Math.min(1, t / 0.3) * Math.exp(-Math.max(0, t - 0.3) / 0.3); }
    [40, 52, 59, 64].forEach((m, k) => pluckString(x, sr, { start: 0.28 + k * 0.004, end: 1.4, midi: m, vel: 1, mute: 0, vibrato: { depth: 0.3, rate: 6, delay: 0.2 } }, { pick: 0.12, pickup: 0.08, bright: 0.9, sustain: 5 }, rng(50 + k)));
    for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 2.2) * 0.55;
    return x;
  },
  cheer: (sr) => {
    // A room full of hands: thousands of small claps, a roar of voices, a few whistles.
    const x = buf(sr, 5), r = rng(60);
    const swell = (t: number) => Math.min(1, t / 0.35) * Math.exp(-Math.max(0, t - 1.6) / 1.5);
    const claps = Array.from({ length: 10 }, (_, k) => { const c = noise(buf(sr, 0.03), 70 + k); biquad(c, sr, "bp", 900 + 260 * k, 1.1); return shape(c, sr, (t) => Math.exp(-t / 0.0045)); });
    for (let k = 0; k < 2600; k++) { const at = Math.floor(r() * (x.length - 2000)), c = claps[Math.floor(r() * 10)], g = swell(at / sr) * (0.05 + 0.25 * r() ** 3); for (let i = 0; i < c.length; i++) x[at + i] += c[i] * g; }
    const roar = noise(buf(sr, 5), 90);
    for (const [f, g] of [[620, 1], [1150, 0.8], [2500, 0.35]]) { const v = Float32Array.from(roar); biquad(v, sr, "bp", f, 2.2); let e = 0.5; for (let i = 0; i < x.length; i++) { if (i % 900 === 0) e += (r() - e) * 0.4; x[i] += v[i] * g * 0.42 * swell(i / sr) * (0.6 + 0.8 * e); } }
    for (let k = 0; k < 4; k++) { const at = Math.floor((0.2 + r() * 1.6) * sr), d = 0.35 + r() * 0.4, f0 = 2100 + r() * 700; let ph = 0; for (let i = 0; i < d * sr; i++) { const u = i / (d * sr); ph += (2 * Math.PI * f0 * (1 + 0.22 * Math.sin(Math.PI * u))) / sr; x[at + i] += Math.sin(ph) * 0.022 * Math.sin(Math.PI * u); } }
    return x;
  },
  fail: (sr) => { const x = buf(sr, 1.2); [40, 41, 46].forEach((m, k) => pluckString(x, sr, { start: 0.001, end: 1, midi: m, vel: 1, mute: 0, moves: [{ at: 0.1, midi: m - 7, glide: 0.9, hit: 0 }] }, { pick: 0.12, pickup: 0.1, bright: 0.7, sustain: 3 }, rng(100 + k))); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 3) * 0.4; return x; },
  stamp: (sr) => { const x = noise(buf(sr, 0.22), 120); biquad(x, sr, "lp", 700, 0.8); for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = (x[i] * Math.exp(-t / 0.016) + Math.sin(2 * Math.PI * 74 * t) * Math.exp(-t / 0.05)) * 0.8; } return x; },
};

const ready = new Map<Sfx, AudioBuffer>();
function buffer(name: Sfx): AudioBuffer {
  let b = ready.get(name);
  if (!b) {
    const c = audio(), x = MAKE[name](c.sampleRate);
    b = c.createBuffer(1, x.length, c.sampleRate);
    b.copyToChannel(x, 0);
    ready.set(name, b);
  }
  return b;
}

/** Make the sounds a song will need before it starts, so none is built mid-solo. */
export function prepare(names: Sfx[]): void { for (const n of names) buffer(n); }

/** Returns the sound, for those who may have to stop it. */
export function play(name: Sfx, volume = 1, when = 0, pitch = 1): AudioScheduledSourceNode | null {
  const c = audio();
  if (c.state !== "running" || volume <= 0) return null;
  const s = c.createBufferSource(), g = c.createGain();
  s.buffer = buffer(name);
  s.playbackRate.value = pitch;
  g.gain.value = volume;
  s.connect(g).connect(master());
  s.start(when);
  return s;
}

/** One plucked string, for the wordmark on the title screen. */
const strings = new Map<number, AudioBuffer>();
export function pluck(midi: number, volume: number): void {
  const c = audio();
  if (c.state !== "running") return;
  let b = strings.get(midi);
  if (!b) {
    const x = buf(c.sampleRate, 2.4);
    pluckString(x, c.sampleRate, { start: 0.001, end: 2.3, midi, vel: 0.85, mute: 0 }, { pick: 0.18, pickup: 0.24, bright: 0.75, sustain: 4 }, rng(midi));
    b = c.createBuffer(1, x.length, c.sampleRate);
    b.copyToChannel(x, 0);
    strings.set(midi, b);
  }
  const s = c.createBufferSource(), g = c.createGain();
  s.buffer = b;
  g.gain.value = volume;
  s.connect(g).connect(master());
  s.start();
}
