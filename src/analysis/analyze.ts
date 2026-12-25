import { extractFeatures, type Features } from "./features.ts";
import { trackRhythm } from "./rhythm.ts";
import { findEvents } from "./events.ts";
import { findSections } from "./structure.ts";
import type { SongMap } from "../chart/types.ts";

export interface AnalyzeOptions {
  /** published tempo, when known: settles half-time and double-time ambiguity */
  bpm?: number;
  density?: number;
}

/** Mono audio in, a playable map of the song out. Pure, so it runs in a worker, in Node and in tests. */
export function analyze(x: Float32Array, sr: number, opts: AnalyzeOptions = {}, progress?: (p: number) => void): SongMap {
  const F = extractFeatures(x, sr, (p) => progress?.(p * 0.9));
  const map = mapFeatures(F, x.length / sr, opts);
  progress?.(1);
  return map;
}

export function mapFeatures(F: Features, duration: number, opts: AnalyzeOptions = {}): SongMap {
  const R = trackRhythm(F, opts.bpm);
  const { events, bars } = findEvents(F, R, { density: opts.density });
  return {
    duration,
    bpm: R.bpm,
    beats: Array.from(R.beats),
    bars: bars.map((b) => b.first),
    events,
    sections: findSections(F, R, bars, duration),
    levels: levels(F),
  };
}

function levels(F: Features): SongMap["levels"] {
  const step = 4, rate = F.fps / step, n = Math.floor(F.frames / step);
  const curve = (lo: number, hi: number) => {
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let f = i * step; f < (i + 1) * step; f++) for (let b = 0; b < F.nb; b++) {
        if (F.bandHz[b] >= lo && F.bandHz[b] < hi) { s += F.bands[f * F.nb + b]; c++; }
      }
      out[i] = s / Math.max(1, c);
    }
    const sorted = Float32Array.from(out).sort();
    const a = sorted[Math.floor(n * 0.08)], z = sorted[Math.floor(n * 0.97)];
    for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(1, (out[i] - a) / (z - a || 1)));
    return out;
  };
  return { rate, low: curve(0, 160), mid: curve(160, 2600), high: curve(5000, 20000) };
}
