/**
 * Turns mono audio into the time series the charter works from:
 *   - a log-spaced band spectrogram and its spectral flux (what changed, and when)
 *   - pitch salience per frame (which note is sounding), by harmonic summation
 */
import { RealFFT, hann } from "../dsp/fft.ts";

export const PITCH_LO = 38; // D2, a tone below the open low E string
export const PITCH_HI = 90; // F#6, around the 24th fret of the high E string
export const PITCH_RES = 3; // salience bins per semitone

export interface Features {
  fps: number;
  frames: number;
  nb: number;
  /** log-compressed band energies, frames x nb */
  bands: Float32Array;
  bandHz: Float32Array;
  /** half-wave rectified change per frame: everything, then split by register */
  flux: Float32Array;
  fluxLow: Float32Array;
  fluxMid: Float32Array;
  fluxHigh: Float32Array;
  /** flux of the sustained part only, which drum hits barely touch */
  fluxTone: Float32Array;
  /** flux of what is left once broadband hits are masked out: new pitches, not new noises */
  fluxHarm: Float32Array;
  /** linear loudness per frame */
  rms: Float32Array;
  pitch: PitchFeatures;
}

export interface PitchFeatures {
  fps: number;
  frames: number;
  np: number;
  salience: Float32Array; // frames x np
  chroma: Float32Array; // frames x 12
}

const N_ONSET = 1024;
const N_HARM = 2048;
const N_PITCH = 4096;

export function extractFeatures(x: Float32Array, sr: number, progress?: (p: number) => void): Features {
  const hop = Math.round(sr / 100);
  const fps = sr / hop;
  const frames = Math.max(1, Math.floor(x.length / hop) + 1);

  // --- log-spaced triangular bands, at least one bin wide
  const binHz = sr / N_ONSET;
  const centres: number[] = [];
  for (let f = 45; f < Math.min(10500, sr / 2 - binHz); f *= Math.pow(2, 1 / 12)) {
    const b = Math.round(f / binHz);
    if (!centres.length || b > centres[centres.length - 1]) centres.push(b);
  }
  const nb = centres.length - 2;
  const bandHz = new Float32Array(nb);
  for (let b = 0; b < nb; b++) bandHz[b] = centres[b + 1] * binHz;

  const fft = new RealFFT(N_ONSET);
  const win = hann(N_ONSET);
  const pow = new Float32Array(fft.bins);
  const bands = new Float32Array(frames * nb);
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    fft.power(x, f * hop - N_ONSET / 2, win, pow);
    let e = 0;
    for (let k = 1; k < fft.bins; k++) e += pow[k];
    rms[f] = Math.sqrt(e) / N_ONSET;
    for (let b = 0; b < nb; b++) {
      const lo = centres[b], mid = centres[b + 1], hi = centres[b + 2];
      let s = 0;
      for (let k = lo + 1; k <= mid; k++) s += Math.sqrt(pow[k]) * ((k - lo) / (mid - lo));
      for (let k = mid + 1; k < hi; k++) s += Math.sqrt(pow[k]) * ((hi - k) / (hi - mid));
      bands[f * nb + b] = Math.log10(1 + s);
    }
    if (progress && (f & 4095) === 0) progress((f / frames) * 0.35);
  }

  // Wide enough to swallow a drum hit, narrow enough to pass a 75 ms note.
  const tone = medianInTime(bands, frames, nb, 4);
  progress?.(0.45);

  const flux = new Float32Array(frames);
  const fluxLow = new Float32Array(frames);
  const fluxMid = new Float32Array(frames);
  const fluxHigh = new Float32Array(frames);
  const fluxTone = new Float32Array(frames);
  const lag = 2;
  for (let f = lag; f < frames; f++) {
    const cur = f * nb, prev = (f - lag) * nb;
    let all = 0, low = 0, mid = 0, high = 0, sus = 0;
    for (let b = 0; b < nb; b++) {
      // Comparing against the loudest neighbour a moment ago hides vibrato and slides.
      const p = Math.max(bands[prev + b], b > 0 ? bands[prev + b - 1] : 0, b < nb - 1 ? bands[prev + b + 1] : 0);
      const d = bands[cur + b] - p;
      if (d > 0) {
        all += d;
        const hz = bandHz[b];
        if (hz < 160) low += d;
        else if (hz < 2600) mid += d;
        else if (hz > 5000) high += d;
      }
      const q = Math.max(tone[prev + b], b > 0 ? tone[prev + b - 1] : 0, b < nb - 1 ? tone[prev + b + 1] : 0);
      const dt = tone[cur + b] - q;
      if (dt > 0 && bandHz[b] > 140 && bandHz[b] < 4200) sus += dt;
    }
    flux[f] = all; fluxLow[f] = low; fluxMid[f] = mid; fluxHigh[f] = high; fluxTone[f] = sus;
  }

  const fluxHarm = harmonicFlux(x, sr, hop, frames, (p) => progress?.(0.45 + p * 0.2));
  const pitch = pitchFeatures(x, sr, (p) => progress?.(0.65 + p * 0.35));
  return { fps, frames, nb, bands, bandHz, flux, fluxLow, fluxMid, fluxHigh, fluxTone, fluxHarm, rms, pitch };
}

