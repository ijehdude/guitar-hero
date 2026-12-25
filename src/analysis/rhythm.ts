/**
 * Beat tracking that follows the band rather than a metronome.
 *
 * A tempogram gives the strength of every tempo over time; a Viterbi pass picks
 * the smoothest strong path through it; dynamic programming then places beats on
 * onsets at that local tempo; finally a sliding regression irons out jitter.
 */
import type { Features } from "./features.ts";

export interface Rhythm {
  /** beat times in seconds, covering the whole song */
  beats: Float64Array;
  /** indices into `beats` that start a bar */
  bars: Int32Array;
  bpm: number;
}

const BPM_LO = 56;
const BPM_HI = 220;

export function trackRhythm(F: Features, bpmHint?: number): Rhythm {
  const { fps, frames } = F;
  const odf = normalise(F.flux, fps);

  const tempi: number[] = [];
  for (let b = BPM_LO; b <= BPM_HI; b *= 1.0125) tempi.push(b);
  let path = tempoPath(odf, fps, tempi, bpmHint ? { bpm: bpmHint, width: 0.07, floor: -1.1 } : undefined);
  // When most of the song agrees on one tempo, let that settle the intro, the ending and the breakdowns.
  if (path.agreement > 0.55) {
    path = tempoPath(odf, fps, tempi, { bpm: path.median, width: 0.03, floor: -2.6 });
  }

  let beats = placeBeats(odf, fps, path.period);
  beats = regularise(beats, odf, fps);
  beats = extend(beats, frames / fps);
  const bars = findBars(F, beats);
  const mids: number[] = [];
  for (let i = 1; i < beats.length; i++) mids.push(beats[i] - beats[i - 1]);
  mids.sort((a, b) => a - b);
  return { beats, bars, bpm: 60 / (mids[mids.length >> 1] || 0.5) };
}

/** Subtract the local mean and divide by local spread, so quiet passages count as much as loud ones. */
function normalise(a: Float32Array, fps: number): Float32Array {
  const n = a.length;
  const r = Math.round(fps * 1.5);
  const s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { s1[i + 1] = s1[i] + a[i]; s2[i + 1] = s2[i] + a[i] * a[i]; }
  const global = Math.sqrt(s2[n] / n - (s1[n] / n) ** 2) || 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - r), hi = Math.min(n, i + r + 1), c = hi - lo;
    const m = (s1[hi] - s1[lo]) / c;
    const sd = Math.sqrt(Math.max(0, (s2[hi] - s2[lo]) / c - m * m));
    out[i] = Math.max(0, (a[i] - m) / (sd + 0.25 * global));
  }
  return out;
}

interface TempoPrior { bpm: number; width: number; floor: number }

