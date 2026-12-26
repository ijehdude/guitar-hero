/**
 * Decides which frets to press. Works from musical events, so authored songs and
 * analysed recordings are charted by the same hand.
 *
 *   lanes        follow the pitch: up the neck is up the frets, same note same fret
 *   chords       go to the accents, never into the middle of a fast run
 *   hammer-ons   appear where the notes are too quick to pick one by one
 *   difficulty   removes notes by musical importance, not at random
 */
import type { Chart, Difficulty, MusicEvent, Note, Phrase, SongMap } from "./types.ts";
import { fretCount } from "./types.ts";

interface Rules {
  frets: number;
  gap: number; // least seconds between notes
  chordShare: number;
  /** most notes to keep, as a share of what the song offers in the same few bars */
  share: number;
  chordGap: number; // least seconds either side of a change of chord
  triads: boolean;
  hopo: boolean;
  grid: number; // finest slot used, in beats; finer ones are dropped first
}

const RULES: Record<Difficulty, Rules> = {
  easy: { frets: 3, gap: 0.42, share: 0.42, chordShare: 0, chordGap: 9, triads: false, hopo: false, grid: 1 },
  medium: { frets: 4, gap: 0.235, share: 0.62, chordShare: 0.14, chordGap: 0.42, triads: false, hopo: false, grid: 0.5 },
  hard: { frets: 5, gap: 0.13, share: 0.84, chordShare: 0.3, chordGap: 0.21, triads: false, hopo: true, grid: 0.25 },
  expert: { frets: 5, gap: 0.062, share: 1, chordShare: 0.38, chordGap: 0.14, triads: true, hopo: true, grid: 0 },
};

export function arrange(song: SongMap, difficulty: Difficulty): Chart {
  const rules = RULES[difficulty];
  // The first moments of a recording are often a click or a breath. A written part starts where it says.
  const events = thin(song.events.filter((e) => (e.t > 0.2 || e.legato !== undefined) && e.t < song.duration - 0.2), song, rules);
  const lanes = assignLanes(events, song, rules.frets);
  const masks = addChords(events, lanes, rules);
  const phrases = starPhrases(song);
  const notes: Note[] = events.map((e, i) => {
    const prev = events[i - 1], next = events[i + 1];
    const beatLen = beatLength(song, e.beat);
    let len = e.dur;
    if (next) len = Math.min(len, next.t - e.t - Math.max(0.1, beatLen * 0.2));
    if (len < 0.26) len = 0;
    let hopo = false;
    if (rules.hopo && prev && masks[i] !== masks[i - 1] && fretCount(masks[i]) === 1 && !(masks[i - 1] & masks[i])) {
      const gap = e.t - prev.t;
      hopo = e.legato ?? (gap < 0.19 && (e.beat - prev.beat) < 0.36);
    }
    const phrase = phrases.findIndex((p) => e.t >= p.from - 0.02 && e.t < p.to - 0.02);
    return { t: e.t, beat: e.beat, frets: masks[i], len, hopo, phrase };
  });
  // A star phrase has to be long enough to be worth chasing.
  const size = phrases.map((_, k) => notes.filter((n) => n.phrase === k).length);
  for (const n of notes) if (n.phrase >= 0 && size[n.phrase] < 2) n.phrase = -1;
  return { difficulty, notes, phrases };
}

export function arrangeAll(song: SongMap): Record<Difficulty, Chart> {
  return { easy: arrange(song, "easy"), medium: arrange(song, "medium"), hard: arrange(song, "hard"), expert: arrange(song, "expert") };
}

function beatLength(song: SongMap, beat: number): number {
  const i = Math.max(0, Math.min(song.beats.length - 2, Math.floor(beat)));
  return song.beats[i + 1] - song.beats[i];
}

/** How strongly a position in the bar is felt: the one, then the beats, then the ands. */
function pulse(beatInBar: number): number {
  const near = (x: number, g: number) => Math.abs(x / g - Math.round(x / g)) * g < 0.03;
  if (near(beatInBar, 4)) return 1;
  if (near(beatInBar, 2)) return 0.9;
  if (near(beatInBar, 1)) return 0.8;
  if (near(beatInBar, 0.5)) return 0.45;
  if (near(beatInBar, 1 / 3)) return 0.3;
  return 0.08;
}

