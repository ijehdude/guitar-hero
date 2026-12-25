import { test } from "node:test";
import assert from "node:assert/strict";
import { ORIGINALS } from "../../src/songs/originals.ts";
import { scoreToMap, songBars, barSteps, stepSeconds, LEAD_IN } from "../../src/songs/score.ts";
import { renderSong } from "../../src/songs/band.ts";
import { analyze } from "../../src/analysis/analyze.ts";
import { toAnalysisMono } from "../../src/analysis/features.ts";

/**
 * The strongest check there is on the auto-charter: play it songs whose every note
 * is known, and see what it writes down.
 */
const CASES: [id: string, from: number, bars: number, least: number][] = [
  ["paper-crowns", 4, 24, 0.7],
  ["signal-fires", 8, 20, 0.75],
  ["black-ice-driver", 4, 16, 0.75],
];

for (const [id, from, bars, least] of CASES) {
  test(`hears ${id} the way it was written`, () => {
    const song = ORIGINALS.find((s) => s.id === id)!;
    assert.ok(from + bars < songBars(song));
    const sr = 44100;
    const { guitar, band } = renderSong(song, sr, { from, bars });
    const mix = [0, 1].map((c) => guitar[c].map((v, i) => v + band[c][i]));
    const mono = toAnalysisMono(mix, sr);
    const map = analyze(mono.x, mono.sr, { bpm: song.bpm });

    const shift = from * barSteps(song) * stepSeconds(song);
    const end = bars * barSteps(song) * stepSeconds(song);
    const truth = scoreToMap(song).events.map((e) => e.t - shift).filter((t) => t > 0.3 && t < end - 0.3);
    const got = map.events.filter((e) => e.t > 0.3 && e.t < end - 0.3);
    assert.ok(Math.abs(map.bpm - song.bpm) < 0.5, `tempo ${map.bpm}`);

    const err: number[] = [];
    let j = 0;
    for (const t of truth) {
      while (j < got.length && got[j].t < t - 0.05) j++;
      if (j < got.length && got[j].t <= t + 0.05) err.push(Math.abs(got[j++].t - t));
    }
    const p = err.length / got.length, r = err.length / truth.length, f = (2 * p * r) / (p + r);
    assert.ok(f > least, `F-measure ${f.toFixed(2)} (precision ${p.toFixed(2)}, recall ${r.toFixed(2)})`);
    err.sort((a, b) => a - b);
    assert.ok(err[err.length >> 1] < 0.005, `median timing error ${(err[err.length >> 1] * 1000).toFixed(1)} ms`);

    // Bar lines have to fall on real bar lines.
    const bar = barSteps(song) * stepSeconds(song);
    const off = map.bars.slice(1, -1).map((b) => { const q = (map.beats[b] - LEAD_IN) / bar; return Math.abs(q - Math.round(q)) * bar; });
    assert.ok(off.filter((x) => x < 0.05).length / off.length > 0.8, "downbeats");
  });
}
