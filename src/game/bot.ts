/** Plays a chart by itself: for demos, for watching a solo before trying it, and for tests. */
import type { Note } from "../chart/types.ts";
import type { Judge, Style } from "./judge.ts";

export class Bot {
  private i = 0;
  private down: { mask: number; until: number } | null = null;
  private readonly notes: readonly Note[];
  private readonly style: Style;
  private readonly aim: (i: number) => number;

  /** `aim` returns the timing error for each note, in seconds */
  constructor(notes: readonly Note[], style: Style, aim: (i: number) => number = () => 0) {
    this.notes = notes;
    this.style = style;
    this.aim = aim;
  }

  skipTo(t: number): void { while (this.i < this.notes.length && this.notes[this.i].t < t) this.i++; }

  /** Feed the judge everything due up to `t`, in order. */
  play(judge: Judge, t: number, seen?: (lane: number, down: boolean) => void): void {
    const lift = (at: number) => {
      if (!this.down) return;
      for (let l = 0; l < 5; l++) if (this.down.mask >> l & 1) { judge.release(l, at); seen?.(l, false); }
      this.down = null;
    };
    for (;;) {
      const n = this.notes[this.i];
      const at = n ? n.t + this.aim(this.i) : Infinity;
      if (this.down && this.down.until <= Math.min(at, t)) { lift(this.down.until); continue; }
      if (!n || at > t) return;
      lift(at - 0.004);
      for (let l = 0; l < 5; l++) if (n.frets >> l & 1) { judge.press(l, at - (this.style === "strum" && !n.hopo ? 0.002 : 0)); seen?.(l, true); }
      if (this.style === "strum" && judge.state[this.i] === 0) judge.strum(at);
      const next = this.notes[this.i + 1];
      this.down = { mask: n.frets, until: Math.min(at + Math.max(0.07, n.len + 0.02), next ? next.t - 0.012 : Infinity) };
      this.i++;
    }
  }
}
