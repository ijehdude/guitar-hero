import { assert, game, noSideScroll, onStage, open, openSong, perform, press, pressable, ready } from "./kit.mjs";

/** On a phone: tapping a lane plays it, turning the phone keeps the show going. */
export default async function () {
  const t = await open({ w: 390, h: 844, touch: true }), { page } = t;
  await noSideScroll(page, "wall on a phone");
  await pressable(page, "wall on a phone");
  await openSong(t, /Slow Burn Avenue/, /Hard/);
  await noSideScroll(page, "sheet on a phone");
  await pressable(page, "sheet on a phone");
  await ready(t);
  await press(t, "Play");
  await onStage(t);
  assert.equal(await game(page, (g) => g.show.style), "tap");
  assert.ok(await game(page, (g) => g.show.gig.chart.notes.every((n) => { let c = 0; for (let m = n.frets; m; m &= m - 1) c++; return c <= 2; })), "never three frets for two thumbs");

  // Each lane answers to a finger placed on its ring.
  await page.evaluate(() => { window.pressed = []; const j = window.__fretstorm.show.judge, p = j.press.bind(j); j.press = (l, t) => { window.pressed.push(l); p(l, t); }; });
  const xs = await game(page, (g) => g.show.lanes);
  for (const x of xs) { await page.touchscreen.tap(x * 390, 844 * 0.785); await page.waitForTimeout(40); }
  assert.deepEqual(await page.evaluate(() => window.pressed), [0, 1, 2, 3, 4]);

  await perform(t, 151);
  await page.waitForTimeout(3000);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(400);
  const wide = await game(page, (g) => g.show.lanes);
  assert.ok(Math.abs(wide[0] - 0.1) < 0.01 && Math.abs(wide[4] - 0.9) < 0.01, "lanes spread to the thumbs");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const tall = await game(page, (g) => g.show?.lanes);
  if (tall) assert.ok(Math.abs(tall[0] - xs[0]) < 0.01 && Math.abs(tall[4] - xs[4]) < 0.01, "lanes are back under their rings");
  await page.waitForSelector(".results");
  const [hit, all] = (await page.locator(".stats dd").first().textContent()).split(" of ").map(Number);
  assert.ok(all > 10 && hit / all > 0.85, `hit ${hit} of ${all}`);
  await noSideScroll(page, "results on a phone");
  await t.close();
}
