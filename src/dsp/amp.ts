/** Guitar amplifier: tighten, push the mids, clip twice, then a speaker cabinet. */
import { convolve } from "./fft.ts";
import { biquad, db, impulseFrom } from "./util.ts";

export interface AmpSettings {
  drive: number; // dB into the first stage
  tight: number; // Hz, low cut before the gain
  push: number; // dB of mid boost before the gain
  cab: "modern" | "vintage" | "lead" | "bass";
  level?: number;
}

const CABS: Record<AmpSettings["cab"], [number, number][]> = {
  modern: [[30, -40], [60, -13], [90, 1], [125, 5], [190, 4.5], [320, 1], [520, -2], [850, -3.5], [1300, -3], [2000, -1], [2900, 1.5], [3800, 0.5], [4700, -4], [5600, -11], [7000, -21], [9000, -33], [14000, -54], [22000, -70]],
  vintage: [[30, -40], [70, -11], [105, 2], [150, 5], [250, 4], [420, 1.5], [700, 0], [1100, -1.5], [1700, -1], [2400, 0.5], [3200, -0.5], [4200, -5], [5200, -12], [6800, -22], [9000, -35], [14000, -56], [22000, -70]],
  lead: [[30, -40], [90, -14], [160, -1], [280, 3], [500, 3], [900, 2], [1500, 1.5], [2300, 1.5], [3200, 0], [4300, -5], [5400, -13], [7000, -23], [9500, -37], [14000, -56], [22000, -70]],
  bass: [[20, -20], [40, -3], [65, 1.5], [100, 2], [180, 0], [350, -3], [700, 0], [1100, 2], [1900, 2.5], [2800, 0], [3800, -7], [5200, -18], [8000, -36], [14000, -56], [22000, -70]],
};
const cache = new Map<string, Float32Array>();

/**
 * Soft clipping x/sqrt(1+x^2), averaged exactly across each sample step. For this
 * curve the anti-aliased form reduces to one cheap, always-stable expression, which
 * keeps high-gain tones free of digital fizz without heavy oversampling.
 */
function clip(x: Float32Array, gain: number, bias: number): void {
  let p = bias, q = Math.sqrt(1 + p * p);
  const rest = bias / q;
  for (let i = 0; i < x.length; i++) {
    const v = x[i] * gain + bias, s = Math.sqrt(1 + v * v);
    x[i] = (v + p) / (s + q) - rest;
    p = v; q = s;
  }
}

function upsample2(x: Float32Array): Float32Array {
  const y = new Float32Array(x.length * 2);
  const n = x.length;
  for (let i = 0; i < n; i++) {
    y[2 * i] = x[i];
    const a = x[i - 2] ?? 0, b = x[i - 1] ?? 0, c = x[i], d = x[i + 1] ?? 0, e = x[i + 2] ?? 0, f = x[i + 3] ?? 0;
    y[2 * i + 1] = 0.6 * (c + d) - 0.117 * (b + e) + 0.017 * (a + f);
  }
  return y;
}

function downsample2(y: Float32Array): Float32Array {
  const n = y.length >> 1, x = new Float32Array(n), m = y.length;
  const at = (i: number) => (i >= 0 && i < m ? y[i] : 0);
  for (let i = 0; i < n; i++) {
    const j = 2 * i;
    x[i] = 0.5 * at(j) + 0.3 * (at(j - 1) + at(j + 1)) - 0.0585 * (at(j - 3) + at(j + 3)) + 0.0085 * (at(j - 5) + at(j + 5));
  }
  return x;
}

export function amplify(dry: Float32Array, sr: number, a: AmpSettings): Float32Array<ArrayBuffer> {
  const x = Float32Array.from(dry);
  biquad(x, sr, "hp", a.tight, 0.7);
  biquad(x, sr, "peak", 780, 0.6, a.push);
  biquad(x, sr, "lp", 7200, 0.7);
  const y = upsample2(x);
  clip(y, db(a.drive), 0.12);
  biquad(y, sr * 2, "hp", 60, 0.7);
  biquad(y, sr * 2, "lp", 9000, 0.6);
  clip(y, db(a.drive * 0.42), -0.18);
  const z = downsample2(y);
  biquad(z, sr, "hp", 55, 0.7);
  const key = `${a.cab}:${sr}`;
  let ir = cache.get(key);
  if (!ir) cache.set(key, (ir = impulseFrom(CABS[a.cab], sr, 1024, 2.2, 7)));
  const wet = convolve(z, ir).subarray(0, dry.length) as Float32Array<ArrayBuffer>;
  const g = a.level ?? 1;
  for (let i = 0; i < wet.length; i++) wet[i] *= g;
  return wet;
}
