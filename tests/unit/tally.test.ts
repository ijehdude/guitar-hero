import { test } from "node:test";
import assert from "node:assert/strict";
import type { Chart, Note, SongMap } from "../../src/chart/types.ts";
import { DIFFICULTIES } from "../../src/chart/types.ts";
import { arrange } from "../../src/chart/arrange.ts";
import { ORIGINALS } from "../../src/songs/originals.ts";
import { scoreToMap } from "../../src/songs/score.ts";
import { Tally } from "../../src/game/tally.ts";
import { Judge, type Style } from "../../src/game/judge.ts";
import { Bot } from "../../src/game/bot.ts";
import { WINDOW } from "../../src/game/rules.ts";

const song = (seconds: number): SongMap => ({
  duration: seconds, bpm: 120, beats: Array.from({ length: seconds * 2 + 2 }, (_, i) => i / 2), bars: [], events: [], sections: [],
  levels: { rate: 25, low: new Float32Array(1), mid: new Float32Array(1), high: new Float32Array(1) },
});
const chartOf = (n: number, extra: (i: number) => Partial<Note> = () => ({}), phrases: Chart["phrases"] = []): Chart => ({
  difficulty: "hard", phrases, notes: Array.from({ length: n }, (_, i) => ({ t: 1 + i / 4, beat: 2 + i / 2, frets: 1, len: 0, hopo: false, phrase: -1, ...extra(i) })),
});

test("the multiplier climbs every ten notes and a miss drops it", () => {
  const c = chartOf(60), t = new Tally(song(60), c, { autoStar: false, canFail: true });
  const at: number[] = [];
  for (let i = 0; i < 40; i++) { t.hit(i, 0.05); at.push(t.mult); }
  assert.deepEqual([at[8], at[9], at[19], at[29], at[39]], [1, 2, 3, 4, 4]);
  t.miss(40);
  assert.equal(t.mult, 1);
  assert.equal(t.bestStreak, 40);
});

test("holds pay by the beat, only while held", () => {
  const c = chartOf(1, () => ({ len: 2 })), s = song(10);
  const a = new Tally(s, c, { autoStar: false, canFail: true });
  a.hit(0, 0.05); a.advance(2, 0); a.advance(3, 0); a.endHold(3);
  assert.ok(Math.abs(a.score - (50 + 4 * 25)) < 1e-6, `${a.score}`);
  const b = new Tally(s, c, { autoStar: false, canFail: true });
  b.hit(0, 0.05); b.advance(1.5, 0); b.endHold(2); b.advance(3, -1);
  assert.ok(Math.abs(b.score - (50 + 2 * 25)) < 1e-6);
});

test("two clean phrases ready star power, which doubles the score and lasts four bars", () => {
  const ph = (i: number) => ({ phrase: i < 5 ? 0 : i < 10 ? 1 : -1 });
  const c = chartOf(40, ph, [{ from: 1, to: 2.2 }, { from: 2.2, to: 3.4 }]);
  const t = new Tally(song(60), c, { autoStar: false, canFail: true });
  for (let i = 0; i < 9; i++) t.hit(i, 0.05);
  assert.equal(t.starReady, false);
  assert.equal(t.hit(9, 0.05).phrase, true);
  assert.equal(t.starReady, true);
  assert.equal(t.fire(4), true);
  assert.equal(t.mult, 4);
  assert.equal(t.advance(4 + 15.9 / 2, -1), false);
  assert.equal(t.advance(4 + 16.1 / 2, -1), true, "16 beats at 120 bpm");
  assert.equal(t.mult, 2);
});

test("one miss loses the phrase, once", () => {
  const c = chartOf(10, () => ({ phrase: 0 }), [{ from: 1, to: 9 }]);
  const t = new Tally(song(60), c, { autoStar: true, canFail: true });
  t.hit(0, 0); assert.equal(t.miss(1), true); assert.equal(t.miss(2), false);
  for (let i = 3; i < 10; i++) assert.equal(t.hit(i, 0).phrase, false);
  assert.equal(t.star, 0);
});

