/**
 * Matches what the player did against what the chart asked for. Pure logic in song
 * time: no clock, no audio, no drawing, so every rule can be tested to the millisecond.
 *
 * Two styles. "tap": pressing a fret plays it. "strum": frets are held and a strum
 * plays them, with hammer-ons and pull-offs, as on a guitar controller.
 */
import type { Note } from "../chart/types.ts";
import { fretCount } from "../chart/types.ts";
import { HOLD_GRACE, HOPO_GRACE, STRUM_GRACE } from "./rules.ts";

export type Style = "tap" | "strum";

export interface JudgeHooks {
  /** `off` is seconds from the ideal moment: negative early, positive late */
  hit(i: number, off: number): void;
  miss(i: number): void;
  /** a tap or strum that met no note; lane is -1 for a strum */
  stray(t: number, lane: number): void;
  /** a hold ended, either played out or dropped */
  holdEnd(i: number, t: number, finished: boolean): void;
}

const PENDING = 0, HIT = 1, MISSED = 2;

export class Judge {
  readonly state: Uint8Array;
  readonly notes: readonly Note[];
  held = 0;
  /** index of the note being held, or -1 */
  holding = -1;
  private head = 0;
  private readonly style: Style;
  readonly window: number;
  private readonly on: JudgeHooks;
  private tapped = new Map<number, { mask: number; off: number }>();
  private strumAt = -Infinity; // a strum still waiting for the fingers
  private chain = false; // the last note was hit, so a hammer-on may follow
  private lastHit = -Infinity;
  private lastFret = -Infinity;
  private hammered = false; // the last hit needed no strum

  constructor(notes: readonly Note[], style: Style, window: number, on: JudgeHooks) {
    this.notes = notes;
    this.style = style;
    this.window = window;
    this.on = on;
    this.state = new Uint8Array(notes.length);
  }

  /** The player stopped, and will come up to this place again: forget what was half done. Returns the moment from which the next note can be played. */
  rewind(): number {
    this.tapped.clear();
    this.strumAt = -Infinity;
    return (this.notes[this.next(this.head)]?.t ?? Infinity) - this.window;
  }

  get done(): boolean { return this.head >= this.notes.length && this.holding < 0; }

  /** Start from the middle: everything before `t` is neither hit nor missed. */
  skipTo(t: number): void {
    while (this.head < this.notes.length && this.notes[this.head].t < t) this.head++;
  }

  press(lane: number, t: number): void {
    if (this.style === "strum" && this.held >> lane & 1) return; // a second finger on a fret changes nothing
    this.held |= 1 << lane;
    this.lastFret = t;
    if (this.style === "tap") this.tap(lane, t);
    else this.fretted(t);
  }

  release(lane: number, t: number): void {
    this.held &= ~(1 << lane);
    this.lastFret = t;
    if (this.holding >= 0 && !this.keepsHold(this.notes[this.holding])) this.dropHold(t);
    if (this.style === "strum") this.fretted(t);
  }

  strum(t: number): void {
    if (this.style !== "strum") return;
    // The player hammered the note and strummed it too. Forgive the strum, unless it is nearer to the next note.
    if (this.hammered && t - this.lastHit < HOPO_GRACE) {
      this.hammered = false;
      if (!(Math.abs((this.notes[this.next(this.head)]?.t ?? Infinity) - t) < t - this.lastHit)) return;
    }
    if (this.strumAt > -Infinity) this.failStrum(); // a second strum while the first still waited
    if (!this.pick(t)) this.strumAt = t;
  }

  /** Let time pass. Call with a time slightly in the past so late-arriving input is still heard. */
  advance(t: number): void {
    if (t - this.strumAt > STRUM_GRACE) this.failStrum();

    // Fingers already waiting on a hammer-on play it when it arrives.
    if (this.style === "strum" && this.chain && this.lastFret > this.lastHit) {
      const i = this.next(this.head);
      const n = this.notes[i];
      if (n?.hopo && t >= n.t && this.matches(n)) { this.hammered = true; this.strike(i, 0); }
    }

    while (this.head < this.notes.length) {
      const i = this.head;
      if (this.state[i] === PENDING) {
        if (t <= this.notes[i].t + this.window) break;
        this.fail(i);
      }
      this.head++;
    }

    if (this.holding >= 0) {
      const n = this.notes[this.holding];
      if (t >= n.t + n.len) this.endHold(n.t + n.len, true);
    }
  }

