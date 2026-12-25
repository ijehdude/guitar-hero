/**
 * From features and beats to playable musical events.
 *
 * The key idea: rock music repeats. Every bar is compared with every other, and
 * bars that match pool their evidence. A riff buried under vocals the third time
 * round borrows clarity from the first, and repeated riffs come out charted alike,
 * which is what makes a chart feel written rather than detected.
 */
import type { Features } from "./features.ts";
import { PITCH_LO, PITCH_RES } from "./features.ts";
import type { Rhythm } from "./rhythm.ts";
import type { MusicEvent } from "../chart/types.ts";

const FEELS = [
  { div: 4, cost: 0, minSlot: 0.058 },
  { div: 3, cost: 0.05, minSlot: 0.058 },
  { div: 6, cost: 0.3, minSlot: 0.07 },
  { div: 8, cost: 0.42, minSlot: 0.066 },
];

export interface Bar {
  first: number; // beat index
  beats: number;
  feel: number; // subdivisions per beat
  slots: Float32Array; // onset evidence per slot, after pooling
  raw: Float32Array;
  change: Float32Array; // how much the harmony moves at each slot, 0..1, after pooling
  time: Float32Array; // refined time per slot
  like: { bar: number; w: number }[]; // similar bars, itself included
  chroma: Float32Array; // per beat x 12, unit length
}

interface Onset { t: number; v: number }

export interface EventOptions {
  /** multiplies the automatic note density; 1 = let the music decide */
  density?: number;
}

export function findEvents(F: Features, R: Rhythm, opts: EventOptions = {}): { events: MusicEvent[]; bars: Bar[] } {
  const novelty = blendNovelty(F);
  const onsets = pickOnsets(novelty, F.flux, F.fps);
  const bars = buildBars(F, R, onsets);
  poolRepeats(bars);
  const chosen = choose(bars, R, opts.density ?? 1);
  return { events: describe(F, R, bars, chosen), bars };
}

function localZ(a: Float32Array, fps: number): Float32Array {
  const n = a.length, r = Math.round(fps * 2);
  const s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { s1[i + 1] = s1[i] + a[i]; s2[i + 1] = s2[i] + a[i] * a[i]; }
  const g = Math.sqrt(Math.max(0, s2[n] / n - (s1[n] / n) ** 2)) || 1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - r), hi = Math.min(n, i + r + 1), c = hi - lo;
    const m = (s1[hi] - s1[lo]) / c;
    out[i] = Math.max(0, (a[i] - m) / (Math.sqrt(Math.max(0, (s2[hi] - s2[lo]) / c - m * m)) + 0.4 * g));
  }
  return out;
}

/** Mostly "a new pitch began", with a little help from the attack and the rhythm section. */
function blendNovelty(F: Features): Float32Array {
  const harm = localZ(F.fluxHarm, F.fps), tone = localZ(F.fluxTone, F.fps), low = localZ(F.fluxLow, F.fps);
  const out = new Float32Array(F.frames);
  for (let f = 0; f < F.frames; f++) {
    // Tone flux peaks a frame or so later than the attack; take the larger of neighbours.
    const t = Math.max(tone[f], tone[f + 1] ?? 0, tone[f - 1] ?? 0);
    const h = Math.max(harm[f], harm[f + 1] ?? 0, harm[f - 1] ?? 0);
    out[f] = 0.75 * h + 0.3 * t + 0.1 * low[f];
  }
  return out;
}

function pickOnsets(nov: Float32Array, attack: Float32Array, fps: number): Onset[] {
  const out: Onset[] = [];
  const r = Math.max(2, Math.round(fps * 0.03));
  for (let f = r; f < nov.length - r; f++) {
    const v = nov[f];
    if (v < 0.35) continue;
    let top = true;
    for (let k = f - r; k <= f + r; k++) if (nov[k] > v || (nov[k] === v && k < f)) { top = false; break; }
    if (!top) continue;
    // Whether there is a note is read from the harmonics; exactly when, from the sharpest attack beside it.
    let g = f;
    for (let k = f - 3; k <= f + 3; k++) if (attack[k] > attack[g]) g = k;
    const a = attack[g - 1] ?? 0, c = attack[g + 1] ?? 0, den = a - 2 * attack[g] + c;
    const t = (g + (den < -1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0)) / fps;
    out.push({ t, v });
  }
  return out;
}