/** Slide a sorted window: take one value out, put another in. */
function slide(a: Float32Array, from: number, w: number, gone: number, next: number): void {
  let i = from;
  const end = from + w - 1;
  while (i < end && a[i] !== gone) i++;
  if (next >= gone) while (i < end && a[i + 1] < next) { a[i] = a[i + 1]; i++; }
  else while (i > from && a[i - 1] > next) { a[i] = a[i - 1]; i--; }
  a[i] = next;
}

/**
 * Harmonic/percussive separation by median filtering (Fitzgerald): a held note is a
 * horizontal line in the spectrogram and a drum hit a vertical one, so a median along
 * time keeps the first and a median along frequency keeps the second. Runs frame by
 * frame, holding only a tenth of a second in memory.
 */
function harmonicFlux(x: Float32Array, sr: number, hop: number, frames: number, progress?: (p: number) => void): Float32Array {
  const RT = 5, RF = 10, WT = 2 * RT + 1, WF = 2 * RF + 1, LAG = 4;
  const fft = new RealFFT(N_HARM), win = hann(N_HARM), pow = new Float32Array(fft.bins);
  const bins = Math.min(fft.bins, Math.floor((4200 * N_HARM) / sr));
  const first = Math.ceil((75 * N_HARM) / sr);
  const ring = new Float32Array(WT * bins), sorted = new Float32Array(WT * bins);
  const soft = new Float32Array((LAG + 1) * bins), across = new Float32Array(WF);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames + RT; f++) {
    if (f < frames) fft.power(x, f * hop - N_HARM / 2, win, pow); else pow.fill(0);
    const w = f % WT;
    for (let b = 0; b < bins; b++) {
      const v = Math.sqrt(pow[b]);
      slide(sorted, b * WT, WT, ring[w * bins + b], v);
      ring[w * bins + b] = v;
    }
    const c = f - RT; // the frame whose window is now complete
    if (c < 0) continue;
    const row = (c % WT) * bins, cur = (c % (LAG + 1)) * bins, prev = ((c + 1) % (LAG + 1)) * bins;
    const at = (b: number) => ring[row + (b < 0 ? 0 : b >= bins ? bins - 1 : b)];
    for (let i = 0; i < WF; i++) across[i] = at(i - RF);
    across.sort();
    let sum = 0;
    for (let b = 0; b < bins; b++) {
      const h = sorted[b * WT + RT], p = across[RF];
      soft[cur + b] = Math.log10(1 + (h * h * h) / (h * h + p * p + 1e-12));
      slide(across, 0, WF, at(b - RF), at(b + RF + 1));
    }
    if (c >= LAG) for (let b = first; b < bins - 1; b++) {
      const d = soft[cur + b] - Math.max(soft[prev + b], soft[prev + b - 1], soft[prev + b + 1]);
      if (d > 0) sum += d;
    }
    // The median answers late by about half its window; book the rise where it began.
    out[Math.max(0, c - 3)] = sum;
    if (progress && (f & 4095) === 0) progress(f / frames);
  }
  return out;
}

/** Running median along time for each band (window 2r+1), keeping a sorted window as it slides. */
function medianInTime(a: Float32Array, frames: number, nb: number, r: number): Float32Array {
  const w = 2 * r + 1;
  const out = new Float32Array(a.length);
  const sorted = new Float32Array(w);
  for (let b = 0; b < nb; b++) {
    const at = (f: number) => a[Math.min(frames - 1, Math.max(0, f)) * nb + b];
    for (let i = 0; i < w; i++) sorted[i] = at(i - r);
    sorted.sort();
    for (let f = 0; f < frames; f++) {
      out[f * nb + b] = sorted[r];
      slide(sorted, 0, w, at(f - r), at(f + r + 1));
    }
  }
  return out;
}

