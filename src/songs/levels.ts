/** Loudness by register over time, straight from the waveform, to drive the lights for house songs. */
import type { SongMap } from "../chart/types.ts";

export function loudness(parts: Float32Array[], sr: number): SongMap["levels"] {
  const rate = 25, step = Math.floor(sr / rate), n = Math.floor(parts[0].length / step);
  const low = new Float32Array(n), mid = new Float32Array(n), high = new Float32Array(n);
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sr), b = 1 - Math.exp((-2 * Math.PI * 2600) / sr);
  let l1 = 0, l2 = 0, m1 = 0;
  for (let i = 0; i < n; i++) {
    let el = 0, em = 0, eh = 0;
    for (let j = i * step; j < (i + 1) * step; j++) {
      let v = 0;
      for (const p of parts) v += p[j];
      l1 += (v - l1) * a; l2 += (l1 - l2) * a;
      m1 += (v - m1) * b;
      const h = v - m1, m = m1 - l2;
      el += l2 * l2; em += m * m; eh += h * h;
    }
    low[i] = Math.sqrt(el / step); mid[i] = Math.sqrt(em / step); high[i] = Math.sqrt(eh / step);
  }
  for (const c of [low, mid, high]) {
    const s = Float32Array.from(c).sort(), lo = s[Math.floor(n * 0.08)], hi = s[Math.floor(n * 0.97)];
    for (let i = 0; i < n; i++) c[i] = Math.max(0, Math.min(1, (c[i] - lo) / (hi - lo || 1)));
  }
  return { rate, low, mid, high };
}