function buildBars(F: Features, R: Rhythm, onsets: Onset[]): Bar[] {
  const spans: { first: number; beats: number }[] = [];
  const last = R.beats.length - 1;
  const starts = Array.from(R.bars);
  if (!starts.length || starts[0] > 0) starts.unshift(0);
  for (let i = 0; i < starts.length; i++) {
    let a = starts[i];
    const end = Math.min(last, starts[i + 1] ?? last);
    while (a < end) { const n = Math.min(4, end - a); spans.push({ first: a, beats: n }); a += n; }
  }

  // Straight, shuffled or running? Pick the subdivision that explains each bar's onsets.
  const perBar: Onset[][] = spans.map(() => []);
  let o = 0;
  spans.forEach((s, i) => {
    const from = R.beats[s.first] - 0.03, to = R.beats[s.first + s.beats] - 0.03;
    while (o < onsets.length && onsets[o].t < from) o++;
    while (o < onsets.length && onsets[o].t < to) perBar[i].push(onsets[o++]);
  });
  const costs = spans.map((s, i) => FEELS.map((feel) => {
    const len = (R.beats[s.first + s.beats] - R.beats[s.first]) / s.beats;
    if (len / feel.div < feel.minSlot) return 1e3;
    let miss = 0, tot = 1.5;
    for (const on of perBar[i]) {
      const p = slotOf(R, s, on.t) * feel.div;
      const err = (Math.abs(p - Math.round(p)) / feel.div) * len;
      miss += on.v * Math.min(1, (err / 0.026) ** 2);
      tot += on.v;
    }
    return (miss / tot) * 4 + feel.cost;
  }));
  const feels = smoothest(costs, 0.55);

  const { pitch } = F;
  return spans.map((s, i) => {
    const div = FEELS[feels[i]].div;
    const n = s.beats * div;
    const raw = new Float32Array(n), time = new Float32Array(n);
    const len = (R.beats[s.first + s.beats] - R.beats[s.first]) / s.beats;
    for (let j = 0; j < n; j++) time[j] = slotTime(R, s.first, j, div);
    for (const on of perBar[i]) {
      const p = slotOf(R, s, on.t) * div;
      const j = Math.round(p);
      if (j < 0 || j >= n) continue;
      const err = (Math.abs(p - j) / div) * len;
      if (err > 0.05) continue;
      const v = on.v * (1 - 0.5 * (err / 0.05) ** 2);
      if (v > raw[j]) {
        raw[j] = v;
        // Meet halfway between where it was heard and where the band's pulse puts it.
        const g = slotTime(R, s.first, j, div);
        time[j] = g + Math.max(-0.022, Math.min(0.022, 0.5 * (on.t - g)));
      }
    }
    const chroma = new Float32Array(s.beats * 12);
    for (let b = 0; b < s.beats; b++) {
      const a = Math.round(R.beats[s.first + b] * pitch.fps), z = Math.min(pitch.frames, Math.round(R.beats[s.first + b + 1] * pitch.fps));
      let e = 1e-9;
      for (let f = a; f < z; f++) for (let c = 0; c < 12; c++) chroma[b * 12 + c] += pitch.chroma[f * 12 + c];
      let m = 0;
      for (let c = 0; c < 12; c++) m += chroma[b * 12 + c] / 12;
      for (let c = 0; c < 12; c++) { const v = chroma[b * 12 + c] - m; chroma[b * 12 + c] = v; e += v * v; }
      for (let c = 0; c < 12; c++) chroma[b * 12 + c] /= Math.sqrt(e);
    }
    const change = Float32Array.from(time, (t) => harmonicChange(F, t));
    return { first: s.first, beats: s.beats, feel: div, raw, slots: raw.slice(), change, time, like: [], chroma };
  });
}

