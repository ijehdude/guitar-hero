/** In-place radix-2 complex FFT with the first two stages folded into one radix-4 pass. */
export class FFT {
  readonly n: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly rev: Uint32Array;

  constructor(n: number) {
    if (n < 4 || (n & (n - 1)) !== 0) throw new Error(`FFT size must be a power of two >= 4, got ${n}`);
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  forward(re: Float64Array, im: Float64Array): void {
    const { n, cos, sin, rev } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const tr = re[i]; re[i] = re[j]; re[j] = tr;
        const ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (let i = 0; i < n; i += 4) {
      const r0 = re[i] + re[i + 1], i0 = im[i] + im[i + 1];
      const r1 = re[i] - re[i + 1], i1 = im[i] - im[i + 1];
      const r2 = re[i + 2] + re[i + 3], i2 = im[i + 2] + im[i + 3];
      const r3 = re[i + 2] - re[i + 3], i3 = im[i + 2] - im[i + 3];
      re[i] = r0 + r2; im[i] = i0 + i2;
      re[i + 2] = r0 - r2; im[i + 2] = i0 - i2;
      re[i + 1] = r1 + i3; im[i + 1] = i1 - r3;
      re[i + 3] = r1 - i3; im[i + 3] = i1 + r3;
    }
    for (let size = 8; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const a = start + k;
          const b = a + half;
          const wr = cos[t], wi = sin[t];
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  inverse(re: Float64Array, im: Float64Array): void {
    // Swapping real and imaginary parts turns a forward transform into an inverse one.
    this.forward(im, re);
    const k = 1 / this.n;
    for (let i = 0; i < this.n; i++) { re[i] *= k; im[i] *= k; }
  }
}

/** Real-input FFT: n samples in, n/2 + 1 bins out, at the cost of a half-size complex FFT. */
export class RealFFT {
  readonly n: number;
  readonly bins: number;
  private readonly half: FFT;
  private readonly zr: Float64Array;
  private readonly zi: Float64Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;

  constructor(n: number) {
    this.n = n;
    this.bins = n / 2 + 1;
    this.half = new FFT(n / 2);
    this.zr = new Float64Array(n / 2);
    this.zi = new Float64Array(n / 2);
    this.cos = new Float64Array(n / 2 + 1);
    this.sin = new Float64Array(n / 2 + 1);
    for (let k = 0; k <= n / 2; k++) {
      this.cos[k] = Math.cos((2 * Math.PI * k) / n);
      this.sin[k] = -Math.sin((2 * Math.PI * k) / n);
    }
  }

  /** Windowed power spectrum of x starting at `offset`; samples outside x read as silence. */
  power(x: Float32Array, offset: number, window: Float32Array, out: Float32Array): void {
    const { zr, zi, cos, sin } = this;
    const h = this.n / 2;
    const len = x.length;
    for (let i = 0; i < h; i++) {
      const a = offset + 2 * i;
      const b = a + 1;
      zr[i] = a >= 0 && a < len ? x[a] * window[2 * i] : 0;
      zi[i] = b >= 0 && b < len ? x[b] * window[2 * i + 1] : 0;
    }
    this.half.forward(zr, zi);
    for (let k = 0; k <= h; k++) {
      const a = k === h ? 0 : k;
      const b = k === 0 ? 0 : h - k;
      const er = 0.5 * (zr[a] + zr[b]), ei = 0.5 * (zi[a] - zi[b]);
      const or = 0.5 * (zi[a] + zi[b]), oi = -0.5 * (zr[a] - zr[b]);
      const re = er + or * cos[k] - oi * sin[k];
      const im = ei + or * sin[k] + oi * cos[k];
      out[k] = re * re + im * im;
    }
  }
}

export function hann(n: number): Float32Array {
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

/** Linear convolution of a long signal with a short kernel by overlap-add. */
export function convolve(x: Float32Array, h: Float32Array): Float32Array<ArrayBuffer> {
  let n = 4;
  while (n < h.length * 4) n <<= 1;
  const block = n - h.length + 1;
  const fft = new FFT(n);
  const hr = new Float64Array(n), hi = new Float64Array(n);
  hr.set(h);
  fft.forward(hr, hi);
  const out = new Float32Array(x.length + h.length - 1);
  const re = new Float64Array(n), im = new Float64Array(n);
  // Two real blocks ride in one complex transform, as its real and imaginary parts.
  for (let s = 0; s < x.length; s += 2 * block) {
    re.fill(0); im.fill(0);
    const e1 = Math.min(x.length, s + block);
    for (let i = s; i < e1; i++) re[i - s] = x[i];
    const e2 = Math.min(x.length, s + 2 * block);
    for (let i = s + block; i < e2; i++) im[i - s - block] = x[i];
    fft.forward(re, im);
    for (let k = 0; k < n; k++) {
      const r = re[k] * hr[k] - im[k] * hi[k];
      im[k] = re[k] * hi[k] + im[k] * hr[k];
      re[k] = r;
    }
    fft.inverse(re, im);
    for (let i = 0; i < n && s + i < out.length; i++) out[s + i] += re[i];
    for (let i = 0; i < n && s + block + i < out.length; i++) out[s + block + i] += im[i];
  }
  return out;
}
