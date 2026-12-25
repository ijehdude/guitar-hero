/** Plays a score: every part becomes audio, split into your guitar and everyone else. */
import { amplify } from "../dsp/amp.ts";
import { renderDrums, type Hit } from "../dsp/drums.ts";
import { pluckString, type Pluck, type StringTone } from "../dsp/strings.ts";
import { biquad, compress, db, midiHz, mixInto, reverb, rng, stereo, type Stereo } from "../dsp/util.ts";
import { barSteps, drumHits, LEAD_IN, parsePart, songBars, stepSeconds, type SectionScore, type SongScore, type Token } from "./score.ts";

/** Independent layers, so workers can render them side by side. */
export const LAYERS = ["drums", "bass", "left", "right", "lead", "keys"] as const;
export type Layer = (typeof LAYERS)[number];
export interface LayerAudio { guitar?: Stereo; band?: Stereo }
export interface Span { from: number; bars: number }

interface Placed { sec: SectionScore; bar: number }

function place(s: SongScore, span?: Span): { list: Placed[]; seconds: number; shift: number } {
  let bar = 0;
  const list: Placed[] = [];
  for (const sec of s.sections) { list.push({ sec, bar }); bar += sec.bars; }
  const barSec = stepSeconds(s) * barSteps(s);
  if (!span) return { list, seconds: LEAD_IN + songBars(s) * barSec + 2.6, shift: 0 };
  return { list, seconds: span.bars * barSec + 0.6, shift: span.from * barSec };
}

const DETUNE = { left: -0.035, right: 0.04, lead: 0 };

/** Turn notation into plucks, with the small looseness of real hands. */
function perform(tokens: Token[], t0: number, st: number, seed: number, detune: number, loose: number): Pluck[] {
  const r = rng(seed);
  const out: Pluck[] = [];
  let last: Pluck | null = null;
  tokens.forEach((k, i) => {
    if (!k.midis.length) { last = null; return; }
    const human = (r() - 0.5) * 2 * loose;
    const start = Math.max(0.001, t0 + k.step * st + human);
    const nextStart = t0 + (k.step + k.len) * st;
    const gap = k.mute ? Math.min(0.02, k.len * st * 0.12) : k.accent && k.len <= 2 ? 0.03 : 0.008;
    const end = k.dead ? start + 0.04 : nextStart - gap;
    const next = tokens[i + 1];
    if (k.legato && last && !k.chord) {
      const p: Pluck = last;
      (p.moves ??= []).push({ at: start, midi: k.root + detune, glide: 0.006, hit: 0.5 });
      if (k.bend) p.moves.push({ at: start + 0.06, midi: k.root + k.bend + detune, glide: 0.12, hit: 0 });
      p.end = end;
      if (k.vibrato) p.vibrato = { depth: 0.24, rate: 5.6, delay: start - p.start + 0.16 };
      return;
    }
    const vel = Math.min(1, (k.accent ? 1 : 0.82) + (r() - 0.5) * 0.12) * (k.mute ? 0.92 : 1);
    k.midis.forEach((m, j) => {
      const p: Pluck = {
        start: start + j * (k.mute ? 0.0012 : 0.0032) * (0.7 + 0.6 * r()), end, midi: m + detune + (r() - 0.5) * 0.03,
        vel: vel * (j === 0 ? 1 : 0.86), mute: k.dead ? 1 : k.mute ? 0.86 : 0,
      };
      if (k.bend) p.moves = [{ at: start + Math.min(0.07, k.len * st * 0.25), midi: m + k.bend + detune, glide: 0.13, hit: 0 }];
      if (k.vibrato) p.vibrato = { depth: 0.24, rate: 5.4 + r() * 0.5, delay: 0.18 };
      out.push(p);
      last = k.midis.length === 1 && next ? p : null;
    });
  });
  return out;
}