function tempoPath(odf: Float32Array, fps: number, tempi: number[], hint?: TempoPrior): {
  period: Float32Array;
  median: number;
  /** share of the song within two percent of the median tempo */
  agreement: number;
} {
  const n = odf.length;
  const win = Math.round(fps * 9);
  const hop = Math.round(fps * 1.5);
  const steps = Math.max(1, Math.ceil(n / hop));
  const maxLag = Math.ceil(((60 * fps) / BPM_LO) * 4) + 2;
  const T = tempi.length;
  const obs = new Float32Array(steps * T);
  const ac = new Float32Array(maxLag + 2);
  const seg = new Float32Array(win);

  for (let s = 0; s < steps; s++) {
    const start = s * hop - (win >> 1);
    for (let i = 0; i < win; i++) {
      const j = start + i;
      seg[i] = j >= 0 && j < n ? odf[j] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win)) : 0;
    }
    let e = 1e-6;
    for (let i = 0; i < win; i++) e += seg[i] * seg[i];
    for (let l = 8; l <= maxLag; l++) {
      let v = 0;
      for (let i = l; i < win; i++) v += seg[i] * seg[i - l];
      ac[l] = (v / e) * (win / (win - l * 0.8));
    }
    const at = (lag: number) => {
      const i = Math.floor(lag), f = lag - i;
      return i + 1 <= maxLag ? ac[i] * (1 - f) + ac[i + 1] * f : 0;
    };
    let best = 1e-6;
    for (let t = 0; t < T; t++) {
      const p = (60 * fps) / tempi[t];
      // A true beat period repeats at 2, 3 and 4 beats, and usually divides into halves too.
      const v = at(p) + 0.7 * at(2 * p) + 0.35 * at(3 * p) + 0.5 * at(4 * p) + 0.35 * at(p / 2);
      obs[s * T + t] = v;
      if (v > best) best = v;
    }
    for (let t = 0; t < T; t++) obs[s * T + t] /= best;
  }

  const prior = tempi.map((b) => {
    const d = Math.log2(b / (hint?.bpm ?? 118)) / (hint?.width ?? 0.62);
    // A hinted prior is firm near the hint, but its floor still lets a song change gear.
    return Math.max(-0.5 * d * d, hint?.floor ?? -Infinity);
  });
  const score = new Float32Array(T), next = new Float32Array(T);
  const back = new Int16Array(steps * T);
  for (let t = 0; t < T; t++) score[t] = 2.4 * obs[t] + prior[t];
  const reach = 6;
  for (let s = 1; s < steps; s++) {
    let bi = 0;
    for (let t = 1; t < T; t++) if (score[t] > score[bi]) bi = t;
    const jump = score[bi] - 5.5; // an outright tempo change costs this much
    for (let t = 0; t < T; t++) {
      let bv = jump, bk = bi;
      for (let k = Math.max(0, t - reach); k <= Math.min(T - 1, t + reach); k++) {
        const v = score[k] - 0.16 * (k - t) * (k - t);
        if (v > bv) { bv = v; bk = k; }
      }
      next[t] = bv + 2.4 * obs[s * T + t] + 0.5 * prior[t];
      back[s * T + t] = bk;
    }
    score.set(next);
  }
  const states = new Int16Array(steps);
  let t = 0;
  for (let k = 1; k < T; k++) if (score[k] > score[t]) t = k;
  for (let s = steps - 1; s >= 0; s--) { states[s] = t; t = back[s * T + t]; }

  const period = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = Math.min(steps - 1, i / hop), a = Math.floor(u), b = Math.min(steps - 1, a + 1), f = u - a;
    const pa = (60 * fps) / tempi[states[a]], pb = (60 * fps) / tempi[states[b]];
    period[i] = Math.abs(pa / pb - 1) > 0.12 ? (f < 0.5 ? pa : pb) : pa * (1 - f) + pb * f;
  }
  const sorted = Array.from(states, (k) => tempi[k]).sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  const agreement = sorted.filter((b) => Math.abs(b / median - 1) < 0.02).length / sorted.length;
  return { period, median, agreement };
}

/** Ellis-style dynamic programming, with the target period allowed to vary along the song. */
function placeBeats(odf: Float32Array, fps: number, period: Float32Array): Float64Array {
  const n = odf.length;
  const smooth = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    smooth[i] = 0.5 * odf[i] + 0.25 * ((odf[i - 1] ?? 0) + (odf[i + 1] ?? 0));
  }
  const cum = new Float32Array(n);
  const prev = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const p = period[i];
    const lo = Math.max(0, i - Math.round(p * 1.45)), hi = i - Math.round(p * 0.7);
    let bv = 0, bk = -1;
    for (let k = lo; k <= hi; k++) {
      const d = Math.log((i - k) / p);
      const v = cum[k] - 130 * d * d;
      if (v > bv) { bv = v; bk = k; }
    }
    cum[i] = smooth[i] + bv;
    prev[i] = bk;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - Math.round(period[n - 1] * 1.5)); i < n; i++) if (cum[i] > cum[end]) end = i;
  const out: number[] = [];
  for (let i = end; i >= 0; i = prev[i]) {
    const a = smooth[i - 1] ?? 0, b = smooth[i], c = smooth[i + 1] ?? 0;
    const den = a - 2 * b + c;
    out.push((i + (den < -1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0)) / fps);
    if (prev[i] < 0) break;
  }
  return Float64Array.from(out.reverse());
}

/**
 * Replace each beat by a weighted straight-line fit through its neighbours. Drummers
 * drift over bars, not between adjacent beats, so this removes detector jitter while
 * keeping genuine push and pull.
 */
function regularise(beats: Float64Array, odf: Float32Array, fps: number): Float64Array {
  const n = beats.length;
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const c = Math.round(beats[i] * fps);
    let m = 0;
    for (let k = c - 2; k <= c + 2; k++) m = Math.max(m, odf[k] ?? 0);
    w[i] = 0.08 + Math.min(3, m);
  }
  let cur = beats;
  for (const R of [6, 5]) {
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let k = Math.max(0, i - R); k <= Math.min(n - 1, i + R); k++) {
        // Do not average across a tempo change.
        if (k !== i) {
          const step = (cur[k] - cur[i]) / (k - i);
          const here = i + 1 < n ? cur[i + 1] - cur[i] : cur[i] - cur[i - 1];
          if (Math.abs(step / here - 1) > 0.16) continue;
        }
        const d = k - i, g = w[k] * Math.exp(-0.5 * (d / (R * 0.55)) ** 2);
        sw += g; sx += g * d; sy += g * beats[k]; sxx += g * d * d; sxy += g * d * beats[k];
      }
      const den = sw * sxx - sx * sx;
      const y = den > 1e-9 ? (sxx * sy - sx * sxy) / den : beats[i];
      out[i] = Math.abs(y - beats[i]) < 0.06 ? y : beats[i];
    }
    for (let i = 1; i < n; i++) if (out[i] <= out[i - 1] + 0.1) out[i] = beats[i];
    cur = out;
  }
  return cur;
}

