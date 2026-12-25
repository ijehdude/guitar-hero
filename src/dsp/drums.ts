/** A drum kit built from modes and shaped noise. Each piece is rendered once per variation, then placed in time. */
import { type Stereo, addTo, biquad, compress, mixInto, reverb, rng, stereo, type Rand } from "./util.ts";

export type Piece = "kick" | "snare" | "ghost" | "hat" | "open" | "pedal" | "ride" | "bell" | "crash" | "crash2" | "tom1" | "tom2" | "tom3" | "clap";
export interface Hit { t: number; piece: Piece; vel: number }

export interface KitStyle { room: number; roomDecay: number; snareTune: number; kickTune: number }
const VARIATIONS = 3;

function noise(n: number, r: Rand): Float32Array { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r() * 2 - 1; return x; }

function mode(out: Float32Array, sr: number, f: number, t60: number, amp: number, drop = 0, dropT = 0.03, phase = 0): void {
  let ph = phase;
  const k = Math.log(1000) / t60;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    ph += (2 * Math.PI * f * (1 + drop * Math.exp(-t / dropT))) / sr;
    out[i] += Math.sin(ph) * amp * Math.exp(-k * t);
  }
}

function env(x: Float32Array, sr: number, f: (t: number) => number): Float32Array { for (let i = 0; i < x.length; i++) x[i] *= f(i / sr); return x; }
function plus(a: Float32Array, b: Float32Array, g: number): void { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) a[i] += b[i] * g; }
function squash(x: Float32Array, g: number): Float32Array { for (let i = 0; i < x.length; i++) { const v = x[i] * g; x[i] = v / Math.sqrt(1 + v * v); } return x; }

function kick(sr: number, r: Rand, tune: number): Float32Array {
  const x = new Float32Array(Math.round(sr * 0.42));
  mode(x, sr, 52 * tune, 0.42, 1, 2.1, 0.018);
  mode(x, sr, 98 * tune, 0.12, 0.28, 1.2, 0.012);
  const click = env(biquad(noise(Math.round(sr * 0.03), r), sr, "bp", 3400, 0.8), sr, (t) => Math.exp(-t / 0.0035));
  const knock = env(biquad(noise(Math.round(sr * 0.05), r), sr, "bp", 1200, 1), sr, (t) => Math.exp(-t / 0.007));
  plus(x, click, 1.5); plus(x, knock, 0.6);
  squash(x, 1.7);
  biquad(x, sr, "peak", 300, 1, -6);
  return biquad(x, sr, "peak", 62, 1.1, 3);
}

function snare(sr: number, r: Rand, tune: number, soft: boolean): Float32Array {
  const x = new Float32Array(Math.round(sr * 0.42));
  const j = 1 + (r() - 0.5) * 0.012;
  mode(x, sr, 188 * tune * j, 0.17, 0.75, 0.35, 0.012);
  mode(x, sr, 331 * tune * j, 0.11, 0.42, 0.2, 0.01);
  mode(x, sr, 468 * tune * j, 0.07, 0.2);
  const n = Math.round(sr * 0.4);
  const wires = biquad(biquad(noise(n, r), sr, "hp", 1700, 0.7), sr, "peak", 4600, 0.8, 5);
  env(wires, sr, (t) => (1 - Math.exp(-t / 0.0012)) * (0.72 * Math.exp(-t / 0.032) + 0.42 * Math.exp(-t / 0.095)));
  const crack = env(biquad(noise(Math.round(sr * 0.04), r), sr, "bp", 2100, 0.6), sr, (t) => Math.exp(-t / 0.005));
  plus(x, wires, soft ? 0.42 : 0.8); plus(x, crack, soft ? 0.3 : 1.35);
  squash(x, soft ? 0.9 : 1.6);
  return biquad(x, sr, "hp", 110, 0.7);
}