export function renderLayer(s: SongScore, layer: Layer, sr: number, span?: Span): LayerAudio {
  const { list, seconds, shift } = place(s, span);
  const n = Math.ceil(seconds * sr);
  const st = stepSeconds(s), steps = barSteps(s);
  const at = (bar: number) => LEAD_IN + bar * steps * st - shift;
  const inside = (p: { start: number }) => p.start >= 0 && p.start < seconds;

  if (layer === "drums") {
    const hits: Hit[] = [];
    const r = rng(91);
    for (const { sec, bar } of list) for (const h of drumHits(s, sec, bar)) hits.push({ ...h, t: h.t - shift + (r() - 0.5) * 0.004, vel: h.vel * (0.94 + r() * 0.08) });
    const band = renderDrums(hits.filter((h) => h.t >= 0 && h.t < seconds), seconds, sr, s.tone.kit);
    return { band: scale(band, 0.86) };
  }

  if (layer === "bass") {
    const dry = new Float32Array(n);
    const tone: StringTone = { pick: 0.11, pickup: 0.19, bright: 0.62, sustain: 5 };
    const r = rng(17);
    for (const { sec, bar } of list) {
      if (!sec.bass) continue;
      for (const p of perform(bassPart(sec, steps, s.div), at(bar), st, 50 + bar, 0, 0.003)) if (inside(p)) pluckString(dry, sr, p, tone, r);
    }
    // Two paths, as on most records: the clean low end, and a driven one for the grit.
    const low = Float32Array.from(dry);
    biquad(low, sr, "lp", 260, 0.7); biquad(low, sr, "hp", 38, 0.7);
    compress([low], sr, { threshold: -24, ratio: 5, attack: 0.008, release: 0.12, makeup: 8 });
    const grit = amplify(dry, sr, { drive: 22, tight: 150, push: 3, cab: "bass", level: 0.2 });
    const out = stereo(n);
    for (let i = 0; i < n; i++) out[0][i] = out[1][i] = low[i] * 0.95 + grit[i] * 0.6;
    return { band: out };
  }

  if (layer === "keys") return { band: renderKeys(s, list, n, sr, at, inside) };

  // --- guitars: each part goes to your stem or the band's, section by section
  const mine = new Float32Array(n), theirs = new Float32Array(n), cleanMine = new Float32Array(n), cleanTheirs = new Float32Array(n);
  let usedMine = false, usedTheirs = false, usedClean = false;
  const r = rng(layer === "left" ? 5 : layer === "right" ? 23 : 71);
  const electric: StringTone = { pick: 0.13, pickup: 0.07, bright: 0.8, sustain: 7 };
  const soloTone: StringTone = { pick: 0.17, pickup: 0.11, bright: 0.78, sustain: 11 };
  const cleanTone: StringTone = { pick: 0.2, pickup: 0.23, bright: 0.72, sustain: 5 };
  for (const { sec, bar } of list) {
    if (layer === "lead") {
      for (const [src, part] of [["lead", sec.lead], ["harmony", sec.harmony]] as const) {
        if (!part) continue;
        const own = src === "lead" && sec.play === "lead";
        for (const p of perform(parsePart(part, steps, sec.bars), at(bar), st, 300 + bar, src === "harmony" ? 0.03 : 0, own ? 0.001 : 0.004)) {
          if (!inside(p)) continue;
          pluckString(own ? mine : theirs, sr, p, soloTone, r);
          if (own) usedMine = true; else usedTheirs = true;
        }
      }
      continue;
    }
    const side = layer === "left" ? "left" : "right";
    if (sec.gtr) {
      const own = sec.play === "gtr";
      for (const p of perform(parsePart(sec.gtr, steps, sec.bars), at(bar), st, 100 + bar * 3 + (side === "left" ? 0 : 1), DETUNE[side], 0.0045)) {
        if (!inside(p)) continue;
        pluckString(own ? mine : theirs, sr, p, electric, r);
        if (own) usedMine = true; else usedTheirs = true;
      }
    }
    if (sec.clean) {
      const own = sec.play === "clean";
      for (const p of perform(parsePart(sec.clean, steps, sec.bars), at(bar), st, 200 + bar * 3 + (side === "left" ? 0 : 1), DETUNE[side] * 1.6, 0.004)) {
        if (!inside(p)) continue;
        p.end += st * 1.5; // let the notes run into each other
        pluckString(own ? cleanMine : cleanTheirs, sr, p, cleanTone, r);
        usedClean = true;
      }
    }
  }

  const out: LayerAudio = {};
  const put = (dry: Float32Array, to: "guitar" | "band", clean: boolean) => {
    const dst = (out[to] ??= stereo(n));
    if (layer === "lead") {
      const wet = amplify(dry, sr, s.tone.lead);
      compress([wet], sr, { threshold: -20, ratio: 2.5, attack: 0.02, release: 0.15, makeup: 3 });
      const own = to === "guitar" ? 0.36 : 0.2;
      const send = stereo(n);
      const d = Math.round(s.tone.echo * st * sr);
      for (let i = 0; i < n; i++) {
        const e1 = i >= d ? wet[i - d] : 0, e2 = i >= 2 * d ? wet[i - 2 * d] : 0;
        const l = wet[i] + 0.2 * e1 + 0.05 * e2, q = wet[i] + 0.08 * e1 + 0.14 * e2;
        dst[0][i] += l * own; dst[1][i] += q * own;
        send[0][i] = l; send[1][i] = q;
      }
      mixInto(dst, reverb(send, sr, { decay: s.tone.hall, damp: 3800, pre: 0.028, size: 1.25 }), own * 0.2);
      return;
    }
    const pan = layer === "left" ? [1, 0.16] : [0.16, 1];
    let wet: Float32Array;
    if (clean) {
      wet = Float32Array.from(dry);
      biquad(wet, sr, "hp", 130, 0.7); biquad(wet, sr, "peak", 2600, 0.7, 4); biquad(wet, sr, "lp", 6800, 0.7);
      compress([wet], sr, { threshold: -26, ratio: 4, attack: 0.004, release: 0.18, makeup: 13 });
      const send: Stereo = layer === "left" ? [wet as Float32Array<ArrayBuffer>, new Float32Array(n)] : [new Float32Array(n), wet as Float32Array<ArrayBuffer>];
      mixInto(dst, reverb(send, sr, { decay: s.tone.hall * 1.3, damp: 4500, pre: 0.02, size: 1.2 }), 0.16);
      for (let i = 0; i < n; i++) { dst[0][i] += wet[i] * 0.3 * pan[0]; dst[1][i] += wet[i] * 0.3 * pan[1]; }
      return;
    }
    const amp = { ...s.tone.rhythm, cab: layer === "right" && s.tone.rhythm.cab === "modern" ? "vintage" as const : s.tone.rhythm.cab };
    wet = amplify(dry, sr, amp);
    const g = to === "guitar" ? 0.2 : 0.145;
    for (let i = 0; i < n; i++) { dst[0][i] += wet[i] * g * pan[0]; dst[1][i] += wet[i] * g * pan[1]; }
  };
  if (usedMine) put(mine, "guitar", false);
  if (usedTheirs) put(theirs, "band", false);
  if (usedClean) { put(cleanMine, "guitar", true); put(cleanTheirs, "band", true); }
  return out;
}