/** Carry the grid out to both ends of the file, never before zero, so frame lookups stay in range. */
function extend(beats: Float64Array, duration: number): Float64Array {
  if (beats.length < 3) {
    const out: number[] = [];
    for (let t = 0; t < duration + 1; t += 0.5) out.push(t);
    return Float64Array.from(out);
  }
  const head: number[] = [], tail: number[] = [];
  const k = Math.min(8, beats.length - 1);
  const p0 = (beats[k] - beats[0]) / k;
  for (let t = beats[0] - p0; t >= 0; t -= p0) head.push(t);
  const n = beats.length - 1;
  const p1 = (beats[n] - beats[n - k]) / k;
  for (let t = beats[n] + p1; t < duration + p1; t += p1) tail.push(t);
  return Float64Array.from([...head.reverse(), ...beats, ...tail]);
}

/** Which beat is "one": chords change there, the kick lands there, and the snare answers on two and four. */
function findBars(F: Features, beats: Float64Array): Int32Array {
  const n = beats.length;
  const { fps, pitch } = F;
  const kick = new Float64Array(n), snare = new Float64Array(n), change = new Float64Array(n);
  const chroma: Float64Array[] = [];
  const peak = (a: Float32Array, t: number) => {
    const c = Math.round(t * fps);
    let m = 0;
    for (let k = c - 3; k <= c + 4; k++) m = Math.max(m, a[k] ?? 0);
    return m;
  };
  for (let i = 0; i < n; i++) {
    kick[i] = peak(F.fluxLow, beats[i]);
    snare[i] = peak(F.fluxHigh, beats[i]) + 0.5 * peak(F.fluxMid, beats[i]);
    const a = Math.max(0, Math.round((beats[i] + 0.04) * pitch.fps));
    const b = Math.min(pitch.frames, Math.round(((beats[i + 1] ?? beats[i] + 0.5) + 0.02) * pitch.fps));
    const v = new Float64Array(12);
    for (let f = a; f < b; f++) for (let c = 0; c < 12; c++) v[c] += pitch.chroma[f * 12 + c];
    let e = 1e-9;
    for (const c of v) e += c * c;
    e = Math.sqrt(e);
    for (let c = 0; c < 12; c++) v[c] /= e;
    chroma.push(v);
  }
  for (let i = 0; i < n; i++) {
    // Compare the two beats either side, so one passing note does not look like a chord change.
    let d = 0;
    for (let c = 0; c < 12; c++) {
      const before = (chroma[i - 1]?.[c] ?? 0) + (chroma[i - 2]?.[c] ?? 0);
      const after = chroma[i][c] + (chroma[i + 1]?.[c] ?? 0);
      d += Math.abs(after - before);
    }
    change[i] = d;
  }
  const z = (a: Float64Array) => {
    let m = 0, s = 0;
    for (const v of a) m += v;
    m /= n;
    for (const v of a) s += (v - m) ** 2;
    s = Math.sqrt(s / n) || 1;
    return a.map((v) => Math.max(-2, Math.min(2.5, (v - m) / s)));
  };
  const K = z(kick), S = z(snare), C = z(change);

  const score = [0, 0, 0, 0];
  const back = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const emit = (ph: number) => {
      if (ph === 0) return 1.0 * C[i] + 0.55 * K[i] - 0.3 * S[i];
      if (ph === 2) return 0.25 * C[i] + 0.3 * K[i] - 0.3 * S[i];
      return 0.45 * S[i] - 0.45 * C[i] - 0.3 * K[i];
    };
    const next = [0, 0, 0, 0];
    let bestPh = 0;
    for (let p = 1; p < 4; p++) if (score[p] > score[bestPh]) bestPh = p;
    for (let p = 0; p < 4; p++) {
      const from = (p + 3) & 3;
      const slip = score[bestPh] - 16; // a dropped or added beat has to be well supported
      const stay = score[from];
      next[p] = Math.max(stay, slip) + emit(p);
      back[i * 4 + p] = stay >= slip ? from : bestPh;
    }
    for (let p = 0; p < 4; p++) score[p] = next[p];
  }
  let p = 0;
  for (let k = 1; k < 4; k++) if (score[k] > score[p]) p = k;
  const bars: number[] = [];
  for (let i = n - 1; i >= 0; i--) { if (p === 0) bars.push(i); p = back[i * 4 + p]; }
  return Int32Array.from(bars.reverse());
}
