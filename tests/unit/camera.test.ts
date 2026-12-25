import test from "node:test";
import assert from "node:assert/strict";
import { framing, solve } from "../../src/gfx/camera.ts";

const REACH = 24, BOARD = 5;
/** Project a point on the ground at distance -z, the way the renderer will. */
function project(s: { fov: number; y: number; z: number; pitch: number }, aspect: number, x: number, z: number) {
  const d = s.z - z, T = Math.tan((s.fov * Math.PI) / 360);
  const depth = d * Math.cos(s.pitch) + s.y * Math.sin(s.pitch), up = d * Math.sin(s.pitch) - s.y * Math.cos(s.pitch);
  return { x: x / (depth * T * aspect), y: (up / (depth * T) + 1) / 2 };
}

for (const [name, w, h, touch] of [["phone", 390, 844, true], ["small phone", 320, 568, true], ["phone sideways", 844, 390, true], ["tablet", 820, 1180, true], ["square", 900, 900, false], ["laptop", 1440, 900, false], ["full HD", 1920, 1080, false], ["ultrawide", 3440, 1440, false]] as const) {
  test(`${name}: the neck lands where the layout says`, () => {
    const a = w / h, f = framing(a, touch), s = solve(a, f, REACH, BOARD);
    const near = project(s, a, BOARD / 2, 0), far = project(s, a, 0, -REACH);
    assert.ok(Math.abs(near.x - f.width) < 0.01, `half width ${near.x} for ${f.width}`);
    assert.ok(Math.abs(near.y - f.strike) < 0.01, `strike line at ${near.y} for ${f.strike}`);
    assert.ok(Math.abs(far.y - f.horizon) < 0.01, `horizon at ${far.y} for ${f.horizon}`);
    assert.ok(s.y > 1 && s.z > 1, "camera is above and behind the player");
  });
}
