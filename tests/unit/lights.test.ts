import { test } from "node:test";
import assert from "node:assert/strict";
import type { SongMap } from "../../src/chart/types.ts";
import { Mood } from "../../src/game/mood.ts";
import { Flare } from "../../src/gfx/flare.ts";

const LIMIT = 3; // flashes in any second. More can set off a seizure
const song = (bpm: number): SongMap => {
  const n = 2000, level = () => Float32Array.from({ length: n }, (_, i) => 0.5 + 0.5 * Math.sin(i * 1.7));
  return { duration: 60, bpm, beats: Array.from({ length: bpm + 2 }, (_, i) => (i * 60) / bpm), bars: [], events: [], sections: [], levels: { rate: 25, low: level(), mid: level(), high: level() } };
};
/** The most that fall into any one second. */
const worst = (at: number[]) => Math.max(...at.map((t) => at.filter((x) => x >= t && x < t + 1).length));

test("however fast the song, the lights pulse no more than three times a second, and only fade in between", () => {
  for (const bpm of [48, 66, 116, 128, 145, 150, 184, 220, 300, 400]) {
    const m = new Mood(song(bpm)), pulses: number[] = [];
    let was = m.kick(0);
    for (let beat = 0.01; beat < 60; beat += 0.01) { const k = m.kick(beat); if (k > was) pulses.push((beat * 60) / bpm); was = k; }
    assert.ok(pulses.length > 5, `${bpm} bpm: they do pulse`);
    assert.ok(worst(pulses) <= LIMIT, `${bpm} bpm: ${worst(pulses)} pulses in a second`);
  }
});

test("however fast the playing, no more than three big flames a second", () => {
  for (const bpm of [66, 128, 150, 184, 260]) for (const perBeat of [0.5, 1, 1.5, 2, 3, 4, 8]) {
    const f = new Flare(new Mood(song(bpm)).stride), lit: number[] = [], all = Math.floor((20 * bpm * perBeat) / 60);
    for (let i = 0; i < all; i++) { const beat = i / perBeat, t = (beat * 60) / bpm; if (f.next(beat, t)) lit.push(t); }
    assert.ok(worst(lit) <= LIMIT, `${perBeat} notes a beat at ${bpm} bpm: ${worst(lit)}`);
    assert.ok(lit.length >= Math.min(all, 16), `${perBeat} notes a beat at ${bpm} bpm: ${lit.length} in 20 s, which is dull`);
  }
});

test("a note after a rest gets the full flame wherever it falls", () => {
  const f = new Flare(1);
  assert.deepEqual([f.next(4, 2), f.next(4.5, 2.25), f.next(6.37, 3.2)], [true, false, true]);
});

test("a device that asks for less movement starts with calm lights", async () => {
  const at = "../../src/app/settings.ts", ask = (reduce: boolean) => { (globalThis as { matchMedia?: unknown }).matchMedia = () => ({ matches: reduce }); };
  type Module = typeof import("../../src/app/settings.ts");
  ask(true);
  const still = ((await import(`${at}?still`)) as Module);
  ask(false);
  const lively = ((await import(`${at}?lively`)) as Module);
  delete (globalThis as { matchMedia?: unknown }).matchMedia;
  assert.deepEqual([still.DEFAULTS.calm, still.DEFAULTS.shake], [true, false]);
  assert.deepEqual([lively.DEFAULTS.calm, lively.DEFAULTS.shake], [false, true]);
  assert.equal(still.parseSettings('{"calm":false}').calm, false, "but the player has the last word");
});