function scale(x: Stereo, g: number): Stereo { for (const c of x) for (let i = 0; i < c.length; i++) c[i] *= g; return x; }

function bassPart(sec: SectionScore, steps: number, div: number): Token[] {
  if (sec.bass !== "root" && sec.bass !== "riff") return parsePart(sec.bass!, steps, sec.bars);
  const src = parsePart(sec.gtr ?? sec.clean ?? "-/" + steps, steps, sec.bars);
  const down = (m: number) => { let x = m; while (x > 45) x -= 12; while (x < 28) x += 12; return x; };
  if (sec.bass === "riff") return src.map((k) => ({ ...k, midis: k.midis.length ? [down(k.root)] : [], root: down(k.root), chord: false, legato: false, bend: 0, vibrato: false }));
  const pulse = div === 4 ? 2 : 1;
  const out: Token[] = [];
  let root = NaN;
  for (let i = 0; i < sec.bars * steps; i += pulse) {
    const k = src.find((q) => q.step <= i && i < q.step + q.len);
    if (k?.midis.length) root = down(k.root);
    if (Number.isNaN(root)) continue;
    out.push({ step: i, len: pulse, midis: [root], root, chord: false, mute: false, vibrato: false, accent: i % steps === 0, legato: false, dead: false, bend: 0 });
  }
  return out;
}

