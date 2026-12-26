import { assert, game, onStage, open, openSong, press, ready } from "./kit.mjs";

/** When something refuses to work, or is asked for twice, there is always a way on. */
export default async function () {
  const t = await open(), { page } = t;
  const home = async () => { await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" }); };
  /** The song's own page is up, says what went wrong, and works. */
  const rescued = async (says) => {
    await page.locator(".toast", { hasText: says }).waitFor();
    await page.waitForSelector(".sheet .go");
    assert.equal(await page.locator(".show, .curtain, dialog").count(), 0, "nothing is left of the stage");
    await page.evaluate(() => document.querySelectorAll(".toast").forEach((e) => e.remove()));
  };
  const graphics = (on) => page.evaluate((ok) => {
    const p = HTMLCanvasElement.prototype;
    p.real ??= p.getContext;
    p.getContext = function (kind, ...a) { return !ok && /webgl/.test(kind) ? null : p.real.call(this, kind, ...a); };
  }, on);
  t.expect(/webgl/i);

  await page.evaluate(() => { const e = document.querySelector(".tile"); e.click(); e.click(); });
  await page.waitForSelector(".sheet .go");
  assert.equal(await page.locator(".sheet").count(), 1, "two clicks in the same moment open one page");
  await home();
  assert.equal(await page.evaluate(() => document.querySelector(".wall").inert), false);

  await openSong(t, /Slow Burn/, /Easy/);
  await ready(t);
  await press(t, "Play");
  await onStage(t);
  await page.keyboard.press("Escape");
  await graphics(false);
  await press(t, "Start over");
  await rescued(/cannot draw the stage/);
  await press(t, "Play");
  await rescued(/cannot draw the stage/);
  await graphics(true);
  await press(t, "Play");
  await onStage(t);

  // Some settings rebuild the stage, others leave it alone.
  const change = async (patch) => { await page.keyboard.press("Escape"); await page.waitForSelector("dialog[open]"); await game(page, (g, p) => g.change(p), patch); await press(t, "Keep playing"); };
  await page.evaluate(() => { window.was = document.querySelector(".stage canvas"); });
  await change({ volume: 0.4 });
  assert.ok(await page.evaluate(() => window.was === document.querySelector(".stage canvas")), "the volume has nothing to do with the picture");
  await change({ shapes: true });
  assert.ok(await page.evaluate(() => window.was !== document.querySelector(".stage canvas")));
  await graphics(false);
  await change({ shapes: false });
  await rescued(/did not come back/);
  await graphics(true);

  // Practice at another speed needs a new recording, and there may be no room for one.
  t.expect(/no room/);
  await ready(t);
  await press(t, "Practice a part");
  await press(t, "Start");
  await onStage(t);
  await game(page, (g) => g.show.seek(g.show.gig.span.to - 0.4));
  await page.waitForSelector("dialog >> text=/of \\d+ notes/");
  await page.evaluate(() => { const p = BaseAudioContext.prototype, real = p.createBuffer; p.createBuffer = function (...a) { if (window.full) throw new Error("no room"); return real.apply(this, a); }; window.full = true; });
  await press(t, "Slower");
  await rescued(/could not be prepared/);
  await page.evaluate(() => { window.full = false; });
  await press(t, "Play");
  await onStage(t);
  await t.close();

  // A slow connection: the stage itself has not arrived. Nobody has to sit that out in the dark.
  const s = await open({ keep: { serviceWorkers: "block" } });
  let arrive;
  const late = new Promise((r) => { arrive = r; });
  await s.page.route(/assets\/show-.*\.js/, async (r) => { await late; await r.continue(); });
  await s.page.reload();
  await openSong(s, /Slow Burn/, /Easy/);
  await ready(s);
  for (let i = 0; i < 2; i++) {
    await press(s, "Play");
    await s.page.waitForSelector(".curtain");
    await s.page.waitForTimeout(300);
    await s.page.keyboard.press("Escape");
    await s.page.waitForSelector(".curtain", { state: "detached", timeout: 5000 });
    assert.equal(await s.page.locator(".sheet").count(), 1, "back at the song");
  }
  await press(s, "Play");
  arrive();
  await onStage(s);
  assert.equal(await s.page.locator(".show").count(), 1);
  await s.close();
}
