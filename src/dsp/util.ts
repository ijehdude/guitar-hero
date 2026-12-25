/** Small, deterministic building blocks shared by the instruments. */
import { FFT } from "./fft.ts";

export type Rand = () => number;

export function rng(seed: number): Rand {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
export const db = (d: number): number => Math.pow(10, d / 20);

export type Stereo = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
export const stereo = (n: number): Stereo => [new Float32Array(n), new Float32Array(n)];

/** RBJ biquad, processed in place. */
export function biquad(
  x: Float32Array, sr: number,
  type: "lp" | "hp" | "bp" | "peak" | "lowshelf" | "highshelf",
  f: number, q = Math.SQRT1_2, gainDb = 0,
): Float32Array {
  const w = (2 * Math.PI * Math.min(f, sr * 0.49)) / sr;
  const cs = Math.cos(w), sn = Math.sin(w), al = sn / (2 * q), A = Math.pow(10, gainDb / 40);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  if (type === "lp") { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === "hp") { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === "bp") { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al; }
  else if (type === "peak") { b0 = 1 + al * A; b1 = -2 * cs; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cs; a2 = 1 - al / A; }
  else {
    const s = 2 * Math.sqrt(A) * al, hi = type === "highshelf" ? -1 : 1;
    b0 = A * (A + 1 - hi * (A - 1) * cs + s);
    b1 = hi * 2 * A * (A - 1 - hi * (A + 1) * cs);
    b2 = A * (A + 1 - hi * (A - 1) * cs - s);
    a0 = A + 1 + hi * (A - 1) * cs + s;
    a1 = -hi * 2 * (A - 1 + hi * (A + 1) * cs);
    a2 = A + 1 + hi * (A - 1) * cs - s;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = b0 * v + z1;
    z1 = b1 * v - a1 * y + z2;
    z2 = b2 * v - a2 * y;
    x[i] = y;
  }
  return x;
}

/**
 * A minimum-phase impulse response with a given magnitude curve, built through
 * the cepstrum. This is how the speaker cabinets are made.
 */
export function impulseFrom(curve: [hz: number, dB: number][], sr: number, taps = 1024, ripple = 0, seed = 1): Float32Array {
  const n = taps * 4;
  const re = new Float64Array(n), im = new Float64Array(n);
  const r = rng(seed);
  const bumps = Array.from({ length: 14 }, () => ({ f: 200 * Math.pow(35, r()), w: 0.06 + 0.1 * r(), g: (r() * 2 - 1) * ripple }));
  for (let k = 0; k <= n / 2; k++) {
    const f = Math.max(10, (k * sr) / n);
    let i = 0;
    while (i < curve.length - 2 && f > curve[i + 1][0]) i++;
    const [f0, g0] = curve[i], [f1, g1] = curve[i + 1];
    const u = Math.max(0, Math.min(1, Math.log(f / f0) / Math.log(f1 / f0)));
    let g = g0 + (g1 - g0) * u * u * (3 - 2 * u);
    for (const b of bumps) g += b.g * Math.exp(-0.5 * (Math.log2(f / b.f) / b.w) ** 2);
    re[k] = re[(n - k) % n] = Math.log(Math.max(1e-6, db(g)));
  }
  const fft = new FFT(n);
  fft.inverse(re, im);
  for (let i = 1; i < n / 2; i++) { re[i] *= 2; im[i] *= 2; }
  for (let i = n / 2 + 1; i < n; i++) { re[i] = 0; im[i] = 0; }
  fft.forward(re, im);
  for (let k = 0; k < n; k++) {
    const e = Math.exp(re[k]), a = im[k];
    re[k] = e * Math.cos(a); im[k] = e * Math.sin(a);
  }
  fft.inverse(re, im);
  const out = new Float32Array(taps);
  for (let i = 0; i < taps; i++) out[i] = re[i] * (i < taps * 0.75 ? 1 : 0.5 + 0.5 * Math.cos((Math.PI * (i - taps * 0.75)) / (taps * 0.25)));
  return out;
}

export interface CompressorOptions { threshold: number; ratio: number; attack: number; release: number; makeup?: number }

/** Feed-forward compressor whose detector hears every channel, so the stereo image holds still. */
export function compress(chs: Float32Array[], sr: number, o: CompressorOptions): void {
  const n = chs[0].length;
  const at = Math.exp(-1 / (sr * o.attack)), rt = Math.exp(-1 / (sr * o.release));
  const slope = 1 - 1 / o.ratio, mk = db(o.makeup ?? 0), B = 16;
  let env = 0, g = mk;
  for (let i = 0; i < n; i += B) {
    const e = Math.min(n, i + B);
    let pk = 0;
    for (const c of chs) for (let j = i; j < e; j++) { const a = Math.abs(c[j]); if (a > pk) pk = a; }
    const over = Math.max(0, 20 * Math.log10(pk + 1e-9) - o.threshold) * slope;
    const k = over > env ? at ** B : rt ** B;
    env = over + (env - over) * k;
    const target = mk * db(-env), step = (target - g) / (e - i);
    for (let j = i; j < e; j++) { g += step; for (const c of chs) c[j] *= g; }
  }
}

/** Eight-line feedback delay network with frequency-dependent decay. Returns the wet signal only. */
export function reverb(input: Stereo, sr: number, o: { decay: number; damp: number; pre?: number; size?: number }): Stereo {
  const n = input[0].length;
  const size = o.size ?? 1;
  const base = [1116, 1277, 1422, 1557, 1693, 1861, 2053, 2251].map((d) => Math.max(8, Math.round((d * size * sr) / 44100)));
  const lines = base.map((d) => new Float32Array(d));
  const g = base.map((d) => Math.pow(10, (-3 * d) / (sr * o.decay)));
  const damp = Math.exp((-2 * Math.PI * o.damp) / sr);
  const lp = new Float64Array(8), pos = new Int32Array(8), s = new Float64Array(8);
  const pre = Math.round((o.pre ?? 0.012) * sr);
  const out = stereo(n);
  let dcL = 0, dcR = 0;
  for (let i = 0; i < n; i++) {
    const j = i - pre;
    const l = j >= 0 ? input[0][j] : 0, r = j >= 0 ? input[1][j] : 0;
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const v = lines[k][pos[k]];
      lp[k] = v + (lp[k] - v) * damp;
      s[k] = lp[k] * g[k];
      sum += s[k];
    }
    sum *= 0.25;
    for (let k = 0; k < 8; k++) {
      lines[k][pos[k]] = s[k] - sum + (k & 1 ? r : l) * (k & 2 ? -0.5 : 0.5);
      if (++pos[k] === base[k]) pos[k] = 0;
    }
    const wl = s[0] - s[2] + s[4] - s[6], wr = s[1] - s[3] + s[5] - s[7];
    dcL += (wl - dcL) * 0.02; dcR += (wr - dcR) * 0.02; // roll off the rumble below ~150 Hz
    out[0][i] = wl - dcL; out[1][i] = wr - dcR;
  }
  return out;
}

export function addTo(dst: Float32Array, src: Float32Array, at: number, gain: number): void {
  const a = Math.max(0, -at), n = Math.min(src.length, dst.length - at);
  for (let i = a; i < n; i++) dst[at + i] += src[i] * gain;
}

export function mixInto(dst: Stereo, src: Stereo, gain: number): void {
  for (let c = 0; c < 2; c++) { const d = dst[c], s = src[c], n = Math.min(d.length, s.length); for (let i = 0; i < n; i++) d[i] += s[i] * gain; }
}