const CHORD = /^([A-G])([#b]?)(m|maj7|m7|7|sus2|sus4|5)?$/;
function voicing(name: string): number[] {
  const m = CHORD.exec(name);
  if (!m) throw new Error(`Unknown chord "${name}"`);
  const pc = ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 } as Record<string, number>)[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  const iv = { "": [0, 4, 7], m: [0, 3, 7], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10], sus2: [0, 2, 7], sus4: [0, 5, 7], 5: [0, 7] }[m[3] ?? ""]!;
  // Keep every chord near middle C so changes move by step, not by leap.
  return iv.map((i) => { let x = 48 + ((pc + i) % 12); if (x < 55) x += 12; return x; }).sort((a, b) => a - b);
}

function renderKeys(s: SongScore, list: Placed[], n: number, sr: number, at: (bar: number) => number, inside: (p: { start: number }) => boolean): Stereo {
  const out = stereo(n);
  const st = stepSeconds(s), steps = barSteps(s);
  const organ = new Float32Array(n), pad = stereo(n), arp = new Float32Array(n);
  let hasOrgan = false, hasPad = false, hasArp = false;
  const r = rng(33);
  for (const { sec, bar } of list) {
    for (const kind of ["organ", "pad"] as const) {
      if (!sec[kind]) continue;
      const cells = sec[kind]!.trim().split(/\s+/).map((c) => c.split(","));
      for (let b = 0; b < sec.bars; b++) {
        const cell = cells[b % cells.length];
        cell.forEach((name, j) => {
          if (name === "-") return;
          const len = (steps / cell.length) * st, start = at(bar + b) + j * len;
          if (!inside({ start }) ) return;
          const a = Math.round(start * sr), m = Math.min(n - a, Math.round((len + (kind === "pad" ? 0.35 : 0.02)) * sr));
          for (const midi of voicing(name)) {
            const f = midiHz(midi);
            if (kind === "organ") {
              hasOrgan = true;
              // Drawbars 16', 8', 5 1/3', 4' and a touch of percussion.
              const bars: [number, number][] = [[0.5, 0.5], [1, 1], [1.5, 0.55], [2, 0.6], [3, 0.18], [4, 0.14]];
              for (const [mul, g] of bars) {
                const w = (2 * Math.PI * f * mul) / sr; let ph = r() * 6.28;
                for (let i = 0; i < m; i++) { ph += w; organ[a + i] += Math.sin(ph) * g * 0.07 * Math.min(1, i / 180) * Math.min(1, (m - i) / 700); }
              }
            } else {
              hasPad = true;
              for (let v = 0; v < 4; v++) {
                const w = (f * Math.pow(2, ((v - 1.5) * 0.09 + (r() - 0.5) * 0.02) / 12)) / sr, ch = pad[v & 1]; let ph = r();
                const at60 = 0.09 * sr, rel = 0.4 * sr;
                for (let i = 0; i < m; i++) {
                  ph += w; if (ph >= 1) ph -= 1;
                  let saw = 2 * ph - 1;
                  if (ph < w) { const x = ph / w - 1; saw += x * x; } else if (ph > 1 - w) { const x = (ph - 1) / w + 1; saw -= x * x; }
                  ch[a + i] += saw * 0.035 * Math.min(1, i / at60) * Math.min(1, (m - i) / rel);
                }
              }
            }
          }
        });
      }
    }
    if (sec.arp) {
      hasArp = true;
      for (const k of parsePart(sec.arp, steps, sec.bars)) {
        const start = at(bar) + k.step * st;
        if (!k.midis.length || !inside({ start })) continue;
        const a = Math.round(start * sr), m = Math.min(n - a, Math.round(Math.max(0.12, k.len * st * 1.1) * sr));
        for (const midi of k.midis) {
          const f = midiHz(midi);
          let ph = 0, ph2 = 0.3, lp = 0, lp2 = 0;
          for (let i = 0; i < m; i++) {
            const e = Math.exp(-i / (0.11 * sr));
            ph += f / sr; if (ph >= 1) ph -= 1;
            ph2 += (f * 1.006) / sr; if (ph2 >= 1) ph2 -= 1;
            const c = Math.min(0.9, ((500 + 4200 * e) * 6.283) / sr);
            const q = (ph < 0.32 ? 1 : -1) * 0.5 + (2 * ph2 - 1) * 0.5;
            lp += (q - lp) * c; lp2 += (lp - lp2) * c;
            arp[a + i] += lp2 * 0.16 * (0.25 + 0.75 * e) * Math.min(1, i / 60) * Math.min(1, (m - i) / 400);
          }
        }
      }
    }
  }
  if (hasOrgan) {
    // A rotating speaker: pitch and loudness wobble in opposite phase between the ears.
    const wet = amplify(organ, sr, { drive: 8, tight: 90, push: 0, cab: "vintage", level: 0.5 });
    for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) {
      const lfo = Math.sin((2 * Math.PI * 6.1 * i) / sr + c * 2.2);
      const d = 60 + 26 * lfo, j = i - Math.floor(d), f = d - Math.floor(d);
      const v = j > 0 ? wet[j] * (1 - f) + wet[j - 1] * f : 0;
      out[c][i] += v * (0.78 + 0.22 * lfo) * 0.4;
    }
  }
  if (hasPad) { for (const c of pad) { biquad(c, sr, "lp", 2300, 0.7); biquad(c, sr, "hp", 210, 0.7); } mixInto(out, pad, 0.6); }
  if (hasArp) {
    biquad(arp, sr, "hp", 240, 0.7);
    const d = Math.round(3 * st * sr);
    for (let i = 0; i < n; i++) { out[0][i] += (arp[i] + 0.34 * (i >= d ? arp[i - d] : 0)) * 0.55; out[1][i] += (arp[i] + 0.34 * (i >= 2 * d ? arp[i - 2 * d] : 0)) * 0.55; }
  }
  if (hasOrgan || hasPad || hasArp) mixInto(out, reverb(out, sr, { decay: s.tone.hall, damp: 5000, pre: 0.015 }), 0.16);
  return out;
}

