import { test } from "node:test";
import assert from "node:assert/strict";
import type { Note } from "../../src/chart/types.ts";
import { Judge, type Style } from "../../src/game/judge.ts";

const G = 1, R = 2, Y = 4, B = 8, O = 16;
const note = (t: number, frets: number, extra: Partial<Note> = {}): Note => ({ t, beat: t * 2, frets, len: 0, hopo: false, phrase: -1, ...extra });

function rig(notes: Note[], style: Style, window = 0.08) {
  const log: string[] = [];
  const offs: number[] = [];
  const j = new Judge(notes, style, window, {
    hit: (i, off) => { log.push(`hit ${i}`); offs.push(off); },
    miss: (i) => log.push(`miss ${i}`),
    stray: (_t, lane) => log.push(`stray ${lane}`),
    holdEnd: (i, t, ok) => log.push(`hold ${i} ${ok ? "done" : "drop"} ${t.toFixed(2)}`),
  });
  return { j, log, offs };
}

test("tap: a press inside the window hits, outside it strays, and unplayed notes are missed", () => {
  const { j, log, offs } = rig([note(1, G), note(2, R), note(3, Y)], "tap");
  j.press(0, 1.05); j.release(0, 1.1);
  j.press(1, 1.85); j.release(1, 1.9);
  j.advance(2.2);
  j.press(2, 2.93);
  assert.deepEqual(log, ["hit 0", "stray 1", "miss 1", "hit 2"]);
  assert.ok(Math.abs(offs[0] - 0.05) < 1e-9 && Math.abs(offs[1] + 0.07) < 1e-9);
});

test("tap: the wrong fret never hits", () => {
  const { j, log } = rig([note(1, G)], "tap");
  j.press(3, 1);
  j.advance(2);
  assert.deepEqual(log, ["stray 3", "miss 0"]);
});

test("tap: a chord needs all its frets, in any order, inside the window", () => {
  const a = rig([note(1, G | Y)], "tap");
  a.j.press(2, 0.97); assert.deepEqual(a.log, []);
  a.j.press(0, 1.04); assert.deepEqual(a.log, ["hit 0"]);
  const b = rig([note(1, G | Y)], "tap");
  b.j.press(2, 0.97); b.j.advance(1.2);
  assert.deepEqual(b.log, ["miss 0"]);
});

test("tap: fast repeats on one fret take the notes in order, but a clear move to the next note counts", () => {
  const n = [note(1, G), note(1.07, G), note(1.14, G)];
  const a = rig(n, "tap");
  a.j.press(0, 1.0); a.j.press(0, 1.07); a.j.press(0, 1.14);
  assert.deepEqual(a.log, ["hit 0", "hit 1", "hit 2"]);
  const b = rig(n, "tap");
  b.j.press(0, 1.075); // skipped the first
  assert.deepEqual(b.log, ["miss 0", "hit 1"]);
});

test("strum: frets alone do nothing, the strum plays them", () => {
  const { j, log } = rig([note(1, R)], "strum");
  j.press(1, 0.9); assert.deepEqual(log, []);
  j.strum(1.02); assert.deepEqual(log, ["hit 0"]);
});

test("two thumbs on one fret: each landing is a press, and the fret is held until both are gone", () => {
  const { j, log } = rig([note(1, G), note(1.15, G), note(1.3, G)], "tap");
  j.press(0, 1); j.press(0, 1.15); j.press(0, 1.3);
  assert.deepEqual(log, ["hit 0", "hit 1", "hit 2"]);
  const s = rig([note(1, G)], "strum");
  s.j.press(0, 0.9); s.j.press(0, 1); s.j.advance(1.2);
  assert.deepEqual(s.log, ["miss 0"], "with a strum bar, only the strum plays");
});

test("strum: lower fingers may rest under a single note, but chords must be exact", () => {
  const a = rig([note(1, B)], "strum");
  a.j.press(0, 0.5); a.j.press(3, 0.9); a.j.strum(1);
  assert.deepEqual(a.log, ["hit 0"]);
  const b = rig([note(1, R | B)], "strum");
  b.j.press(0, 0.5); b.j.press(1, 0.8); b.j.press(3, 0.9); b.j.strum(1); b.j.advance(1.2);
  assert.deepEqual(b.log, ["stray -1", "miss 0"]);
  const c = rig([note(1, R)], "strum");
  c.j.press(1, 0.8); c.j.press(4, 0.9); c.j.strum(1); c.j.advance(1.2);
  assert.deepEqual(c.log, ["stray -1", "miss 0"], "a higher finger spoils a lower note");
});

test("strum: a strum a hair before the fingers still counts", () => {
  const { j, log } = rig([note(1, Y)], "strum");
  j.strum(0.99); j.press(2, 1.03);
  assert.deepEqual(log, ["hit 0"]);
  const late = rig([note(1, Y)], "strum");
  late.j.strum(0.95); late.j.press(2, 1.04); late.j.advance(1.2);
  assert.deepEqual(late.log, ["stray -1", "miss 0"], "but not a long way before");
});

test("strum: hammer-ons and pull-offs need no strum while the run is alive", () => {
  const run = [note(1, G), note(1.12, R, { hopo: true }), note(1.24, G, { hopo: true })];
  const a = rig(run, "strum");
  a.j.press(0, 0.95); a.j.strum(1); a.j.press(1, 1.12); a.j.release(1, 1.24);
  assert.deepEqual(a.log, ["hit 0", "hit 1", "hit 2"]);
  const b = rig(run, "strum");
  b.j.advance(1.09); b.j.press(0, 1.1); b.j.press(1, 1.12); b.j.advance(2);
  assert.deepEqual(b.log, ["miss 0", "miss 1", "miss 2"], "a broken run has to be strummed again");
});