/**
 * Compare what is ringing just before a moment with what is ringing just after.
 * A drum hit over a held chord changes nothing here, however loud it is.
 */
function harmonicChange(F: Features, t: number): number {
  const { salience, np, fps, frames } = F.pitch;
  const a0 = Math.round((t - 0.12) * fps), a1 = Math.round((t - 0.05) * fps);
  const b0 = Math.round((t + 0.06) * fps), b1 = Math.round((t + 0.13) * fps);
  if (a0 < 0 || b1 >= frames) return 1;
  let d = 0, x = 1e-9, y = 1e-9;
  for (let j = 0; j < np; j++) {
    let p = 0, q = 0;
    for (let f = a0; f <= a1; f++) p += salience[f * np + j];
    for (let f = b0; f <= b1; f++) q += salience[f * np + j];
    d += p * q; x += p * p; y += q * q;
  }
  return Math.sqrt(Math.max(0, 1 - d / Math.sqrt(x * y)));
}

/** Position of time t inside a bar, in beats from the bar line. */
function slotOf(R: Rhythm, s: { first: number; beats: number }, t: number): number {
  let b = 0;
  while (b < s.beats - 1 && t >= R.beats[s.first + b + 1]) b++;
  const a = R.beats[s.first + b];
  return b + (t - a) / (R.beats[s.first + b + 1] - a);
}

function slotTime(R: Rhythm, first: number, j: number, div: number): number {
  const b = Math.floor(j / div), f = (j % div) / div;
  const a = R.beats[first + b];
  return a + (R.beats[first + b + 1] - a) * f;
}

/** Cheapest path through per-bar costs with a fixed price for changing your mind. */
function smoothest(costs: number[][], change: number): number[] {
  const n = costs.length, k = costs[0]?.length ?? 0;
  const back: number[][] = [];
  let cur = costs[0]?.slice() ?? [];
  for (let i = 1; i < n; i++) {
    let m = 0;
    for (let s = 1; s < k; s++) if (cur[s] < cur[m]) m = s;
    const next: number[] = [], b: number[] = [];
    for (let s = 0; s < k; s++) {
      const hop = cur[m] + change;
      b.push(cur[s] <= hop ? s : m);
      next.push(Math.min(cur[s], hop) + costs[i][s]);
    }
    back.push(b);
    cur = next;
  }
  let s = 0;
  for (let j = 1; j < k; j++) if (cur[j] < cur[s]) s = j;
  const out = new Array<number>(n);
  for (let i = n - 1; i >= 0; i--) { out[i] = s; if (i > 0) s = back[i - 1][s]; }
  return out;
}

function poolRepeats(bars: Bar[]): void {
  const norm = bars.map((b) => { let e = 1e-6; for (const v of b.raw) e += v * v; return Math.sqrt(e); });
  for (let i = 0; i < bars.length; i++) {
    const a = bars[i];
    const cand: { bar: number; w: number }[] = [];
    for (let j = 0; j < bars.length; j++) {
      const b = bars[j];
      if (i === j || b.beats !== a.beats || b.feel !== a.feel) continue;
      let r = 0, h = 0;
      for (let k = 0; k < a.raw.length; k++) r += a.raw[k] * b.raw[k];
      for (let k = 0; k < a.chroma.length; k++) h += a.chroma[k] * b.chroma[k];
      const sim = 0.45 * (r / (norm[i] * norm[j])) + 0.55 * (h / a.beats);
      if (sim > 0.68) cand.push({ bar: j, w: Math.exp((sim - 0.94) / 0.075) });
    }
    cand.sort((p, q) => q.w - p.w);
    a.like = [{ bar: i, w: 1 }, ...cand.slice(0, 9)];
  }
  const own = bars.map((b) => b.change.slice());
  for (const a of bars) {
    let sw = 0;
    const s = new Float32Array(a.raw.length), c = new Float32Array(a.raw.length);
    for (const { bar, w } of a.like) {
      sw += w;
      const r = bars[bar].raw, h = own[bar];
      for (let k = 0; k < s.length; k++) { s[k] += w * r[k]; c[k] += w * h[k]; }
    }
    for (let k = 0; k < s.length; k++) { a.slots[k] = s[k] / sw; a.change[k] = c[k] / sw; }
  }
}