function tom(sr: number, r: Rand, f: number): Float32Array {
  const x = new Float32Array(Math.round(sr * 0.75));
  mode(x, sr, f, 0.62, 0.9, 0.42, 0.045);
  mode(x, sr, f * 1.59, 0.3, 0.34, 0.25, 0.03);
  mode(x, sr, f * 2.14, 0.2, 0.18);
  const hit = env(biquad(noise(Math.round(sr * 0.05), r), sr, "bp", 2300, 0.7), sr, (t) => Math.exp(-t / 0.006));
  plus(x, hit, 0.85);
  return biquad(squash(x, 1.4), sr, "peak", 420, 1, -5);
}

/** Cymbals are hundreds of unrelated partials: the high ones die first, the low ones linger. */
function cymbal(sr: number, r: Rand, o: { len: number; lo: number; hi: number; count: number; t60: number; tilt: number; swell: number; ping: number; hiss: number }): Stereo {
  const n = Math.round(sr * o.len);
  const out = stereo(n);
  for (let k = 0; k < o.count; k++) {
    const u = (k + r()) / o.count;
    const f = o.lo * Math.pow(o.hi / o.lo, u);
    if (f > sr * 0.46) continue;
    const t60 = o.t60 * Math.pow(o.lo / f, 0.42) * (0.6 + 0.8 * r()) + 0.12;
    const amp = Math.pow(f / 4000, o.tilt) * (0.4 + r()) / Math.sqrt(o.count);
    const pan = r();
    const w = (2 * Math.PI * f) / sr, c = 2 * Math.cos(w), dec = Math.pow(10, -3 / (t60 * sr));
    const ph = r() * 6.283;
    let s1 = Math.sin(ph - w), s2 = Math.sin(ph - 2 * w), g = amp;
    const L = out[0], R = out[1], gl = Math.cos((pan * Math.PI) / 2), gr = Math.sin((pan * Math.PI) / 2);
    const stop = Math.min(n, Math.round(t60 * sr * 1.1));
    for (let i = 0; i < stop; i++) { const s = c * s1 - s2; s2 = s1; s1 = s; const v = s * g; L[i] += v * gl; R[i] += v * gr; g *= dec; }
  }
  for (const ch of out) {
    const h = env(biquad(noise(n, r), sr, "hp", 6000, 0.6), sr, (t) => o.hiss * (Math.exp(-t / (o.t60 * 0.09)) + 0.18 * Math.exp(-t / (o.t60 * 0.28))));
    plus(ch, h, 0.5);
    if (o.ping) { const p = new Float32Array(n); mode(p, sr, 3150, 0.35, o.ping); mode(p, sr, 4870, 0.25, o.ping * 0.6); mode(p, sr, 830, 0.5, o.ping * 0.35); plus(ch, p, 1); }
    env(ch, sr, (t) => 1 - (1 - 0.35) * Math.exp(-t / o.swell));
    biquad(ch, sr, "hp", 330, 0.7);
    biquad(ch, sr, "highshelf", 10500, 0.7, -9);
  }
  return out;
}

