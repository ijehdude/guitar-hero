/**
 * A small notation for writing rock songs by hand.
 *
 *   A2p/4   power chord on A2 for four steps      E4/2    single note
 *   -/2     rest                                  C#5     repeats the last length
 *
 * Chord letters after the octave: p power, o octaves, M major, m minor, s sus2, f fourth.
 * Marks: ' palm mute   ~ vibrato   > accent   _ hammer-on from the previous note
 *        x dead note   ^2 bend up two semitones
 * Bars are separated by | and must add up; the parser refuses a bar that does not.
 */
import type { MusicEvent, SongMap } from "../chart/types.ts";
import type { Hit, KitStyle, Piece } from "../dsp/drums.ts";
import type { AmpSettings } from "../dsp/amp.ts";

export interface Token {
  step: number; // from the start of the section
  len: number;
  midis: number[]; // empty for a rest
  root: number;
  chord: boolean;
  mute: boolean;
  vibrato: boolean;
  accent: boolean;
  legato: boolean;
  dead: boolean;
  bend: number;
}

const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHAPES: Record<string, number[]> = {
  p: [0, 7, 12], o: [0, 12], f: [0, 5], M: [0, 7, 12, 16, 19], m: [0, 7, 12, 15, 19], s: [0, 7, 12, 14, 19],
};
const TOKEN = /^(?:(-)|([A-G])([#b]?)(\d)([poMmsf]?))(?:\/(\d+))?(['~>_x]*)(?:\^([\d.]+))?$/;

export function parsePart(text: string, stepsPerBar: number, bars: number): Token[] {
  const src = text.trim().split("|").map((b) => b.trim()).filter(Boolean);
  const out: Token[] = [];
  let len = 2;
  const parsed = src.map((bar) => {
    let at = 0;
    const row = bar.split(/\s+/).map((w) => {
      const m = TOKEN.exec(w);
      if (!m) throw new Error(`Cannot read "${w}" in bar "${bar}"`);
      if (m[6]) len = Number(m[6]);
      const marks = m[7] ?? "";
      const root = m[1] ? NaN : PC[m[2]] + (m[3] === "#" ? 1 : m[3] === "b" ? -1 : 0) + 12 * (Number(m[4]) + 1);
      const t: Token = {
        step: at, len, root,
        midis: m[1] ? [] : (SHAPES[m[5]] ?? [0]).map((i) => root + i),
        chord: !!m[5], mute: marks.includes("'"), vibrato: marks.includes("~"), accent: marks.includes(">"),
        legato: marks.includes("_"), dead: marks.includes("x"), bend: m[8] ? Number(m[8]) : 0,
      };
      at += len;
      return t;
    });
    if (at !== stepsPerBar) throw new Error(`Bar "${bar}" has ${at} steps, expected ${stepsPerBar}`);
    return row;
  });
  for (let b = 0; b < bars; b++) for (const t of parsed[b % parsed.length]) out.push({ ...t, step: t.step + b * stepsPerBar });
  return out;
}

/** One bar of drums: each line is a string of steps, "." for silence. */
export type Beat = Partial<Record<"K" | "S" | "H" | "R" | "C" | "T" | "P", string>>;
const VOICE: Record<string, Record<string, [Piece, number]>> = {
  K: { x: ["kick", 0.88], X: ["kick", 1] },
  S: { x: ["snare", 0.88], X: ["snare", 1], g: ["ghost", 0.6] },
  H: { x: ["hat", 0.62], X: ["hat", 0.95], o: ["open", 0.8], p: ["pedal", 0.7] },
  R: { x: ["ride", 0.75], X: ["ride", 1], b: ["bell", 0.9] },
  C: { x: ["crash", 0.95], y: ["crash2", 0.95] },
  T: { 1: ["tom1", 0.95], 2: ["tom2", 0.95], 3: ["tom3", 1] },
  P: { x: ["clap", 0.9] },
};

export interface SectionScore {
  name: string;
  bars: number;
  /** the part you play; everything else is the band */
  play: "gtr" | "lead" | "clean";
  gtr?: string;
  lead?: string;
  clean?: string;
  /** a second lead line in harmony with `lead`, always the band's */
  harmony?: string;
  /** "root" pulses the chord roots; "riff" doubles the guitar an octave down */
  bass?: string;
  beats: string; // names of drum patterns, one per bar, repeating; "." rests
  organ?: string; // one chord per bar or half bar, e.g. "Am F C G"
  pad?: string;
  arp?: string; // synth line
}

export interface SongScore {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  /** steps per beat: 4 for straight sixteenths, 6 for a slow 12/8 */
  div: 4 | 6;
  blurb: string;
  beats: Record<string, Beat>;
  sections: SectionScore[];
  tone: {
    rhythm: AmpSettings;
    lead: AmpSettings;
    kit: KitStyle;
    echo: number; // lead delay in steps
    hall: number; // reverb seconds
  };
}

export const LEAD_IN = 0.08; // seconds of silence so the first attack is not clipped

export const stepSeconds = (s: SongScore): number => 60 / s.bpm / s.div;
export const barSteps = (s: SongScore): number => 4 * s.div;
export function songBars(s: SongScore): number { return s.sections.reduce((n, x) => n + x.bars, 0); }

export function drumHits(s: SongScore, sec: SectionScore, startBar: number): Hit[] {
  const names = sec.beats.trim().split(/\s+/);
  const st = stepSeconds(s), n = barSteps(s);
  const out: Hit[] = [];
  for (let b = 0; b < sec.bars; b++) {
    const name = names[b % names.length];
    if (name === ".") continue;
    const beat = s.beats[name];
    if (!beat) throw new Error(`${s.id}: no drum pattern "${name}"`);
    for (const [line, steps] of Object.entries(beat)) {
      if (steps.length !== n) throw new Error(`${s.id}: ${name}.${line} has ${steps.length} steps, expected ${n}`);
      for (let i = 0; i < n; i++) {
        const v = VOICE[line][steps[i]];
        if (v) out.push({ t: LEAD_IN + ((startBar + b) * n + i) * st, piece: v[0], vel: v[1] });
        else if (steps[i] !== ".") throw new Error(`${s.id}: ${name}.${line} has unknown mark "${steps[i]}"`);
      }
    }
  }
  return out;
}

/** The exact musical truth of an authored song, in the same form the audio analyser produces. */
export function scoreToMap(s: SongScore): SongMap {
  const st = stepSeconds(s), n = barSteps(s), spb = 60 / s.bpm;
  const bars = songBars(s);
  const events: MusicEvent[] = [];
  const sections: SongMap["sections"] = [];
  let bar = 0;
  for (const sec of s.sections) {
    sections.push({ t: bar === 0 ? 0 : LEAD_IN + bar * n * st, beat: bar * 4, name: sec.name });
    const src = sec[sec.play];
    if (src) {
      for (const k of parsePart(src, n, sec.bars)) {
        if (!k.midis.length || k.dead) continue;
        const step = bar * n + k.step;
        const inBar = k.step % n;
        const pulse = inBar === 0 ? 1 : inBar % (2 * s.div) === 0 ? 0.85 : inBar % s.div === 0 ? 0.7 : 0.4;
        events.push({
          t: LEAD_IN + step * st,
          beat: step / s.div,
          dur: k.mute || k.len < s.div ? 0 : k.len * st * 0.94,
          pitch: k.root + (k.bend || 0) * 0.5,
          strength: Math.min(1, pulse * 0.6 + (k.accent ? 0.35 : 0) + (k.mute ? 0 : 0.15) + Math.min(0.2, k.len * 0.02)),
          accent: k.chord ? (k.mute ? 0.75 : 0.95) : 0.1,
          chord: k.chord,
          legato: k.legato,
        });
      }
    }
    bar += sec.bars;
  }
  const duration = LEAD_IN + bars * n * st + 2.6;
  const beats: number[] = [];
  for (let b = 0; b * spb < duration + spb; b++) beats.push(LEAD_IN + b * spb);
  return {
    duration, bpm: s.bpm, beats, bars: beats.map((_, i) => i).filter((i) => i % 4 === 0),
    events, sections, levels: { rate: 25, low: new Float32Array(1), mid: new Float32Array(1), high: new Float32Array(1) },
  };
}
