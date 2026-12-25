export type Difficulty = "easy" | "medium" | "hard" | "expert";
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "medium", "hard", "expert"];

/** One musical event worth playing, before anyone decides which fret it lives on. */
export interface MusicEvent {
  /** seconds, when it is heard */
  t: number;
  /** position on the beat grid, in beats from the start of the song */
  beat: number;
  /** seconds it keeps ringing; 0 for a short note */
  dur: number;
  /** MIDI pitch, or NaN when nothing tuned is sounding */
  pitch: number;
  /** 0..1, how much the ear is drawn to it */
  strength: number;
  /** 0..1, how much it should feel like a full chord rather than a single note */
  accent: number;
  /** authored songs know for certain whether this is a chord, and whether it is hammered on */
  chord?: boolean;
  legato?: boolean;
}

export interface Section { t: number; beat: number; name: string }

/** Everything about a song except the frets. Identical for authored songs and analysed audio. */
export interface SongMap {
  duration: number;
  bpm: number;
  /** beat times in seconds */
  beats: number[];
  /** indices into `beats` that start a bar */
  bars: number[];
  events: MusicEvent[];
  sections: Section[];
  /** loudness curves for the light show, 0..1, sampled at `rate` Hz */
  levels: { rate: number; low: Float32Array; mid: Float32Array; high: Float32Array };
}

export interface Note {
  t: number;
  beat: number;
  /** bit i set = fret i (0 green .. 4 orange) */
  frets: number;
  /** sustain in seconds, 0 for a tap */
  len: number;
  /** hammer-on or pull-off: needs no strum while the streak is alive */
  hopo: boolean;
  /** index of the star phrase it belongs to, or -1 */
  phrase: number;
}

export interface Phrase { from: number; to: number } // seconds

export interface Chart {
  difficulty: Difficulty;
  notes: Note[];
  phrases: Phrase[];
}

export const fretCount = (mask: number): number => {
  let c = 0;
  for (let m = mask; m; m &= m - 1) c++;
  return c;
};
export const topFret = (mask: number): number => 31 - Math.clz32(mask);

/** Seconds for a fractional beat position, extrapolating past either end of the grid. */
export function beatToTime(beats: ArrayLike<number>, b: number): number {
  const n = beats.length;
  const i = Math.max(0, Math.min(n - 2, Math.floor(b)));
  return beats[i] + (beats[i + 1] - beats[i]) * (b - i);
}

/** Fractional beat position for a time in seconds. */
export function timeToBeat(beats: ArrayLike<number>, t: number): number {
  let lo = 0, hi = beats.length - 2;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (beats[m] <= t) lo = m; else hi = m - 1;
  }
  return lo + (t - beats[lo]) / (beats[lo + 1] - beats[lo]);
}