function pitchFeatures(x: Float32Array, sr: number, progress?: (p: number) => void): PitchFeatures {
  const hop = Math.round(sr / 50);
  const fps = sr / hop;
  const frames = Math.max(1, Math.floor(x.length / hop) + 1);
  const np = (PITCH_HI - PITCH_LO) * PITCH_RES + 1;
  const salience = new Float32Array(frames * np);
  const chroma = new Float32Array(frames * 12);
  const fft = new RealFFT(N_PITCH);
  const win = hann(N_PITCH);
  const pow = new Float32Array(fft.bins);
  const binHz = sr / N_PITCH;
  const kLo = Math.max(2, Math.floor(70 / binHz));
  const kHi = Math.min(fft.bins - 2, Math.ceil(4800 / binHz));

  // A bass-shy weighting so the predominant pitch is a guitar or a voice, not the bass line.
  const weight = new Float32Array(fft.bins);
  for (let k = 1; k < fft.bins; k++) {
    const f = k * binHz;
    const hp = 1 / (1 + Math.pow(170 / f, 3));
    const lp = 1 / (1 + Math.pow(f / 3600, 4));
    weight[k] = hp * lp;
  }
  const H = 8;
  const decay = new Float32Array(H + 1);
  for (let h = 1; h <= H; h++) decay[h] = Math.pow(0.82, h - 1);

  for (let f = 0; f < frames; f++) {
    fft.power(x, f * hop - N_PITCH / 2, win, pow);
    let peak = 0;
    for (let k = kLo; k <= kHi; k++) { pow[k] *= weight[k] * weight[k]; if (pow[k] > peak) peak = pow[k]; }
    if (peak > 1e-3) {
      const floor = peak * 3e-5;
      const row = f * np, crow = f * 12;
      for (let k = kLo + 1; k < kHi; k++) {
        const p = pow[k];
        if (p < floor || p <= pow[k - 1] || p < pow[k + 1]) continue;
        const la = Math.log(pow[k - 1] + 1e-12), lb = Math.log(p + 1e-12), lc = Math.log(pow[k + 1] + 1e-12);
        const hz = (k + (0.5 * (la - lc)) / (la - 2 * lb + lc)) * binHz;
        const mag = Math.pow(p, 0.36); // compressed, so one loud partial cannot dominate
        const midi = 69 + 12 * Math.log2(hz / 440);
        const pc = ((Math.round(midi) % 12) + 12) % 12;
        if (hz < 2200) chroma[crow + pc] += mag;
        for (let h = 1; h <= H; h++) {
          const b = (midi - 12 * Math.log2(h) - PITCH_LO) * PITCH_RES;
          if (b < -1) break;
          if (b > np) continue;
          const c = Math.round(b);
          for (let j = c - 1; j <= c + 1; j++) {
            if (j < 0 || j >= np) continue;
            const d = Math.abs(j - b);
            if (d < 1.5) salience[row + j] += mag * decay[h] * (1 - d / 1.5);
          }
        }
      }
    }
    if (progress && (f & 1023) === 0) progress(f / frames);
  }
  return { fps, frames, np, salience, chroma };
}

const HALF_BAND = (() => {
  const T = 15, taps: number[] = []; // even taps of a half-band filter are zero except the centre
  let sum = 0.5;
  for (let k = 1; k <= T; k += 2) {
    const h = (Math.sin((Math.PI * k) / 2) / (Math.PI * k)) * (0.54 + 0.46 * Math.cos((Math.PI * k) / (T + 1)));
    taps.push(h);
    sum += 2 * h;
  }
  return { taps: taps.map((t) => t / sum), centre: 0.5 / sum };
})();

export const analysisRate = (sr: number): number => (sr < 32000 ? sr : sr / 2);

/**
 * Average the channels and halve the rate: plenty for analysis, a quarter of the data.
 * Fills out[from..to) only, so a long song can be prepared in slices between frames.
 */
export function downmix(channels: Float32Array[], sr: number, out: Float32Array, from = 0, to = out.length): void {
  const n = channels[0].length, g = 1 / channels.length, { taps, centre } = HALF_BAND;
  for (const c of channels) for (let i = from; i < to; i++) {
    if (sr < 32000) { out[i] += c[i] * g; continue; }
    const j = 2 * i;
    let s = centre * c[j];
    for (let t = 0, k = 1; t < taps.length; t++, k += 2) s += taps[t] * ((j - k >= 0 ? c[j - k] : 0) + (j + k < n ? c[j + k] : 0));
    out[i] += s * g;
  }
}

export function toAnalysisMono(channels: Float32Array[], sr: number): { x: Float32Array<ArrayBuffer>; sr: number } {
  const x = new Float32Array(sr < 32000 ? channels[0].length : channels[0].length >> 1);
  downmix(channels, sr, x);
  return { x, sr: analysisRate(sr) };
}