function barPosition(song: SongMap): (beat: number) => number {
  const bars = song.bars;
  return (beat) => {
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m] <= beat + 1e-4) lo = m; else hi = m - 1; }
    return beat - (bars[lo] ?? 0);
  };
}

function thin(events: MusicEvent[], song: SongMap, rules: Rules): MusicEvent[] {
  const pos = barPosition(song);
  const weight = events.map((e) => {
    const p = pulse(pos(e.beat));
    const fine = rules.grid > 0 && p < (rules.grid >= 1 ? 0.8 : rules.grid >= 0.5 ? 0.3 : 0) ? -0.6 : 0;
    return p + 0.55 * e.strength + (e.dur > 0 ? 0.3 : 0) + 0.2 * e.accent + fine;
  });
  const order = events.map((_, i) => i).sort((a, b) => weight[b] - weight[a] || a - b);
  const keep = new Uint8Array(events.length);
  for (const i of order) {
    let ok = true;
    for (let j = i - 1; j >= 0 && ok && events[i].t - events[j].t < rules.gap; j--) if (keep[j]) ok = false;
    for (let j = i + 1; j < events.length && ok && events[j].t - events[i].t < rules.gap; j++) if (keep[j]) ok = false;
    if (ok) keep[i] = 1;
  }
  if (rules.share < 1) {
    // Within each eight beats, let the least important survivors go until the share is met.
    for (let i = 0; i < events.length;) {
      const block = Math.floor(events[i].beat / 8);
      const all: number[] = [];
      while (i < events.length && Math.floor(events[i].beat / 8) === block) all.push(i++);
      const kept = all.filter((k) => keep[k]).sort((a, b) => weight[a] - weight[b]);
      const most = Math.max(4, Math.ceil(all.length * rules.share));
      for (let k = 0; k < kept.length - most; k++) keep[kept[k]] = 0;
    }
  }
  return events.filter((_, i) => keep[i]);
}

/**
 * Two passes: each two-bar passage lays its pitches out across the neck, then
 * dynamic programming picks the fret sequence that best keeps the shape of the line.
 */
function assignLanes(events: MusicEvent[], song: SongMap, frets: number): number[] {
  const n = events.length;
  if (!n) return [];
  const pitched = events.map((e) => e.pitch).filter((p) => !Number.isNaN(p)).sort((a, b) => a - b);
  const pct = (p: number) => {
    let lo = 0, hi = pitched.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (pitched[m] < p) lo = m + 1; else hi = m; }
    return pitched.length ? lo / pitched.length : 0.5;
  };
  // Unpitched hits inherit their neighbour's pitch, so they repeat its fret.
  const pitch = events.map((e) => e.pitch);
  for (let i = 0; i < n; i++) if (Number.isNaN(pitch[i])) pitch[i] = i > 0 ? pitch[i - 1] : pitched[pitched.length >> 1] ?? 60;

  const barAt = (b: number) => { let lo = 0, hi = song.bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (song.bars[m] <= b + 1e-4) lo = m; else hi = m - 1; } return lo; };
  const block = events.map((e) => barAt(e.beat) >> 1);
  const target = new Float64Array(n);
  const top = frets - 1;
  for (let i = 0; i < n;) {
    let j = i;
    while (j < n && block[j] === block[i]) j++;
    const set = [...new Set(pitch.slice(i, j).map((p) => Math.round(p)))].sort((a, b) => a - b);
    const lo = set[0], hi = set[set.length - 1];
    if (set.length === 1) {
      for (let k = i; k < j; k++) target[k] = Math.round(pct(lo) * top);
    } else {
      // Spread by rank and by interval in equal parts: neighbours stay distinct, leaps stay wide.
      const width = Math.min(top, Math.max(1, set.length - 1, Math.round((hi - lo) / 3)));
      const centre = pct((lo + hi) / 2) * top;
      const base = Math.max(0, Math.min(top - width, centre - width / 2));
      for (let k = i; k < j; k++) {
        const p = Math.round(pitch[k]);
        const rank = set.indexOf(p) / (set.length - 1), span = (p - lo) / (hi - lo);
        target[k] = base + width * (0.5 * rank + 0.5 * span);
      }
    }
    i = j;
  }

  const S = frets;
  let score = new Float64Array(S);
  const back = new Int8Array(n * S);
  for (let s = 0; s < S; s++) score[s] = Math.abs(s - target[0]);
  for (let i = 1; i < n; i++) {
    const gap = events[i].t - events[i - 1].t;
    const near = Math.exp(-gap / 0.7); // shape matters between close notes, not across rests
    const dp = Math.round(pitch[i]) - Math.round(pitch[i - 1]);
    const next = new Float64Array(S);
    for (let s = 0; s < S; s++) {
      let best = Infinity, from = 0;
      for (let r = 0; r < S; r++) {
        const d = s - r;
        let c = 0;
        if (dp === 0) c = d === 0 ? 0 : 3;
        else if (d === 0) c = 1.5;
        else if (Math.sign(d) !== Math.sign(dp)) c = 2.4;
        else c = 0.22 * Math.max(0, Math.abs(d) - 1 - Math.abs(dp) / 4);
        const v = score[r] + c * near;
        if (v < best) { best = v; from = r; }
      }
      next[s] = best + 0.9 * Math.abs(s - target[i]);
      back[i * S + s] = from;
    }
    score = next;
  }
  const out = new Array<number>(n);
  let s = 0;
  for (let k = 1; k < S; k++) if (score[k] < score[s]) s = k;
  for (let i = n - 1; i >= 0; i--) { out[i] = s; s = back[i * S + s]; }
  return out;
}

