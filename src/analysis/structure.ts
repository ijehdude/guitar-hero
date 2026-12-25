/** Finds where a song changes: verses, choruses, solos. Used for practice, the light show and star phrases. */
import type { Features } from "./features.ts";
import type { Rhythm } from "./rhythm.ts";
import type { Bar } from "./events.ts";
import type { Section } from "../chart/types.ts";

export function findSections(F: Features, R: Rhythm, bars: Bar[], duration: number): Section[] {
  const n = bars.length;
  if (n < 12) return [{ t: 0, beat: 0, name: "Start" }];
  const { nb, fps } = F;
  const D = 12 + 8 + 1;
  const vec = bars.map((b) => {
    const v = new Float64Array(D);
    for (let k = 0; k < b.beats; k++) for (let c = 0; c < 12; c++) v[c] += b.chroma[k * 12 + c] / b.beats;
    const f0 = Math.round(R.beats[b.first] * fps), f1 = Math.min(F.frames, Math.round(R.beats[b.first + b.beats] * fps));
    for (let f = f0; f < f1; f++) for (let j = 0; j < nb; j++) v[12 + Math.min(7, Math.floor((j * 8) / nb))] += F.bands[f * nb + j];
    for (let j = 12; j < 20; j++) v[j] /= Math.max(1, f1 - f0) * (nb / 8);
    let e = 0;
    for (const r of b.raw) if (r > 0.6) e++;
    v[20] = e / b.beats;
    return v;
  });
  const energy = vec.map((v) => { let s = 0; for (let j = 12; j < 20; j++) s += v[j]; return s / 8; });
  for (let d = 0; d < D; d++) {
    let m = 0, s = 0;
    for (const v of vec) m += v[d] / n;
    for (const v of vec) s += (v[d] - m) ** 2 / n;
    s = Math.sqrt(s) || 1;
    const w = d < 12 ? 0.8 : d < 20 ? 1.1 : 0.7;
    for (const v of vec) v[d] = ((v[d] - m) / s) * w;
  }
  const len = vec.map((v) => Math.hypot(...v) || 1);
  const sim = (i: number, j: number) => {
    let s = 0;
    for (let d = 0; d < D; d++) s += vec[i][d] * vec[j][d];
    return s / (len[i] * len[j]);
  };

  // A checkerboard slid down the diagonal lights up where "before" and "after" differ.
  const novelty = new Float64Array(n);
  for (let i = 2; i < n - 1; i++) {
    let v = 0, sw = 0;
    for (let a = -6; a < 6; a++) for (let b = -6; b < 6; b++) {
      const p = i + a, q = i + b;
      if (p < 0 || q < 0 || p >= n || q >= n) continue;
      const w = Math.exp(-(a * a + b * b) / 24);
      v += (a < 0 === b < 0 ? 1 : -1) * w * sim(p, q);
      sw += w;
    }
    novelty[i] = v / sw;
  }
  const cuts = [0];
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => novelty[b] - novelty[a]);
  const cap = Math.max(3, Math.min(14, Math.round(duration / 21)));
  const least = 0.3 * novelty[order[0]];
  for (const i of order) {
    if (cuts.length > cap || novelty[i] < least) break;
    const secs = (j: number) => Math.abs(R.beats[bars[i].first] - R.beats[bars[j].first]);
    if (i < 3 || n - i < 3 || cuts.some((c) => Math.abs(c - i) < 4 || secs(c) < 7)) continue;
    cuts.push(i);
  }
  cuts.sort((a, b) => a - b);

  // Sections that sound alike share a letter; letters become names.
  let spans = cuts.map((c, k) => ({ a: c, b: cuts[k + 1] ?? n }));
  const mean = spans.map(({ a, b }) => {
    const v = new Float64Array(D);
    for (let i = a; i < b; i++) for (let d = 0; d < D; d++) v[d] += vec[i][d] / (b - a);
    return v;
  });
  const near = (p: Float64Array, q: Float64Array) => {
    let s = 0;
    for (let d = 0; d < D; d++) s += p[d] * q[d];
    return s / ((Math.hypot(...p) || 1) * (Math.hypot(...q) || 1));
  };
  const group: number[] = [];
  mean.forEach((m, k) => {
    let best = -1, bs = 0.5;
    for (let j = 0; j < k; j++) { const s = near(m, mean[j]); if (s > bs) { bs = s; best = group[j]; } }
    group.push(best >= 0 ? best : k);
  });
  // Neighbours that turned out to be the same thing were never two sections.
  const lone = spans.map((_, k) => k === 0 || group[k] !== group[k - 1]);
  spans = spans.filter((_, k) => lone[k]).map((sp, k, all) => ({ a: sp.a, b: all[k + 1]?.a ?? n }));
  const kept = group.filter((_, k) => lone[k]);
  group.splice(0, group.length, ...kept);
  const loud = spans.map(({ a, b }) => energy.slice(a, b).reduce((s, v) => s + v, 0) / (b - a));
  const busy = spans.map(({ a, b }) => { let s = 0; for (let i = a; i < b; i++) s += vec[i][20]; return s / (b - a); });
  const inner = spans.map((_, k) => k).filter((k) => k > 0 && k < spans.length - 1);
  const letters = [...new Set(inner.map((k) => group[k]))].map((g) => {
    const ks = inner.filter((k) => group[k] === g);
    return { g, ks, loud: ks.reduce((s, k) => s + loud[k], 0) / ks.length };
  });
  const repeated = letters.filter((l) => l.ks.length > 1).sort((a, b) => b.loud - a.loud);
  const nameOf = new Map<number, string>();
  repeated.forEach((l, i) => nameOf.set(l.g, i === 0 ? "Chorus" : i === 1 ? "Verse" : i === 2 ? "Bridge" : "Riff"));
  const singles = letters.filter((l) => l.ks.length === 1);
  const solo = singles.filter((l) => l.ks[0] > spans.length * 0.45).sort((a, b) => busy[b.ks[0]] - busy[a.ks[0]])[0];
  for (const l of singles) nameOf.set(l.g, l === solo ? "Solo" : loud[l.ks[0]] < 0.9 * (repeated[0]?.loud ?? 0) ? "Breakdown" : "Bridge");

  const count = new Map<string, number>(), total = new Map<string, number>();
  const names = spans.map((_, k) => (k === 0 ? "Intro" : k === spans.length - 1 ? "Outro" : nameOf.get(group[k]) ?? "Bridge"));
  for (const x of names) total.set(x, (total.get(x) ?? 0) + 1);
  return spans.map(({ a }, k) => {
    const x = names[k], c = (count.get(x) ?? 0) + 1;
    count.set(x, c);
    const beat = bars[a].first;
    return { t: k === 0 ? 0 : R.beats[beat], beat, name: total.get(x)! > 1 ? `${x} ${c}` : x };
  });
}
