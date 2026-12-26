import { assert, game, onStage, open, ready } from "./kit.mjs";

/** A guitar controller from the wall to the stage, with a second controller lying idle beside it. Simulated: the browser is handed a made-up one. */
export default async function () {
  const t = await open(), { page } = t;
  await page.evaluate(() => localStorage.setItem("fretstorm.settings.v1", JSON.stringify({ volume: 0.5 })));
  await page.addInitScript(() => { const p = BaseAudioContext.prototype, real = p.createGain; window.gains = []; p.createGain = function () { const g = real.call(this); window.gains.push(g); return g; }; });
  await page.reload();
  await page.waitForSelector(".tile");
  await page.evaluate(() => {
    const pad = (index, id) => ({ index, id, connected: true, mapping: "standard", timestamp: 0, axes: [0, 0, index ? 0 : -1, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    window.pads = [pad(0, "Xbox 360 Guitar Controller"), pad(1, "Wireless Controller")];
    window.read = 0;
    navigator.getGamepads = () => { window.read++; return window.pads; };
    window.hold = (i, on) => { window.pads[0].buttons[i].pressed = on; window.pads[0].timestamp = performance.now(); };
  });
  // Browsers only tell how a controller is right now. A press shorter than a hiccup of the page is never seen, so hold on until it has been.
  const set = async (i, on, ms) => { const n = await page.evaluate(([b, on]) => { window.hold(b, on); return window.read; }, [i, on]); await page.waitForTimeout(ms); await page.waitForFunction((n) => window.read > n + 2, n); };
  const tap = async (i) => { await set(i, true, 70); await set(i, false, 120); };
  await page.locator(".tile").nth(2).focus();
  await tap(0); // green chooses
  await page.waitForSelector(".sheet");
  await tap(1); // red goes back
  await page.waitForSelector(".sheet", { state: "detached" });
  await tap(0);
  await page.waitForSelector(".sheet");
  await ready(t);
  await page.evaluate(() => window.__fretstorm.change({ difficulty: "expert" }));
  await page.locator(".go").focus();
  await tap(0);
  await onStage(t);
  assert.equal(await game(page, (g) => g.show.style), "strum", "a guitar is strummed");
  assert.ok(Math.abs(await page.evaluate(() => window.gains[0].gain.value) - 0.25) < 0.01, "as loud as it was set, though no key or button on the page was ever pressed");

  // One long press is one press, whatever the idle controller says.
  await page.evaluate(() => { window.seen = []; const j = window.__fretstorm.show.judge; for (const k of ["press", "release"]) { const f = j[k].bind(j); j[k] = (l, at) => { window.seen.push(`${k} ${l}`); f(l, at); }; } window.hold(3, true); });
  await page.waitForTimeout(350);
  assert.deepEqual(await page.evaluate(() => window.seen), ["press 2"], "yellow held");
  await page.evaluate(() => window.hold(3, false));
  await page.waitForTimeout(80);
  assert.deepEqual(await page.evaluate(() => window.seen), ["press 2", "release 2"]);
  assert.ok(await game(page, (g) => g.show.bend < 0.05), "the whammy bar is at rest");

  await page.evaluate(() => {
    const s = window.__fretstorm.show, notes = s.gig.chart.notes, map = [0, 1, 3, 2, 4], from = 30;
    s.seek(from);
    let i = notes.findIndex((n) => n.t >= from + 0.05), down = false;
    const step = () => {
      if (window.__fretstorm.show !== s || s.info.over || window.rest) return;
      const n = notes[i], now = s.info.t;
      if (down) { window.hold(13, false); down = false; }
      if (n && now >= n.t - 0.045) for (let l = 0; l < 5; l++) window.hold(map[l], !!(n.frets >> l & 1));
      if (n && now >= n.t - 0.01) { if (s.judge.state[i] === 0) { window.hold(13, true); down = true; } i++; }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await page.waitForTimeout(6000);
  const a = await game(page, (g) => ({ hits: g.show.tally.hits, misses: g.show.tally.misses, due: g.show.gig.chart.notes.filter((n) => n.t > 30.05 && n.t < g.show.info.t - 0.15).length }));
  assert.ok(a.due > 8 && a.hits >= a.due * 0.9 && a.misses <= a.due * 0.1, JSON.stringify(a));
  await tap(9); // start pauses
  await page.waitForSelector("dialog[open]");
  assert.ok(await game(page, (g) => g.show.info.paused));
  await page.evaluate(() => { window.rest = true; for (let i = 0; i < 17; i++) window.hold(i, false); });
  await page.waitForTimeout(60);
  await page.evaluate(() => window.hold(3, true)); // yellow, held from before play resumes
  await page.getByRole("button", { name: "Keep playing" }).focus();
  await tap(0); // green carries on, without a keyboard in reach
  await page.waitForSelector("dialog", { state: "detached" });
  await page.waitForTimeout(200);
  assert.deepEqual(await game(page, (g) => [g.show.info.paused, g.show.judge.held]), [false, 4], "playing again, with the finger where it is");
  await tap(9); // start stops, and start goes on
  await page.waitForSelector("dialog[open]");
  await tap(9);
  await page.waitForSelector("dialog", { state: "detached" });
  await page.waitForTimeout(200);
  assert.deepEqual(await game(page, (g) => [g.show.info.paused, g.show.info.t < g.show.quietUntil]), [false, true], "and it runs up to the place, as it does from the keyboard");
  await t.close();
}
