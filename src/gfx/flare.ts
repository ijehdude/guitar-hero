/**
 * Which hits get the full fire: the first after a gap, and those on the beat, but never more than three a second.
 * A fast run would otherwise make ten big flashes a second, which can set off a seizure. The rest get a small flame.
 */
export class Flare {
  private hit = -9;
  private full = -9;
  private readonly stride: number;
  /** `stride`: beats between two pulses of the lights */
  constructor(stride: number) { this.stride = stride; }

  /** `beat` is the place on the grid, `clock` is in seconds. */
  next(beat: number, clock: number): boolean {
    const off = Math.abs(beat / this.stride - Math.round(beat / this.stride)) * this.stride, gap = clock - this.hit;
    this.hit = clock;
    if (clock - this.full < 0.34 || (off > 0.2 && gap < 0.3)) return false;
    this.full = clock;
    return true;
  }
}
