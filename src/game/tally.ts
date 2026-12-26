/** Score, streak, star power and the crowd's patience. */
import type { Chart, SongMap } from "../chart/types.ts";
import { fretCount, timeToBeat } from "../chart/types.ts";
import { GEM, GEM_PERFECT, HOLD_PER_BEAT, LAST_NERVE, MAX_MULT, METER, PATIENCE, PERFECT, STAR_BEATS, STAR_PER_PHRASE, STAR_READY, STARS, STREAK_STEP, type Meter } from "./rules.ts";

export interface TallyOptions { autoStar: boolean; canFail: boolean }

export class Tally {
  score = 0;
  streak = 0;
  bestStreak = 0;
  hits = 0;
  perfects = 0;
  misses = 0;
  strays = 0;
  /** the crowd: 0 walks out, 1 is ecstatic */
  rock = 0.5;
  star = 0;
  starOn = false;
  failed = false;
  phrasesWon = 0;
  /** timing of each note in seconds, NaN if missed or not reached */
  readonly offsets: Float32Array;
  /** streak after each note, for the results timeline */
  readonly streaks: Uint16Array;
  readonly base: number;

  private readonly song: SongMap;
  private readonly chart: Chart;
  private readonly opts: TallyOptions;
  private readonly meter: Meter;
  private readonly left: Int32Array; // notes still to hit per phrase; -1 once broken
  private holdFrom = 0;
  private holdNote = -1;
  private starBeat = 0;
  private strayRun: number[] = [];

  constructor(song: SongMap, chart: Chart, opts: TallyOptions) {
    this.song = song;
    this.chart = chart;
    this.opts = opts;
    this.meter = METER[chart.difficulty];
    this.offsets = new Float32Array(chart.notes.length).fill(NaN);
    this.streaks = new Uint16Array(chart.notes.length);
    this.left = new Int32Array(chart.phrases.length);
    let base = 0;
    for (const n of chart.notes) {
      if (n.phrase >= 0) this.left[n.phrase]++;
      base += fretCount(n.frets) * (GEM + (n.len > 0 ? this.beats(n.t, n.t + n.len) * HOLD_PER_BEAT : 0));
    }
    this.base = Math.max(1, base);
  }

  get streakMult(): number { return Math.min(MAX_MULT, 1 + Math.floor(this.streak / STREAK_STEP)); }
  get mult(): number { return this.streakMult * (this.starOn ? 2 : 1); }
  get starReady(): boolean { return !this.starOn && this.star >= STAR_READY - 1e-6; }
  /** 0 to 5, with the fraction showing progress to the next */
  get stars(): number {
    const x = this.score / this.base;
    for (let i = 0; i < STARS.length; i++) {
      const from = i ? STARS[i - 1] : 0;
      if (x < STARS[i]) return i + (x - from) / (STARS[i] - from);
    }
    return STARS.length;
  }
  get accuracy(): number { const n = this.hits + this.misses; return n ? this.hits / n : 0; }
  get fullCombo(): boolean { return this.hits > 0 && this.misses === 0 && this.strays === 0 && this.hits === this.chart.notes.length; }

  /** Returns what else happened, so the show can react. */
  hit(i: number, off: number): { perfect: boolean; phrase: boolean } {
    const n = this.chart.notes[i], gems = fretCount(n.frets);
    this.offsets[i] = off;
    this.hits++;
    this.streak++;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
    this.streaks[i] = this.streak;
    const perfect = Math.abs(off) <= PERFECT;
    if (perfect) this.perfects++;
    this.score += gems * (GEM + (perfect ? GEM_PERFECT : 0)) * this.mult;
    this.rock = Math.min(1, this.rock + this.meter.hit * (this.starOn ? 2.5 : 1));
    let phrase = false;
    if (n.phrase >= 0 && this.left[n.phrase] > 0 && --this.left[n.phrase] === 0) {
      phrase = true;
      this.phrasesWon++;
      this.star = Math.min(1, this.star + STAR_PER_PHRASE);
    }
    if (n.len > 0) { this.holdNote = i; this.holdFrom = n.t; }
    return { perfect, phrase };
  }

  /** True if this one lost a star phrase. */
  miss(i: number): boolean {
    const n = this.chart.notes[i];
    this.misses++;
    this.streak = 0;
    this.lose(this.meter.miss, n.t);
    const broke = n.phrase >= 0 && this.left[n.phrase] > 0;
    if (n.phrase >= 0) this.left[n.phrase] = -1;
    return broke;
  }

  /**
   * A strum at nothing breaks the streak. A stray tap does not on its own, since thumbs
   * slip on glass, but hammering every fret at once does.
   */
  stray(t: number, lane: number): boolean {
    this.strays++;
    this.lose(this.meter.stray, t);
    if (lane >= 0) {
      this.strayRun = this.strayRun.filter((x) => t - x < 1);
      this.strayRun.push(t);
      if (this.strayRun.length < 4) return false;
      this.strayRun.length = 0;
    }
    const broke = this.streak >= STREAK_STEP;
    this.streak = 0;
    return broke;
  }

  /** Points flow while a note is held and star power burns by the beat. Returns true when star power runs out. */
  advance(t: number, holding: number): boolean {
    if (this.holdNote >= 0) {
      if (holding !== this.holdNote) this.holdNote = -1;
      else this.pay(t);
    }
    if (!this.starOn) return false;
    const b = timeToBeat(this.song.beats, t);
    this.star = Math.max(0, this.star - Math.max(0, b - this.starBeat) / STAR_BEATS);
    this.starBeat = b;
    if (this.star > 0) return false;
    this.starOn = false;
    return true;
  }

  /** Settle a hold at the moment it ended. */
  endHold(t: number): void {
    if (this.holdNote < 0) return;
    this.pay(t);
    this.holdNote = -1;
  }

  /** Whammy on a star phrase's hold tops the tank up. */
  milk(beats: number): void { this.star = Math.min(1, this.star + beats / STAR_BEATS); }

  fire(t: number): boolean {
    if (!this.starReady) return false;
    this.starOn = true;
    this.starBeat = timeToBeat(this.song.beats, t);
    return true;
  }

  get wantsStar(): boolean { return this.opts.autoStar && this.starReady; }

  private pay(t: number): void {
    const n = this.chart.notes[this.holdNote];
    const to = Math.min(t, n.t + n.len);
    if (to <= this.holdFrom) return;
    this.score += this.beats(this.holdFrom, to) * HOLD_PER_BEAT * fretCount(n.frets) * this.mult;
    this.holdFrom = to;
  }

  private lose(x: number, t: number): void {
    const early = t < (this.chart.notes[0]?.t ?? 0) + PATIENCE;
    this.rock = Math.max(early ? Math.min(this.rock, LAST_NERVE) : 0, this.rock - x);
    if (this.rock === 0 && this.opts.canFail) this.failed = true;
  }

  private beats(a: number, b: number): number { return timeToBeat(this.song.beats, b) - timeToBeat(this.song.beats, a); }
}