interface Pick { bar: number; slot: number; v: number }

/** Rule fitted against songs whose every note is known (see tests): evidence, plus proof that the harmony moved. */
const CUT = 0.94;
const worth = (b: Bar, k: number): number =>
  Math.min(2.5, b.slots[k]) + 1.5 * Math.min(0.6, b.change[k]) + (b.feel % 2 === 0 && k % (b.feel / 2) === 0 ? 0.13 : 0);

function choose(bars: Bar[], R: Rhythm, density: number): Pick[] {
  const out: Pick[] = [];
  const barDur = bars.map((b) => R.beats[b.first + b.beats] - R.beats[b.first]);
  // Evidence thins out in quiet passages, so the bar to clear moves with the music around it.
  const peak = bars.map((b) => { let m = 0; for (const v of b.slots) m = Math.max(m, v); return m; });
  const typical = Float32Array.from(peak).sort()[Math.floor(peak.length * 0.6)] || 1;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    let m = 0, w = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(bars.length - 1, i + 2); j++) { m += peak[j]; w++; }
    const local = Math.min(1, m / w / typical);
    const base = (CUT / density) * (0.6 + 0.4 * local);
    const picks: Pick[] = [];
    for (let k = 0; k < b.slots.length; k++) {
      const v = worth(b, k);
      if (v >= base && b.slots[k] > 0.12) picks.push({ bar: i, slot: k, v });
    }
    // No hand-made chart asks for more than this.
    const cap = Math.ceil(barDur[i] * 11);
    if (picks.length > cap) { picks.sort((p, q) => q.v - p.v); picks.length = cap; picks.sort((p, q) => p.slot - q.slot); }
    out.push(...picks);
  }
  return out;
}