test("strum: strumming a hammer-on is forgiven, strumming at nothing is not", () => {
  const { j, log } = rig([note(1, G), note(1.12, R, { hopo: true }), note(2, Y)], "strum");
  j.press(0, 0.95); j.strum(1); j.press(1, 1.11); j.strum(1.13);
  j.advance(1.3);
  assert.deepEqual(log, ["hit 0", "hit 1"]);
  j.strum(1.5); j.advance(1.6);
  assert.deepEqual(log.slice(2), ["stray -1"]);
});

test("strum: right after a hammer-on, a strum belongs to whichever note is nearer", () => {
  const notes = [note(1, G), note(1.12, R, { hopo: true }), note(1.2, Y)];
  const early = rig(notes, "strum");
  early.j.press(0, 0.95); early.j.strum(1); early.j.press(1, 1.12); early.j.press(2, 1.18); early.j.strum(1.19);
  early.j.advance(2);
  assert.deepEqual(early.log, ["hit 0", "hit 1", "hit 2"], "the next note, a hair early");
  const habit = rig(notes, "strum");
  habit.j.press(0, 0.95); habit.j.strum(1); habit.j.press(1, 1.12); habit.j.strum(1.13); habit.j.press(2, 1.19); habit.j.strum(1.2);
  habit.j.advance(2);
  assert.deepEqual(habit.log, ["hit 0", "hit 1", "hit 2"], "the hammered note, strummed out of habit");
});

test("strum: fingers set early for a hammer-on play it when it arrives", () => {
  const { j, log } = rig([note(1, G), note(1.18, Y, { hopo: true })], "strum");
  j.press(0, 0.95); j.strum(1); j.press(2, 1.05);
  j.advance(1.1); assert.deepEqual(log, ["hit 0"]);
  j.advance(1.19); assert.deepEqual(log, ["hit 0", "hit 1"]);
});

test("holds pay out, drop, and forgive the last moment", () => {
  const n = [note(1, G, { len: 1 })];
  const full = rig(n, "tap"); full.j.press(0, 1); full.j.advance(2.01);
  assert.deepEqual(full.log, ["hit 0", "hold 0 done 2.00"]);
  const drop = rig(n, "tap"); drop.j.press(0, 1); drop.j.release(0, 1.5);
  assert.deepEqual(drop.log, ["hit 0", "hold 0 drop 1.50"]);
  const close = rig(n, "tap"); close.j.press(0, 1); close.j.release(0, 1.9);
  assert.deepEqual(close.log, ["hit 0", "hold 0 done 2.00"]);
  const chord = rig([note(1, G | O, { len: 1 })], "tap");
  chord.j.press(0, 1); chord.j.press(4, 1); chord.j.release(0, 1.3); chord.j.advance(2.1);
  assert.deepEqual(chord.log, ["hit 0", "hold 0 done 2.00"], "one finger of a chord keeps it ringing on glass");
});

test("coming back to a note: it is open for as long as the first time, and what was half done is forgotten", () => {
  const { j, log } = rig([note(1, G), note(1.5, G | Y), note(2, R)], "tap");
  j.press(0, 1); j.release(0, 1.1);
  j.press(0, 1.49); j.release(0, 1.5); // one finger of the chord, and then the pause
  assert.ok(Math.abs(j.rewind() - 1.42) < 1e-9);
  j.press(0, 1.48); j.press(2, 1.5);
  assert.deepEqual(log, ["hit 0", "hit 1"]);
  assert.ok(Math.abs(j.rewind() - 1.92) < 1e-9);
  const s = rig([note(1, G)], "strum");
  s.j.strum(0.99); s.j.rewind(); s.j.advance(1.05);
  assert.deepEqual(s.log, [], "a strum still waiting for the fingers is no mistake");
  s.j.advance(2);
  assert.equal(s.j.rewind(), Infinity, "nothing left to play");
});

test("input a little older than the last frame is still judged at its own time", () => {
  const { j, log } = rig([note(1, G)], "tap");
  j.advance(1.075);
  j.press(0, 1.06);
  assert.deepEqual(log, ["hit 0"]);
});

test("random mashing never breaks the rules", () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const style of ["tap", "strum"] as const) for (let round = 0; round < 40; round++) {
    const notes: Note[] = [];
    let t = 1;
    while (t < 30) { t += 0.07 + rnd() * 0.4; notes.push(note(t, 1 + Math.floor(rnd() * 31), { len: rnd() < 0.2 ? 0.05 : 0, hopo: rnd() < 0.3 })); }
    const { j, log } = rig(notes, style);
    let now = 0;
    while (now < 32) {
      now += rnd() * 0.05;
      const lane = Math.floor(rnd() * 5), k = rnd();
      if (k < 0.4) j.press(lane, now); else if (k < 0.75) j.release(lane, now); else j.strum(now);
      j.advance(now - 0.02);
    }
    j.advance(40);
    const settled = log.filter((l) => l.startsWith("hit") || l.startsWith("miss"));
    assert.equal(settled.length, notes.length, "every note is settled exactly once");
    assert.equal(new Set(settled.map((l) => l.split(" ")[1])).size, notes.length);
    assert.ok(j.done);
  }
});
