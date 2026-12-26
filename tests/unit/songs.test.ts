import { test } from "node:test";
import assert from "node:assert/strict";
import { ORIGINALS } from "../../src/songs/originals.ts";
import { barSteps, drumHits, parsePart, scoreToMap, songBars, stepSeconds } from "../../src/songs/score.ts";
import { arrangeAll } from "../../src/chart/arrange.ts";

test("the parser reads notes, marks and sticky lengths", () => {
  const t = parsePart("A2p/4' C#5/2~ D5_ -/4 E5/4~^2", 16, 1);
  assert.deepEqual(t.map((x) => x.len), [4, 2, 2, 4, 4]);
  assert.deepEqual(t[0].midis, [45, 52, 57]);
  assert.ok(t[0].mute && t[0].chord);
  assert.ok(t[1].vibrato && t[2].legato && t[4].bend === 2);
  assert.equal(t[3].midis.length, 0);
  assert.throws(() => parsePart("A2/4 B2/4", 16, 1), /8 steps/);
  assert.throws(() => parsePart("H2/16", 16, 1), /Cannot read/);
});

for (const s of ORIGINALS) {
  test(`${s.title}: every bar adds up and every drum pattern exists`, () => {
    const n = barSteps(s);
    let bar = 0;
    for (const sec of s.sections) {
      for (const k of ["gtr", "lead", "clean", "harmony", "arp"] as const) if (sec[k]) parsePart(sec[k]!, n, sec.bars);
      if (sec.bass && sec.bass !== "root" && sec.bass !== "riff") parsePart(sec.bass, n, sec.bars);
      assert.ok(sec[sec.play], `${sec.name} has no ${sec.play} part to play`);
      drumHits(s, sec, bar);
      bar += sec.bars;
    }
    const secs = songBars(s) * n * stepSeconds(s);
    assert.ok(secs > 120 && secs < 210, `runs ${secs.toFixed(0)}s`);
  });
  test(`${s.title}: charts at every difficulty`, () => {
    const map = scoreToMap(s), c = arrangeAll(map);
    assert.equal(c.expert.notes[0].t, map.events[0].t, "the very first note is there to play");
    const nps = (d: keyof typeof c) => c[d].notes.length / map.duration;
    assert.ok(nps("easy") < nps("medium") && nps("medium") < nps("hard") && nps("hard") < nps("expert"));
    for (const d of ["easy", "medium", "hard", "expert"] as const) {
      const lanes = { easy: 3, medium: 4, hard: 5, expert: 5 }[d];
      for (let i = 0; i < c[d].notes.length; i++) {
        const a = c[d].notes[i], b = c[d].notes[i + 1];
        assert.ok(a.frets > 0 && a.frets < 1 << lanes, `${d} uses only its ${lanes} frets`);
        if (b) { assert.ok(b.t > a.t); assert.ok(a.t + a.len < b.t, "a hold ends before the next note"); }
      }
    }
  });
}