function describe(F: Features, R: Rhythm, bars: Bar[], picks: Pick[]): MusicEvent[] {
  const { salience, np, fps, frames } = F.pitch;
  const timeOf = (p: Pick) => bars[p.bar].time[p.slot];
  const span = (t: number, a: number, b: number, into: Float32Array, w: number) => {
    const f0 = Math.max(0, Math.round((t + a) * fps)), f1 = Math.min(frames - 1, Math.max(f0, Math.round((t + b) * fps)));
    const g = w / (f1 - f0 + 1);
    for (let f = f0; f <= f1; f++) for (let j = 0; j < np; j++) into[j] += g * salience[f * np + j];
  };

  const n = picks.length;
  const fresh: Float32Array[] = []; // what each note adds to the harmony, per pitch
  for (let i = 0; i < n; i++) {
    const p = picks[i], t = timeOf(p);
    const next = i + 1 < n ? timeOf(picks[i + 1]) - t : 0.4;
    const hold = Math.max(0.06, Math.min(0.2, next));
    const v = new Float32Array(np);
    for (const { bar, w } of bars[p.bar].like) {
      const tt = bars[bar].time[p.slot];
      span(tt, 0.03, 0.03 + hold, v, w);
      span(tt, -0.09, -0.03, v, -0.7 * w); // favour what has just started over what was ringing
    }
    fresh.push(v);
  }
  const high = register(fresh, np);
  const cands = fresh.map((v, i) => {
    // Overtones blur the octave. Lean towards the neck position this passage is played in.
    const lean = high[i] ? -0.3 : 0.9;
    let top = 1e-6;
    for (let j = 0; j < np; j++) { v[j] *= 1 + lean * (1 - j / np); if (j && j < np - 1 && v[j] > top) top = v[j]; }
    // Peaks of the salience curve become pitch candidates.
    const c: { pitch: number; s: number }[] = [];
    for (let j = 1; j < np - 1; j++) {
      if (v[j] < 0.45 * top || v[j] < v[j - 1] || v[j] < v[j + 1]) continue;
      const den = v[j - 1] - 2 * v[j] + v[j + 1];
      const d = den < 0 ? (0.5 * (v[j - 1] - v[j + 1])) / den : 0;
      c.push({ pitch: PITCH_LO + (j + d) / PITCH_RES, s: v[j] / top });
    }
    return c.sort((x, y) => y.s - x.s).slice(0, 6);
  });

  const pitch = smoothPitch(cands, picks.map(timeOf));
  const rv = rank(Float64Array.from(picks, (p) => p.v));

  const own = accents(F, R, bars, picks);
  // Repeats of a riff should agree on which hits are chords.
  const index = new Map(picks.map((p, i) => [p.bar * 1000 + p.slot, i]));
  const accent = picks.map((p) => {
    let s = 0, sw = 0;
    for (const { bar, w } of bars[p.bar].like) {
      const j = index.get(bar * 1000 + p.slot);
      if (j !== undefined) { s += w * own[j]; sw += w; }
    }
    return Math.min(1, s / sw);
  });

  return picks.map((p, i) => {
    const t = timeOf(p);
    const bar = bars[p.bar];
    const gap = i + 1 < n ? timeOf(picks[i + 1]) - t : 2;
    const beatLen = (R.beats[bar.first + bar.beats] - R.beats[bar.first]) / bar.beats;
    let dur = 0;
    if (gap > Math.max(0.42, beatLen * 0.7) && !Number.isNaN(pitch[i])) {
      dur = ringing(F, t, pitch[i], Math.min(gap, beatLen * 8));
      const room = gap - Math.max(0.11, beatLen * 0.22);
      dur = Math.min(dur, room);
      const q = beatLen / 2;
      dur = dur < Math.max(0.3, q * 0.9) ? 0 : dur;
    }
    return {
      t,
      beat: bar.first + p.slot / bar.feel,
      dur,
      pitch: pitch[i],
      strength: rv(p.v),
      accent: accent[i],
    };
  });
}

/** Riff down low or melody up high? Decided over whole passages, since a line rarely switches note by note. */
function register(fresh: Float32Array[], np: number): boolean[] {
  const SPLIT = (62 - PITCH_LO) * PITCH_RES, BIAS = 0.2, STICK = 3;
  let lo = 0, hi = 0;
  const from = fresh.map((v) => {
    let a = 0, b = 0;
    for (let j = 0; j < np; j++) if (j < SPLIT) { if (v[j] > a) a = v[j]; } else if (v[j] > b) b = v[j];
    const e = Math.max(-1, Math.min(1, Math.log((b + 1e-3) / (a + 1e-3)) - BIAS));
    const back: [boolean, boolean] = [hi + STICK < lo, hi <= lo + STICK];
    [lo, hi] = [Math.min(lo, hi + STICK) + e, Math.min(hi, lo + STICK) - e];
    return back;
  });
  const out = new Array<boolean>(fresh.length);
  let s = hi < lo;
  for (let i = fresh.length - 1; i >= 0; i--) { out[i] = s; s = from[i][s ? 1 : 0]; }
  return out;
}

const rank = (a: Float64Array): ((x: number) => number) => {
  const s = Float64Array.from(a).sort();
  return (x) => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < x) lo = m + 1; else hi = m; } return lo / Math.max(1, s.length); };
};

/**
 * How much each note asks to be a chord. A mix does not reveal which guitar is yours:
 * another plays chords under every solo and a tune over every riff. So this decides as
 * a chart writer would. Loud passages, strong beats and notes with room around them get
 * the big shapes; quiet passages and quick runs stay on single frets.
 */
