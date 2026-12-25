/**
 * Trades resolution for smoothness, but only where that is a trade. Slow frames can mean a graphics chip
 * that is out of breath, or a browser that will not go any faster, as on a phone saving power. So before
 * giving anything up it takes a short look at half size: if that is no quicker, sharpness was not the cost.
 */
export const STEPS = [1, 0.85, 0.72, 0.6, 0.5, 0.42];
const PROBE = 4, FULL = 1 / 60, SLOW = 1.27;

/** The pace this device is known to be held to, remembered from song to song. */
let known = FULL;

export class Pace {
  step = 0;
  private limit = known;
  private mode: "watch" | "probe" = "watch";
  private wait = 0.9; // the first second is shaders warming up
  private sum = 0;
  private n = 0;
  private ref = 0;
  private back = 0;
  private proven = false; // that fewer pixels do help, in the slow patch we are in

  get scale(): number { return STEPS[this.step]; }

  /** Tell it how long each frame took, in seconds. True when the picture should change size. */
  feed(dt: number): boolean {
    if (this.wait > 0) { this.wait -= dt; return false; }
    this.sum += dt;
    this.n++;
    if (this.sum < 0.55) return false;
    const mean = this.sum / this.n;
    this.sum = this.n = 0;

    if (this.mode === "probe") {
      this.mode = "watch";
      if (mean > this.ref * 0.88) { this.hold(mean); return this.go(this.back, 0.3); }
      this.proven = true;
      return this.go(this.back + 1, 0.3);
    }
    if (mean < this.limit * 0.8) this.hold(Math.max(FULL, mean)); // no longer held back
    if (mean <= this.limit * SLOW) { this.proven = false; return false; }
    if (this.step >= STEPS.length - 1) return false;
    if (this.proven || this.step >= PROBE - 1) return this.go(this.step + 1, 0.3);
    this.mode = "probe";
    this.ref = mean;
    this.back = this.step;
    return this.go(PROBE, 0.25);
  }

  private hold(pace: number): void { this.limit = known = pace; }
  private go(step: number, wait: number): boolean { const moved = step !== this.step; this.step = step; this.wait = wait; return moved; }
}
