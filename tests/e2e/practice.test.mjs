import { assert, game, onStage, open, openSong, perform, press, ready } from "./kit.mjs";

/** Practice: one part of a song, as slowly as you like, then faster. */
export default async function () {
  const t = await open(), { page } = t;
  await openSong(t, /Paper Crowns/, /Medium/);
  await ready(t);

  // A slower recording takes a moment to make, and can be called off.
  const calledOff = async () => {
    await page.waitForSelector(".curtain >> text=Slowing it down");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".curtain", { state: "detached" });
    await page.waitForSelector(".sheet .go");
    assert.equal(await page.locator(".show, dialog").count(), 0, "back at the song");
  };
  await press(t, "Practice a part");
  await press(t, /^Hook$/);
  await page.locator(".chunk").last().click(); // all of it
  await page.getByRole("radio", { name: "50%" }).check({ force: true });
  await press(t, "Start");
  await calledOff();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Practice a part", "with your finger where it was");

  await press(t, "Practice a part");
  await press(t, /^Hook$/);
  await page.getByRole("radio", { name: "85%" }).check({ force: true });
  await press(t, "Start");
  await onStage(t);
  const g = await game(page, (g) => ({ speed: g.show.gig.span.speed, from: g.show.gig.span.from, n: g.show.gig.chart.notes.length, len: g.show.gig.span.tracks.band.duration, to: g.show.gig.span.to, now: g.show.info.t, first: g.show.gig.chart.notes[0].t }));
  assert.equal(g.speed, 0.85);
  assert.ok(g.len > (g.to - g.from) / 0.85, "the audio really is longer");
  // Even the very first part gives you time to get your fingers in place.
  assert.equal(g.from, 0);
  assert.ok(g.now < g.first - 0.9, `on stage at ${g.now.toFixed(2)}, first note at ${g.first.toFixed(2)}`);
  // The sticks that count you in stop when you do, and start again with you.
  const sticks = () => game(page, (g) => g.show.sticks.length);
  assert.equal(await sticks(), 4);
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog[open]");
  assert.equal(await sticks(), 0);
  await press(t, "Keep playing");
  await page.waitForSelector("dialog", { state: "detached" });
  assert.ok((await sticks()) >= 2);
  // And stopping as soon as it starts gives you that time again.
  await page.waitForFunction((from) => window.__fretstorm.show.info.t > from + 0.1, g.from);
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog[open]");
  const stopped = await game(page, (g) => g.show.info.t);
  await press(t, "Keep playing");
  await page.waitForSelector("dialog", { state: "detached" });
  const again = await game(page, (g) => g.show.info.t);
  assert.ok(again < stopped - 0.5, `stopped at ${stopped.toFixed(2)}, went on from ${again.toFixed(2)}`);
  // Stop on a note, a moment late for it: it is still there to be played when you come back.
  const open1 = await page.evaluate(() => new Promise((done) => {
    const s = window.__fretstorm.show, k = s.judge.state.findIndex((x) => !x), n = s.gig.chart.notes[k];
    const look = () => { if (s.info.t >= n.t + 0.05) { s.pause(); done(k); } else setTimeout(look, 2); };
    look();
  }));
  const state = (i) => game(page, (g, i) => g.show.judge.state[i], i);
  assert.equal(await state(open1), 0, "neither hit nor missed");
  await press(t, "Keep playing");
  await page.waitForSelector("dialog", { state: "detached" });
  await perform(t, null);
  await page.waitForFunction((i) => window.__fretstorm.show.judge.state[i], open1);
  assert.equal(await state(open1), 1);
  await page.waitForSelector("dialog >> text=/of \\d+ notes/");
  const [, hit, all] = /(\d+) of (\d+) notes/.exec(await page.locator("dialog h2").textContent());
  assert.equal(Number(all), g.n);
  assert.ok(hit / all > 0.9, `hit ${hit} of ${all} at 85%`);
  await press(t, "Faster");
  await page.waitForFunction(() => window.__fretstorm.show?.gig.span?.speed === 1);
  await onStage(t);
  await game(page, (g) => g.show.seek(g.show.gig.span.to - 0.4));
  await page.waitForSelector("dialog >> text=/of \\d+ notes/");
  await press(t, "Slower");
  await calledOff(); // from here too, where the stage is still up behind the curtain
  await t.close();
}
