/** Small adjustments to a finished chart for how and what is being played. */
import type { Chart } from "./types.ts";
import { fretCount, topFret } from "./types.ts";

/** Two thumbs, so never more than two frets at once. Keeps the outside notes of the chord. */
export function forThumbs(c: Chart): Chart {
  return { ...c, notes: c.notes.map((n) => (fretCount(n.frets) > 2 ? { ...n, frets: (n.frets & -n.frets) | (1 << topFret(n.frets)) } : n)) };
}

/** Only the notes between two moments, for practice. Holds stop where the loop does. */
export function between(c: Chart, from: number, to: number): Chart {
  return { ...c, notes: c.notes.filter((n) => n.t >= from - 0.02 && n.t < to - 0.02).map((n) => (n.t + n.len > to ? { ...n, len: Math.max(0, to - n.t - 0.05) } : n)) };
}