  // --- tapping -------------------------------------------------------------

  private tap(lane: number, t: number): void {
    const bit = 1 << lane;
    let best = -1;
    for (let i = this.head; i < this.notes.length && this.notes[i].t - t <= this.window; i++) {
      const n = this.notes[i];
      if (this.state[i] !== PENDING || t - n.t > this.window || !(n.frets & bit)) continue;
      if ((this.tapped.get(i)?.mask ?? 0) & bit) continue;
      if (best < 0) best = i;
      else {
        // Normally the earlier note, unless the player has plainly moved on to the next.
        if (Math.abs(t - n.t) + 0.03 < Math.abs(t - this.notes[best].t)) best = i;
        break;
      }
    }
    if (best < 0) { this.on.stray(t, lane); return; }
    const n = this.notes[best], off = t - n.t;
    if (n.frets === bit) { this.strike(best, off); return; }
    const got = this.tapped.get(best) ?? { mask: 0, off: 0 };
    if (Math.abs(off) >= Math.abs(got.off)) got.off = off;
    got.mask |= bit;
    this.tapped.set(best, got);
    if (got.mask === n.frets) { this.tapped.delete(best); this.strike(best, got.off); }
  }

  // --- strumming -----------------------------------------------------------

  /** Do the fingers fit? Chords must be exact; a single note only needs the highest finger right. */
  private matches(n: Note): boolean {
    if (fretCount(n.frets) > 1) return this.held === n.frets;
    return this.held >= n.frets && this.held < n.frets << 1;
  }

  private next(from: number): number {
    let i = from;
    while (i < this.notes.length && this.state[i] !== PENDING) i++;
    return i;
  }

  /** Try to play whatever the fingers are on. */
  private pick(t: number): boolean {
    for (let i = this.next(this.head); i < this.notes.length && this.notes[i].t - t <= this.window; i = this.next(i + 1)) {
      if (t - this.notes[i].t > this.window || !this.matches(this.notes[i])) continue;
      this.hammered = false;
      this.strike(i, t - this.notes[i].t);
      return true;
    }
    return false;
  }

  /** The fingers moved: a waiting strum may now connect, or a hammer-on may sound. */
  private fretted(t: number): void {
    if (this.strumAt > -Infinity && t - this.strumAt <= STRUM_GRACE) {
      if (this.pick(t)) this.strumAt = -Infinity;
      return;
    }
    if (!this.chain) return;
    const i = this.next(this.head);
    const n = this.notes[i];
    if (!n?.hopo || Math.abs(t - n.t) > this.window || !this.matches(n)) return;
    this.hammered = true;
    this.strike(i, t - n.t);
  }

  private failStrum(): void {
    if (this.strumAt === -Infinity) return;
    const t = this.strumAt;
    this.strumAt = -Infinity;
    this.chain = false;
    this.dropHold(t);
    this.on.stray(t, -1);
  }

  // --- outcomes ------------------------------------------------------------

  private strike(i: number, off: number): void {
    const n = this.notes[i], t = n.t + off;
    // Anything skipped on the way here is gone.
    for (let k = this.head; k < i; k++) if (this.state[k] === PENDING) this.fail(k);
    if (this.holding >= 0) { const h = this.notes[this.holding]; this.endHold(Math.min(t, h.t + h.len), t >= h.t + h.len - HOLD_GRACE); }
    this.state[i] = HIT;
    this.chain = true;
    this.lastHit = t;
    this.strumAt = -Infinity;
    this.on.hit(i, off);
    if (n.len > 0) {
      this.holding = i;
      if (!this.keepsHold(n)) this.dropHold(t); // already let go
    }
  }

  private fail(i: number): void {
    this.state[i] = MISSED;
    this.tapped.delete(i);
    this.chain = false;
    this.on.miss(i);
  }

  private keepsHold(n: Note): boolean {
    // On glass, keeping one finger of a chord down is enough.
    return this.style === "tap" ? (this.held & n.frets) !== 0 : this.matches(n);
  }

  private dropHold(t: number): void {
    if (this.holding < 0) return;
    const n = this.notes[this.holding], end = n.t + n.len;
    this.endHold(Math.min(t, end), t >= end - HOLD_GRACE);
  }

  private endHold(t: number, finished: boolean): void {
    const i = this.holding;
    this.holding = -1;
    this.on.holdEnd(i, finished ? this.notes[i].t + this.notes[i].len : t, finished);
  }
}
