import test from "node:test";
import assert from "node:assert/strict";
import { stretch } from "../../src/dsp/stretch.ts";

const sr = 48000;
const tone = (hz: number, s: number) => { const x = new Float32Array(sr * s); for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / sr); return x; };
const pitch = (x: Float32Array) => { let n = 0, first = -1, last = -1; for (let i = sr / 2; i < x.length - sr / 2; i++) if (x[i] <= 0 && x[i + 1] > 0) { if (first < 0) first = i; last = i; n++; } return ((n - 1) * sr) / (last - first); };

for (const speed of [0.5, 0.65, 0.75, 0.85]) {
  test(`${speed * 100}%: longer, same pitch, no holes`, () => {
    const [y] = stretch([tone(220, 4)], speed);
    assert.ok(Math.abs(y.length / sr - 4 / speed) < 0.1, `length ${y.length / sr}`);
    assert.ok(Math.abs(pitch(y) - 220) < 1, `pitch ${pitch(y)}`);
    for (let at = sr / 4; at < y.length - sr / 2; at += 2400) {
      let p = 0;
      for (let i = at; i < at + 480; i++) p = Math.max(p, Math.abs(y[i]));
      assert.ok(p > 0.4 && p < 0.6, `level ${p} at ${at / sr}`);
    }
  });
}

test("hits land where the slowed beat says", () => {
  const x = new Float32Array(sr * 4), at = [0.5, 1, 1.5, 2, 2.5, 3];
  for (const t of at) for (let i = 0; i < 900; i++) x[Math.round(t * sr) + i] = Math.sin(i * 0.4) * Math.exp(-i / 160);
  const [y] = stretch([x], 0.75);
  for (const t of at) {
    const want = Math.round((t / 0.75) * sr);
    let best = 0, pos = 0;
    for (let i = want - 4000; i < want + 4000; i++) if (Math.abs(y[i]) > best) { best = Math.abs(y[i]); pos = i; }
    assert.ok(best > 0.4, `hit at ${t} survives`);
    assert.ok(Math.abs(pos - want) / sr < 0.025, `hit at ${t} is ${((pos - want) / sr) * 1000} ms off`);
  }
});

test("stems are cut together", () => {
  const a = tone(110, 2), b = tone(330, 2);
  const [ya, yb] = stretch([a, b], 0.7);
  const [mixed] = stretch([a.map((v, i) => v + b[i])], 0.7);
  for (let i = 0; i < mixed.length; i += 97) assert.ok(Math.abs(ya[i] + yb[i] - mixed[i]) < 1e-4);
});