test("a slipped thumb is forgiven, mashing is not", () => {
  const t = new Tally(song(60), chartOf(60), { autoStar: false, canFail: true });
  for (let i = 0; i < 20; i++) t.hit(i, 0);
  t.stray(6, 2); t.stray(8, 2);
  assert.equal(t.streak, 20);
  for (let k = 0; k < 4; k++) t.stray(10 + k * 0.1, k);
  assert.equal(t.streak, 0);
  for (let i = 20; i < 40; i++) t.hit(i, 0);
  t.stray(20, -1);
  assert.equal(t.streak, 0, "an empty strum always breaks the streak");
});

test("a song without notes is not a perfect game", () => {
  assert.equal(new Tally(song(60), chartOf(0), { autoStar: true, canFail: true }).fullCombo, false);
});

test("the crowd leaves if you stop playing, unless failing is off", () => {
  for (const canFail of [true, false]) {
    const t = new Tally(song(60), chartOf(80), { autoStar: false, canFail });
    for (let i = 0; i < 80; i++) t.miss(i);
    assert.equal(t.failed, canFail);
  }
});

test("the crowd gives you a moment to find your feet", () => {
  const c = chartOf(120), t = new Tally(song(60), { ...c, difficulty: "expert" }, { autoStar: false, canFail: true });
  let left = -1;
  c.notes.forEach((n, i) => { t.miss(i); if (t.failed && left < 0) left = n.t; });
  assert.ok(left >= 13 && left < 16, `walked out at ${left} s, first note at 1 s`);
  const late = new Tally(song(60), c, { autoStar: false, canFail: true });
  for (let i = 0; i < 100; i++) late.hit(i, 0);
  assert.equal(late.rock, 1, "playing well fills it as before");
});

for (const s of ORIGINALS) for (const style of ["tap", "strum"] as Style[]) {
  test(`${s.title}: small errors of timing cost nothing (${style})`, () => {
    const map = scoreToMap(s);
    let seed = 11;
    const hand = () => (((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1) * 0.015;
    for (const d of DIFFICULTIES) {
      const c = arrange(map, d), wrong: string[] = [];
      const j = new Judge(c.notes, style, WINDOW[d], { hit() {}, miss: (i) => wrong.push(`missed ${i}`), stray: (x) => wrong.push(`stray at ${x.toFixed(2)}`), holdEnd() {} });
      const bot = new Bot(c.notes, style, hand);
      for (let now = -1; now < map.duration; now += 1 / 120) { bot.play(j, now); j.advance(now - 0.02); }
      assert.deepEqual(wrong, [], d);
    }
  });
  test(`${s.title}: a perfect player clears every chart (${style})`, () => {
    const map = scoreToMap(s);
    for (const d of DIFFICULTIES) {
      const c = arrange(map, d);
      const t = new Tally(map, c, { autoStar: true, canFail: true });
      const j = new Judge(c.notes, style, WINDOW[d], {
        hit: (i, off) => { t.hit(i, off); if (t.wantsStar) t.fire(c.notes[i].t); },
        miss: (i) => t.miss(i), stray: (x, l) => t.stray(x, l), holdEnd: (_i, x) => t.endHold(x),
      });
      const bot = new Bot(c.notes, style);
      for (let now = 0; now < map.duration; now += 1 / 60) { bot.play(j, now); j.advance(now - 0.02); t.advance(now, j.holding); }
      assert.equal(t.misses, 0, `${d}: missed ${t.misses}`);
      assert.equal(t.strays, 0, `${d}: ${t.strays} strays`);
      assert.ok(t.fullCombo);
      assert.equal(Math.floor(t.stars), 5, `${d}: ${t.stars.toFixed(2)} stars, ${(t.score / t.base).toFixed(2)}x base`);
      assert.equal(t.phrasesWon, c.phrases.length, `${d}: phrases`);
    }
  });
}
