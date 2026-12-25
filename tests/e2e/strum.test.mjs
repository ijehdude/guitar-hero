import { assert, game, onStage, open, openSong, perform, press, ready } from "./kit.mjs";

/** Fret and strum, with a pause in the middle, and every way of going back. */
export default async function () {
  const t = await open(), { page } = t;
  await openSong(t, /Signal Fires/, /Expert/);
  await page.getByRole("radio", { name: "Fret and strum" }).check({ force: true });
  await ready(t);
  await press(t, "Play");
  await onStage(t);
  await perform(t, 30, { strum: true });
  await page.waitForTimeout(5000);
  const a = await game(page, (g) => ({ hits: g.show.tally.hits, misses: g.show.tally.misses, style: g.show.style, due: g.show.gig.chart.notes.filter((n) => n.t > 30.05 && n.t < g.show.info.t - 0.1).length }));
  assert.equal(a.style, "strum");
  assert.ok(a.due > 5, `${a.due} notes were due`);
  assert.ok(a.hits >= a.due - 1 && a.misses <= 1, `strummed ${a.hits} of ${a.due}, missed ${a.misses}`);

  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog[open]");
  const t1 = (await game(page, (g) => g.show.info)).t;
  await page.waitForTimeout(700);
  const s2 = await game(page, (g) => ({ ...g.show.info, sound: g.show.player.playing }));
  assert.ok(s2.paused && !s2.sound, "music stops with the game");
  assert.equal(s2.t, t1, "time stands still");

  await press(t, "Keep playing");
  await page.waitForTimeout(500);
  const t3 = (await game(page, (g) => g.show.info)).t;
  assert.ok(t3 < t1 && t3 > t1 - 2.4, `runs up from ${t3} to ${t1}`);
  const before = await game(page, (g) => g.show.tally.misses);
  await page.waitForTimeout(2600);
  const after = await game(page, (g) => ({ m: g.show.tally.misses, t: g.show.info.t }));
  assert.ok(after.t > t1, "carries on past the pause");
  assert.ok(after.m - before <= 2, `pausing cost ${after.m - before} notes`);

  await page.goBack(); // the browser's back button pauses, it does not throw the song away
  await page.waitForSelector("dialog[open]");
  assert.ok(await game(page, (g) => !!g.show));
  await press(t, "Leave the stage");
  await page.waitForFunction(() => !window.__fretstorm.show && document.querySelector(".sheet"));
  await page.goBack();
  await page.waitForSelector(".sheet", { state: "detached" });
  assert.equal(await page.evaluate(() => document.querySelector(".wall").inert), false);
  await t.close();
}