export function renderDrums(hits: Hit[], seconds: number, sr: number, style: KitStyle): Stereo {
  const n = Math.ceil(seconds * sr);
  const r = rng(4242);
  const kit = new Map<string, Stereo>();
  const get = (p: Piece, v: number): Stereo => {
    const key = `${p}${v}`;
    let s = kit.get(key);
    if (s) return s;
    const mono = (x: Float32Array): Stereo => [x as Float32Array<ArrayBuffer>, x as Float32Array<ArrayBuffer>];
    switch (p) {
      case "kick": s = mono(kick(sr, r, style.kickTune)); break;
      case "snare": s = mono(snare(sr, r, style.snareTune, false)); break;
      case "ghost": s = mono(snare(sr, r, style.snareTune, true)); break;
      case "tom1": s = mono(tom(sr, r, 168)); break;
      case "tom2": s = mono(tom(sr, r, 122)); break;
      case "tom3": s = mono(tom(sr, r, 84)); break;
      case "hat": s = cymbal(sr, r, { len: 0.16, lo: 2600, hi: 15500, count: 70, t60: 0.085, tilt: 0.55, swell: 0.0004, ping: 0, hiss: 0.9 }); break;
      case "pedal": s = cymbal(sr, r, { len: 0.12, lo: 2200, hi: 12000, count: 50, t60: 0.06, tilt: 0.35, swell: 0.002, ping: 0, hiss: 0.6 }); break;
      case "open": s = cymbal(sr, r, { len: 0.7, lo: 2300, hi: 15500, count: 90, t60: 0.75, tilt: 0.45, swell: 0.0006, ping: 0, hiss: 0.8 }); break;
      case "ride": s = cymbal(sr, r, { len: 1.6, lo: 1500, hi: 13500, count: 110, t60: 1.7, tilt: 0.1, swell: 0.0006, ping: 0.2, hiss: 0.25 }); break;
      case "bell": s = cymbal(sr, r, { len: 1.6, lo: 1100, hi: 10000, count: 60, t60: 1.8, tilt: -0.1, swell: 0.0004, ping: 0.6, hiss: 0.15 }); break;
      case "crash": s = cymbal(sr, r, { len: 2.6, lo: 480, hi: 15500, count: 190, t60: 2.7, tilt: 0.15, swell: 0.006, ping: 0, hiss: 0.75 }); break;
      case "crash2": s = cymbal(sr, r, { len: 2.2, lo: 700, hi: 15800, count: 170, t60: 2.1, tilt: 0.25, swell: 0.004, ping: 0, hiss: 0.8 }); break;
      case "clap": {
        const c = new Float32Array(Math.round(sr * 0.25));
        for (const at of [0, 0.011, 0.021, 0.03]) addTo(c, env(biquad(noise(Math.round(sr * 0.2), r), sr, "bp", 1250, 0.9), sr, (t) => Math.exp(-t / (at === 0.03 ? 0.05 : 0.006))), Math.round(at * sr), 1.6);
        s = mono(c); break;
      }
    }
    kit.set(key, s);
    return s;
  };
  const MIX: Record<Piece, { g: number; pan: number; room: number }> = {
    kick: { g: 0.95, pan: 0, room: 0.1 }, snare: { g: 0.8, pan: 0.04, room: 0.6 }, ghost: { g: 0.34, pan: 0.04, room: 0.3 },
    hat: { g: 0.36, pan: 0.38, room: 0.12 }, pedal: { g: 0.25, pan: 0.38, room: 0.1 }, open: { g: 0.36, pan: 0.38, room: 0.2 },
    ride: { g: 0.5, pan: -0.42, room: 0.2 }, bell: { g: 0.5, pan: -0.42, room: 0.2 },
    crash: { g: 0.62, pan: -0.32, room: 0.35 }, crash2: { g: 0.58, pan: 0.5, room: 0.35 },
    tom1: { g: 0.78, pan: 0.3, room: 0.5 }, tom2: { g: 0.82, pan: -0.05, room: 0.5 }, tom3: { g: 0.9, pan: -0.38, room: 0.5 },
    clap: { g: 0.5, pan: 0, room: 0.6 },
  };
  const dry = stereo(n), send = stereo(n);
  let i = 0;
  for (const h of hits) {
    const s = get(h.piece, i++ % VARIATIONS), m = MIX[h.piece];
    const at = Math.round(h.t * sr), g = m.g * Math.pow(h.vel, 1.3);
    const gl = g * Math.min(1, 1 - m.pan), gr = g * Math.min(1, 1 + m.pan);
    addTo(dry[0], s[0], at, gl); addTo(dry[1], s[1], at, gr);
    addTo(send[0], s[0], at, gl * m.room); addTo(send[1], s[1], at, gr * m.room);
  }
  const room = reverb(send, sr, { decay: style.roomDecay, damp: 5200, pre: 0.006, size: 0.62 });
  mixInto(dry, room, style.room);
  for (const c of dry) { biquad(c, sr, "highshelf", 8500, 0.6, -5); biquad(c, sr, "lp", 15000, 0.6); }
  compress(dry, sr, { threshold: -13, ratio: 3, attack: 0.012, release: 0.09, makeup: 2.5 });
  return dry;
}