export interface Stems { guitar: Stereo; band: Stereo }

/** Sum the layers and master them. Gain moves are computed on the full mix but applied to both stems alike. */
export function mixdown(layers: LayerAudio[], sr: number): Stems {
  const n = layers.find((l) => l.band ?? l.guitar)!.band?.[0].length ?? layers.find((l) => l.guitar)!.guitar![0].length;
  const guitar = stereo(n), band = stereo(n);
  for (const l of layers) { if (l.guitar) mixInto(guitar, l.guitar, 1); if (l.band) mixInto(band, l.band, 1); }
  for (const s of [guitar, band]) for (const c of s) {
    biquad(c, sr, "hp", 32, 0.7);
    biquad(c, sr, "peak", 1700, 0.5, -1.5);
    biquad(c, sr, "highshelf", 7000, 0.7, 1);
  }
  // Bring the whole mix to a steady loudness, then hold the peaks under full scale.
  let e = 0, m = 0;
  for (let i = 0; i < n; i += 4) { const v = (guitar[0][i] + band[0][i] + guitar[1][i] + band[1][i]) / 2; if (Math.abs(v) > 0.01) { e += v * v; m++; } }
  const g = db(-14.5) / Math.sqrt(e / Math.max(1, m));
  const look = Math.round(sr * 0.003), rel = Math.exp(-1 / (sr * 0.08)), ceil = 0.94;
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = Math.max(Math.abs(guitar[0][i] + band[0][i]), Math.abs(guitar[1][i] + band[1][i])) * g;
    need[i] = p > ceil ? ceil / p : 1;
  }
  let gain = 1;
  // Sliding minimum over the look-ahead window, then a smooth recovery.
  const dq = new Int32Array(n); let head = 0, tail = 0;
  const env = new Float32Array(n);
  for (let i = 0; i < n + look; i++) {
    if (i < n) { while (tail > head && need[dq[tail - 1]] >= need[i]) tail--; dq[tail++] = i; }
    const j = i - look;
    if (j < 0) continue;
    while (dq[head] < j) head++;
    const target = need[dq[head]];
    gain = target < gain ? target + (gain - target) * 0.94 : 1 + (gain - 1) * rel;
    if (gain > target) gain = Math.min(gain, target + (gain - target) * 0.94);
    env[j] = gain * g;
  }
  for (const s of [guitar, band]) for (const c of s) for (let i = 0; i < n; i++) c[i] *= env[i];
  return { guitar, band };
}

export function renderSong(s: SongScore, sr: number, span?: Span): Stems {
  return mixdown(LAYERS.map((l) => renderLayer(s, l, sr, span)), sr);
}