function addChords(events: MusicEvent[], lanes: number[], rules: Rules): number[] {
  const n = events.length;
  const masks = lanes.map((l) => 1 << l);
  if (!rules.chordShare || !n) return masks;
  const room = events.map((e, i) => Math.min(i > 0 ? e.t - events[i - 1].t : 9, i + 1 < n ? events[i + 1].t - e.t : 9));
  const able = events.map((_, i) => i).filter((i) => room[i] >= rules.chordGap || (room[i] >= 0.1 && rules.chordGap < 0.2 && lanes[i] === lanes[i - 1] && lanes[i] === lanes[i + 1]));
  const byAccent = able.map((i) => events[i].accent).sort((a, b) => b - a);
  const quota = Math.round(n * rules.chordShare);
  // The quota is only a ceiling: a song built on single notes stays that way.
  const cut = Math.max(0.565, byAccent[Math.min(byAccent.length - 1, quota)] ?? 1);
  const triad = Math.max(0.78, byAccent[Math.min(byAccent.length - 1, Math.round(quota * 0.12))] ?? 1);
  const top = rules.frets - 1;
  for (const i of able) {
    const a = events[i].accent;
    if (a < cut) continue;
    // One pitch always gets one shape, so a riff's chords repeat exactly.
    const wide = ((Math.round(events[i].pitch || 0) % 12) + 12) % 3 === 0;
    const reach = wide && rules.frets > 4 ? 2 : 1;
    const root = Math.min(lanes[i], top - reach);
    masks[i] = (1 << root) | (1 << (root + reach));
    if (rules.triads && a >= triad && events[i].dur > 0 && root + reach < top) masks[i] |= 1 << (root + reach + 1);
  }
  return masks;
}

/** A phrase roughly every 24 seconds, on whichever nearby pair of bars is most worth playing. */
function starPhrases(song: SongMap): Phrase[] {
  const { bars, beats, events } = song;
  const time = (bar: number) => beats[Math.min(beats.length - 1, bars[bar] ?? beats.length - 1)];
  const perBar = bars.map(() => 0);
  let b = 0;
  for (const e of events) {
    while (b + 1 < bars.length && bars[b + 1] <= e.beat + 1e-4) b++;
    perBar[b] += 0.5 + e.strength;
  }
  const out: Phrase[] = [];
  let i = 0;
  while (i < bars.length - 2) {
    const from = out.length ? out[out.length - 1].to + 13 : 9;
    if (time(i) < from) { i++; continue; }
    if (time(i) > song.duration - 12) break;
    let best = -1, bv = 0;
    for (let k = i; k < bars.length - 2 && time(k) < time(i) + 11; k++) {
      const v = Math.min(perBar[k], 12) + Math.min(perBar[k + 1], 12) + (perBar[k] >= 2 && perBar[k + 1] >= 2 ? 3 : 0) + (k % 2 === 0 ? 1 : 0);
      if (v > bv) { bv = v; best = k; }
    }
    if (best < 0 || bv < 5) { i += 4; continue; }
    const span = time(best + 2) - time(best) > 5.4 ? 1 : 2;
    out.push({ from: time(best), to: time(best + span) });
    i = best + span;
  }
  return out;
}
