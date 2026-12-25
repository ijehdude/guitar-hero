/** Slows music down without changing its pitch, by overlapping short pieces where they fit best (WSOLA). */
type F32 = Float32Array<ArrayBuffer>;

/** `speed` 0.5 gives twice the length. All channels are cut at the same places, so stems stay together. */
export function stretch(chs: F32[], speed: number): F32[] {
  const n = chs[0].length, W = 2048, H = W / 2, S = 480, D = 4;
  const frames = Math.floor(n / (H * speed)), out = chs.map(() => new Float32Array(frames * H + W));
  const win = new Float32Array(W);
  for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / W);
  const mono = new Float32Array(n);
  for (const c of chs) for (let i = 0; i < n; i++) mono[i] += c[i];
  const m = Math.floor(n / D), dec = new Float32Array(m);
  for (let i = 0; i < m; i++) { let s = 0; for (let k = 0; k < D; k++) s += mono[i * D + k]; dec[i] = s; }

  const match = (x: Float32Array, a: number, b: number, len: number): number => {
    let dot = 0, e = 1e-6;
    for (let i = 0; i < len; i++) { const v = x[b + i] ?? 0; dot += (x[a + i] ?? 0) * v; e += v * v; }
    return dot / Math.sqrt(e);
  };

  let from = 0;
  for (let f = 0; f < frames; f++) {
    const ideal = Math.round(f * H * speed);
    if (f === 0) from = 0;
    else {
      const want = from + H; // what would have followed the last piece untouched
      let best = 0, top = -Infinity;
      for (let d = -S; d <= S; d += D) { const c = match(dec, Math.floor(want / D), Math.floor((ideal + d) / D), H / D); if (c > top) { top = c; best = d; } }
      let fine = best;
      top = -Infinity;
      for (let d = best - D; d <= best + D; d++) { const c = match(mono, want, ideal + d, H); if (c > top) { top = c; fine = d; } }
      from = ideal + fine;
    }
    const at = f * H;
    for (let c = 0; c < chs.length; c++) { const x = chs[c], y = out[c]; for (let i = 0; i < W; i++) { const k = from + i; if (k >= 0 && k < n) y[at + i] += x[k] * win[i]; } }
  }
  return out;
}