function accents(F: Features, R: Rhythm, bars: Bar[], picks: Pick[]): Float64Array {
  const n = picks.length;
  const at = (p: Pick) => bars[p.bar].time[p.slot];
  const cum = new Float64Array(F.frames + 1);
  for (let f = 0; f < F.frames; f++) cum[f + 1] = cum[f] + F.rms[f];
  const level = new Float64Array(n), hit = new Float64Array(n), room = new Float64Array(n), pulse = new Float64Array(n);
  picks.forEach((p, i) => {
    const b = bars[p.bar], t = at(p), beat = (R.beats[b.first + b.beats] - R.beats[b.first]) / b.beats;
    const f0 = Math.max(0, Math.round((t - 2 * beat) * F.fps)), f1 = Math.min(F.frames, Math.round((t + 2 * beat) * F.fps));
    level[i] = (cum[f1] - cum[f0]) / Math.max(1, f1 - f0);
    const f = Math.round(t * F.fps);
    for (let k = f - 2; k <= f + 2; k++) hit[i] = Math.max(hit[i], F.flux[k] ?? 0);
    const near = Math.min(i ? t - at(picks[i - 1]) : 1, i + 1 < n ? at(picks[i + 1]) - t : 1);
    room[i] = Math.max(0, Math.min(1, (near / beat - 0.2) / 0.6));
    pulse[i] = p.slot === 0 ? 1 : p.slot % b.feel === 0 ? 0.7 : p.slot % (b.feel / 2) === 0 ? 0.35 : 0;
  });
  const rl = rank(level), rh = rank(hit);
  return Float64Array.from(picks, (_, i) => 0.38 * rl(level[i]) + 0.24 * rh(hit[i]) + 0.22 * room[i] + 0.16 * pulse[i]);
}

/** Choose one candidate per note so the line moves like a melody instead of leaping octaves. */
function smoothPitch(cands: { pitch: number; s: number }[][], times: number[]): Float64Array {
  const n = cands.length;
  const out = new Float64Array(n).fill(NaN);
  let score: number[] = [], back: Int8Array[] = [], prevIdx = -1;
  const idxs: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = cands[i];
    if (!c.length) { back.push(new Int8Array(0)); continue; }
    const b = new Int8Array(c.length);
    const next = c.map((q, k) => {
      const own = 2.2 * q.s;
      if (prevIdx < 0) return own;
      const free = Math.min(1, (times[i] - times[prevIdx]) / 0.8); // after a pause, any leap is fine
      let bv = -Infinity;
      cands[prevIdx].forEach((r, m) => {
        const leap = Math.abs(q.pitch - r.pitch);
        const val = score[m] - (1 - 0.7 * free) * Math.min(1.1, leap * 0.055);
        if (val > bv) { bv = val; b[k] = m; }
      });
      return bv + own;
    });
    back.push(b);
    score = next;
    prevIdx = i;
    idxs.push(i);
  }
  if (!idxs.length) return out;
  let k = 0;
  for (let m = 1; m < score.length; m++) if (score[m] > score[k]) k = m;
  for (let z = idxs.length - 1; z >= 0; z--) {
    const i = idxs[z];
    out[i] = cands[i][k].pitch;
    k = back[i][k];
  }
  return out;
}

/** How long a pitch keeps sounding after its onset. */
function ringing(F: Features, t: number, pitch: number, limit: number): number {
  const { salience, np, fps, frames } = F.pitch;
  const c = Math.round((pitch - PITCH_LO) * PITCH_RES);
  const at = (f: number) => {
    let m = 0;
    for (let j = Math.max(0, c - 2); j <= Math.min(np - 1, c + 2); j++) m = Math.max(m, salience[f * np + j]);
    return m;
  };
  const f0 = Math.round((t + 0.08) * fps);
  let ref = 0;
  for (let f = f0; f < Math.min(frames, f0 + 4); f++) ref = Math.max(ref, at(f));
  if (ref <= 0) return 0;
  let low = 0;
  const end = Math.min(frames - 1, Math.round((t + limit) * fps));
  for (let f = f0; f <= end; f++) {
    low = at(f) < 0.42 * ref ? low + 1 : 0;
    if (low >= 4) return (f - 3) / fps - t;
  }
  return limit;
}
