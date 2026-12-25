/** Plays a song and lets the performance shape it: your guitar drops out when you miss and bends when you whammy. */
import { audio, master } from "./context.ts";
import { HeardClock } from "./clock.ts";

export interface Tracks {
  /** the whole band, or the finished record when there are no stems */
  band: AudioBuffer;
  /** your part alone, for songs that have it */
  guitar?: AudioBuffer;
}

const WOBBLE = 0.012; // both stems run through this much delay, so the guitar's can swing around it

export class Player {
  readonly duration: number;
  playing = false;
  private readonly ctx = audio();
  private readonly clock = new HeardClock(this.ctx);
  private readonly tracks: Tracks;
  private readonly rate: number;
  private readonly bus: GainNode;
  private readonly guitar: GainNode;
  private readonly carve: BiquadFilterNode[] = [];
  private readonly bend: GainNode;
  private readonly lfo: OscillatorNode;
  private readonly bandIn: AudioNode;
  private readonly guitarIn: AudioNode;
  private sources: AudioBufferSourceNode[] = [];
  private zero = 0; // context time at which song time was 0
  private stoppedAt = 0;
  private muted = false;

  /** `rate` maps buffer seconds to song seconds, for tracks already stretched for practice */
  constructor(tracks: Tracks, volume = 1, rate = 1) {
    const c = this.ctx;
    this.tracks = tracks;
    this.rate = rate;
    this.duration = tracks.band.duration * rate;
    this.bus = c.createGain();
    this.bus.gain.value = volume;
    this.bus.connect(master());
    this.guitar = c.createGain();
    this.guitar.connect(this.bus);
    const gd = c.createDelay(0.05), bd = c.createDelay(0.05);
    gd.delayTime.value = bd.delayTime.value = WOBBLE;
    gd.connect(this.guitar);
    this.guitarIn = gd;
    this.lfo = c.createOscillator();
    this.lfo.frequency.value = 6;
    this.bend = c.createGain();
    this.bend.gain.value = 0;
    this.lfo.connect(this.bend).connect(gd.delayTime);
    this.lfo.start();
    this.bandIn = bd;
    if (tracks.guitar) bd.connect(this.bus);
    else {
      // No separate guitar to silence, so hollow out the range where guitars live.
      let node: AudioNode = bd;
      for (const [f, q] of [[620, 0.6], [1500, 0.6], [3000, 0.8]]) {
        const b = c.createBiquadFilter();
        b.type = "peaking"; b.frequency.value = f; b.Q.value = q; b.gain.value = 0;
        node.connect(b);
        node = b;
        this.carve.push(b);
      }
      node.connect(this.guitar);
    }
  }

  /** Song time `from` will be heard `lead` seconds from now. */
  play(from: number, lead = 0.15, fade = 0): void {
    this.halt();
    const c = this.ctx, at = c.currentTime + lead;
    this.zero = at - from / this.rate + WOBBLE;
    this.clock.reset();
    const off = Math.max(0, from / this.rate), when = at + Math.max(0, -from / this.rate);
    for (const [buffer, node] of [[this.tracks.band, this.bandIn], [this.tracks.guitar, this.guitarIn]] as const) {
      if (!buffer || off >= buffer.duration) continue;
      const s = c.createBufferSource();
      s.buffer = buffer;
      const g = c.createGain();
      g.gain.setValueAtTime(fade ? 0.0001 : 1, when);
      if (fade) g.gain.exponentialRampToValueAtTime(1, when + fade);
      s.connect(g).connect(node);
      s.start(when, off);
      this.sources.push(s);
    }
    this.playing = true;
    this.setGuitar(true, true);
  }

  /** Silence at once. Returns the song time it stopped at. */
  pause(): number {
    if (this.playing) { this.stoppedAt = this.time(performance.now()); this.halt(); }
    return this.stoppedAt;
  }

  fadeOut(seconds: number): void {
    const t = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setValueAtTime(this.bus.gain.value, t);
    this.bus.gain.linearRampToValueAtTime(0, t + seconds);
  }

  /** The record slowing to a stop, for a failed song. */
  windDown(seconds: number): void {
    const t = this.ctx.currentTime;
    for (const s of this.sources) { s.playbackRate.setValueAtTime(1, t); s.playbackRate.exponentialRampToValueAtTime(0.08, t + seconds); }
    this.fadeOut(seconds);
  }

  update(now: number): void { this.clock.update(now); }

  /** Song time being heard at a performance.now() moment. */
  time(perf: number): number {
    return this.playing ? (this.clock.at(perf) - this.zero) * this.rate : this.stoppedAt;
  }

  /** The AudioContext moment at which song time `t` leaves for the speakers. */
  when(t: number): number { return this.zero + t / this.rate; }

  setGuitar(on: boolean, now = false): void {
    if (this.muted === !on && !now) return;
    this.muted = !on;
    const t = this.ctx.currentTime, k = now ? 0.001 : on ? 0.006 : 0.018;
    this.guitar.gain.setTargetAtTime(on ? 1 : this.tracks.guitar ? 0.06 : 0.72, t, k);
    for (const b of this.carve) b.gain.setTargetAtTime(on ? 0 : -13, t, k);
  }

  /** 0 rest to 1 bar fully down */
  whammy(v: number): void { this.bend.gain.setTargetAtTime(v * 0.0011, this.ctx.currentTime, 0.03); }

  dispose(): void {
    this.halt();
    this.lfo.stop();
    this.bus.disconnect();
  }

  private halt(): void {
    for (const s of this.sources) { try { s.stop(); } catch { /* never started */ } s.disconnect(); }
    this.sources = [];
    this.playing = false;
  }
}
