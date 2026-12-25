/**
 * Plucked strings by digital waveguide (extended Karplus-Strong): a delay line one
 * period long, a loss filter for the string's decay, and combs for where it is
 * picked and where the pickup sits. Hammer-ons, slides, bends and vibrato retune
 * the same ringing string rather than starting a new one.
 */
import { type Rand } from "./util.ts";

export interface PitchPoint { at: number; midi: number; glide: number; hit: number }

export interface Pluck {
  start: number; // seconds
  end: number; // seconds, when the hand damps it
  midi: number;
  vel: number; // 0..1
  mute: number; // 0 open .. 1 heavy palm mute
  /** later pitch changes on the same string; `hit` re-energises it a little, as a hammer-on does */
  moves?: PitchPoint[];
  vibrato?: { depth: number; rate: number; delay: number };
}

export interface StringTone {
  pick: number; // pick position as a fraction of the string
  pickup: number; // pickup position
  bright: number; // 0..1
  sustain: number; // seconds to fall 60 dB, open string
}

export function pluckString(out: Float32Array, sr: number, p: Pluck, tone: StringTone, rand: Rand): void {
  const i0 = Math.round(p.start * sr);
  const tail = 0.05;
  const len = Math.min(out.length - i0, Math.ceil((p.end - p.start + tail) * sr));
  if (len <= 0 || i0 < 0) return;
  const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  const lowest = Math.min(p.midi, ...(p.moves?.map((m) => m.midi) ?? [])) - 1;
  const size = Math.ceil(sr / hz(lowest)) + 8;
  const line = new Float32Array(size);

  // The pluck itself: a displaced string (soft edge) plus a little pick scrape.
  const f0 = hz(p.midi);
  const N = sr / f0;
  const n0 = Math.floor(N);
  const soft = 0.18 + 0.5 * (1 - tone.bright) + 0.3 * p.mute + 0.25 * (1 - p.vel);
  let lp = 0, lp2 = 0, mean = 0;
  const e = new Float32Array(n0);
  const pk = Math.max(2, Math.round(tone.pick * n0));
  for (let i = 0; i < n0; i++) {
    const tri = i < pk ? i / pk : 1 - (i - pk) / (n0 - pk);
    const raw = (tri - 0.5) * 0.9 + (rand() * 2 - 1) * 0.85;
    lp += (raw - lp) * (1 - soft * 0.8);
    lp2 += (lp - lp2) * (1 - soft * 0.45);
    e[i] = lp2;
  }
  let pow = 0;
  for (let i = 0; i < n0; i++) { const v = e[i] - 0.9 * e[(i - pk + n0) % n0]; line[i] = v; mean += v; }
  mean /= n0;
  for (let i = 0; i < n0; i++) { line[i] -= mean; pow += line[i] * line[i]; }
  const norm = ((0.35 + 0.65 * p.vel) * 0.32) / Math.sqrt(pow / n0 + 1e-9);
  for (let i = 0; i < n0; i++) line[i] *= norm;

  let w = n0; // write index
  let z1 = 0;
  let cur = p.midi, from = p.midi, to = p.midi, glideAt = 0, glideLen = 1, mi = 0;
  const damp0 = 0.06 + 0.3 * (1 - tone.bright) + 0.42 * p.mute;
  const life = tone.sustain * (1 - p.mute) + 0.2 * p.mute;
  let period = N, loss = 1, a = damp0, tap = 0;
  const release = Math.round((p.end - p.start) * sr);
  const moves = p.moves ?? [];
  const vib = p.vibrato;
  const BL = 32;

  for (let i = 0; i < len; i++) {
    if (i % BL === 0) {
      const t = i / sr;
      while (mi < moves.length && t >= moves[mi].at - p.start) {
        const m = moves[mi++];
        from = cur; to = m.midi; glideAt = i; glideLen = Math.max(1, m.glide * sr);
        if (m.hit > 0) {
          const f = hz(to), k = Math.floor(sr / f);
          for (let j = 0; j < k; j++) line[(w - 1 - j + size * 2) % size] += (rand() * 2 - 1) * 0.05 * m.hit + 0.1 * m.hit * Math.sin((2 * Math.PI * j) / k);
        }
      }
      const g = Math.min(1, (i - glideAt) / glideLen);
      cur = from + (to - from) * g * g * (3 - 2 * g);
      let m = cur;
      if (vib && t > vib.delay) m += vib.depth * Math.min(1, (t - vib.delay) / 0.25) * Math.sin(2 * Math.PI * vib.rate * (t - vib.delay));
      const f = hz(m);
      // Higher notes circulate more often, so each pass must take less away.
      a = Math.min(0.75, damp0 * Math.pow(Math.min(1, 150 / f), 0.35));
      const t60 = i > release ? 0.045 : life * Math.pow(Math.min(1, 220 / f), 0.25);
      loss = Math.pow(10, -3 / (f * t60));
      period = sr / f - a / (1 - a) - 1; // minus the loss filter's own delay
      tap = tone.pickup * period;
    }
    // Third-order Lagrange read keeps the top end steady while pitch bends.
    const r = w - period - 1;
    const ri = Math.floor(r), d = r - ri + 1;
    const x0 = line[(ri - 1 + size * 2) % size], x1 = line[(ri + size * 2) % size], x2 = line[(ri + 1 + size * 2) % size], x3 = line[(ri + 2 + size * 2) % size];
    const dm1 = d - 1, dm2 = d - 2, dm3 = d - 3;
    const y = (-dm1 * dm2 * dm3 * x0) / 6 + (d * dm2 * dm3 * x1) / 2 - (d * dm1 * dm3 * x2) / 2 + (d * dm1 * dm2 * x3) / 6;
    z1 = (1 - a) * y + a * z1;
    const v = z1 * loss;
    line[w % size] = v;
    const pu = line[(w - Math.round(tap) + size * 2) % size];
    out[i0 + i] += v - 0.82 * pu;
    if (++w >= size) w -= size;
  }
}
