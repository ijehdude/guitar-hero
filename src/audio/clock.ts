/**
 * What moment of the song is coming out of the speakers right now?
 *
 * AudioContext time advances in lumps and is ahead of what is heard. The performance
 * clock is smooth but drifts. This follows the difference between the two slowly,
 * so notes glide without jitter and stay locked to the sound for the whole song.
 */
export class HeardClock {
  private offset = NaN;
  private away = 0;
  private readonly ctx: AudioContext;
  constructor(ctx: AudioContext) { this.ctx = ctx; }

  private measure(now: number): number {
    const s = this.ctx.getOutputTimestamp?.();
    if (s?.contextTime && s.performanceTime && Math.abs(now - s.performanceTime) < 400) return s.contextTime - s.performanceTime / 1000;
    return this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0) - now / 1000;
  }

  /** Call once per frame. */
  update(now: number): void {
    if (this.ctx.state !== "running") return;
    const m = this.measure(now), e = m - this.offset;
    if (Number.isNaN(e)) { this.offset = m; return; }
    // One odd reading is noise. Several in a row is a real change, such as new headphones.
    if (Math.abs(e) > 0.03) { if (++this.away > 12) { this.offset = m; this.away = 0; } return; }
    this.away = 0;
    this.offset += e * 0.04;
  }

  /** Context time being heard at a performance.now() moment. */
  at(perf: number): number { return perf / 1000 + (Number.isNaN(this.offset) ? this.measure(perf) : this.offset); }

  reset(): void { this.offset = NaN; this.away = 0; }
}
