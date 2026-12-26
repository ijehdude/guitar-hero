/** How big the song feels at any moment, for the lights, the crowd and choosing what to preview. */
import type { SongMap } from "../chart/types.ts";

export class Mood {
  private readonly map: SongMap;
  private readonly wide: Float32Array;
  /** Beats between two pulses of the lights. More than three flashes a second can set off a seizure, so fast songs get every second beat. */
  readonly stride: number;
  private readonly punch: Float32Array;

  constructor(map: SongMap) {
    this.map = map;
    const { low, mid, high, rate } = map.levels, n = low.length, half = Math.max(1, Math.round(rate * 1.8));
    const sum = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + 0.36 * low[i] + 0.44 * mid[i] + 0.2 * high[i];
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - half), b = Math.min(n, i + half); w[i] = (sum[b] - sum[a]) / (b - a); }
    const sorted = Float32Array.from(w).sort(), lo = sorted[Math.floor(n * 0.12)] ?? 0, hi = sorted[Math.floor(n * 0.9)] ?? 1;
    // A song that never changes much should not flicker between extremes.
    const span = Math.max(hi - lo, 0.12);
    for (let i = 0; i < n; i++) w[i] = Math.max(0, Math.min(1, (w[i] - lo) / span));
    this.wide = w;
    this.stride = Math.max(1, Math.ceil(map.bpm / 145));
    // How hard the drum hits on each beat, settled in advance, so that a pulse only ever fades.
    this.punch = Float32Array.from(map.beats, (t) => { let m = 0; for (let i = Math.max(0, Math.round((t - 0.02) * rate)); i <= (t + 0.08) * rate && i < n; i++) m = Math.max(m, low[i]); return m; });
  }

  /** 1 as a heavy beat lands, then falling away until the next one. */
  kick(beat: number): number {
    const at = Math.floor(beat / this.stride) * this.stride;
    return Math.exp(-(beat - at) * 5) * (0.35 + 0.65 * (this.punch[at] ?? 0));
  }

  at(t: number): { low: number; mid: number; high: number; energy: number } {
    const { low, mid, high, rate } = this.map.levels, i = Math.floor(t * rate);
    if (i < 0 || i >= low.length) return { low: 0, mid: 0, high: 0, energy: i < 0 ? this.wide[0] ?? 0 : 0 };
    return { low: low[i], mid: mid[i], high: high[i], energy: this.wide[i] };
  }

  /** Start of the bar that opens the loudest stretch, for the preview. */
  highlight(): number {
    const { rate } = this.map.levels, len = Math.round(14 * rate);
    let best = 0, top = -1;
    for (const b of this.map.bars) {
      const t = this.map.beats[b], i = Math.round(t * rate);
      if (t > this.map.duration * 0.8 || i + len > this.wide.length) break;
      let e = 0;
      for (let k = i; k < i + len; k += 4) e += this.wide[k];
      // Prefer the step up into it, and a section that starts there.
      const before = this.wide[Math.max(0, i - Math.round(3 * rate))] ?? 0;
      const v = e / (len / 4) - 0.3 * before + (this.map.sections.some((s) => Math.abs(s.t - t) < 0.3) ? 0.25 : 0);
      if (v > top) { top = v; best = t; }
    }
    return best;
  }
}
