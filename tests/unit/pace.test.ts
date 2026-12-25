import test from "node:test";
import assert from "node:assert/strict";
import { Pace, STEPS } from "../../src/gfx/pace.ts";

/** A device: how long the chip needs for a frame at a given scale, shown on a display that only takes whole beats. */
const device = (full: number, cap = 1 / 60) => (scale: number) => Math.max(1, Math.ceil((full * (0.25 + 0.75 * scale * scale)) / cap - 1e-6)) * cap;
function run(p: Pace, frame: (scale: number) => number, seconds: number): number { let blurred = 0; for (let t = 0; t < seconds;) { const dt = frame(p.scale); if (p.scale < 1) blurred += dt; p.feed(dt); t += dt; } return blurred; }

test("a fast device is left alone", () => { const p = new Pace(); assert.equal(run(p, device(0.012), 30), 0); });

test("a tired chip gets just enough relief", () => {
  const p = new Pace(), d = device(0.022);
  run(p, d, 20);
  assert.ok(p.scale < 1 && p.scale > 0.6, `scale ${p.scale}`);
  assert.ok(d(p.scale) < 0.017, "and is smooth again");
});

test("a very weak one goes all the way down and stays there", () => { const p = new Pace(); run(p, device(0.2), 30); assert.equal(p.scale, STEPS.at(-1)); });

test("a browser held to 30 frames keeps its sharp picture", () => {
  const p = new Pace(), blurred = run(p, device(0.012, 1 / 30), 60);
  assert.equal(p.scale, 1);
  assert.ok(blurred < 1, `soft for ${blurred} s, once`);
  assert.equal(run(new Pace(), device(0.012, 1 / 30), 30), 0, "the next song remembers");
  const q = new Pace();
  run(q, device(0.012), 5); // power saving switched off
  run(q, device(0.022), 20);
  assert.ok(q.scale < 1, "and slowness counts again");
});

test("power saving that starts in the middle of a song costs nothing", () => { const p = new Pace(); run(p, device(0.012), 10); run(p, device(0.012, 1 / 30), 20); assert.equal(p.scale, 1); });
