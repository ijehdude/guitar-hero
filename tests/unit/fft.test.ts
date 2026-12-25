import { test } from "node:test";
import assert from "node:assert/strict";
import { FFT, RealFFT, convolve, hann } from "../../src/dsp/fft.ts";

function noise(n: number, seed = 1): Float32Array {
  const x = new Float32Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; x[i] = (s / 2147483647) * 2 - 1; }
  return x;
}

test("complex FFT matches a direct DFT", () => {
  const n = 64, x = noise(n), y = noise(n, 7);
  const re = Float64Array.from(x), im = Float64Array.from(y);
  new FFT(n).forward(re, im);
  for (let k = 0; k < n; k++) {
    let r = 0, i = 0;
    for (let t = 0; t < n; t++) {
      const a = (-2 * Math.PI * k * t) / n;
      r += x[t] * Math.cos(a) - y[t] * Math.sin(a);
      i += x[t] * Math.sin(a) + y[t] * Math.cos(a);
    }
    assert.ok(Math.abs(re[k] - r) < 1e-9 && Math.abs(im[k] - i) < 1e-9);
  }
});

test("inverse undoes forward", () => {
  const n = 1024, x = noise(n);
  const re = Float64Array.from(x), im = new Float64Array(n);
  const f = new FFT(n);
  f.forward(re, im);
  f.inverse(re, im);
  for (let i = 0; i < n; i++) assert.ok(Math.abs(re[i] - x[i]) < 1e-9);
});

test("real power spectrum matches the complex transform", () => {
  const n = 256, x = noise(n), w = hann(n);
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = x[i] * w[i];
  new FFT(n).forward(re, im);
  const p = new Float32Array(n / 2 + 1);
  new RealFFT(n).power(x, 0, w, p);
  for (let k = 0; k <= n / 2; k++) {
    const e = re[k] ** 2 + im[k] ** 2;
    assert.ok(Math.abs(p[k] - e) < 1e-3 * (1 + e), `bin ${k}: ${p[k]} vs ${e}`);
  }
});

test("overlap-add convolution matches the direct sum", () => {
  const x = noise(1000), h = noise(37, 5);
  const y = convolve(x, h);
  assert.equal(y.length, 1036);
  for (const i of [0, 5, 36, 400, 999, 1035]) {
    let s = 0;
    for (let k = 0; k < h.length; k++) if (i - k >= 0 && i - k < x.length) s += x[i - k] * h[k];
    assert.ok(Math.abs(y[i] - s) < 1e-4, `sample ${i}`);
  }
});
