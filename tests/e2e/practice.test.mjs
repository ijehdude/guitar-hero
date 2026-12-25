import { assert, game, onStage, open, openSong, perform, press, ready } from "./kit.mjs";

/** Practice: one part of a song, as slowly as you like, then faster. */
export default async function () {
  const t = await open(), { page } = t;
  await openSong(t, /Paper Crowns/, /Medium/);
  await ready(t);
  await press(t, "Practice a part");
  await press(t, /^Hook$/);
  await page.getByRole("radio", { name: "85%" }).check({ force: true });
  await press(t, "Start");
  await onStage(t);
  const g = await game(page, (g) => ({ speed: g.show.gig.span.speed, from: g.show.gig.span.from, n: g.show.gig.chart.notes.length, len: g.show.gig.span.tracks.band.duration, to: g.show.gig.span.to }));
  assert.equal(g.speed, 0.85);
  assert.ok(g.len > (g.to - g.from) / 0.85, "the audio really is longer");
  await perform(t, null);
  await page.waitForSelector("dialog >> text=/of \\d+ notes/");
  const [, hit, all] = /(\d+) of (\d+) notes/.exec(await page.locator("dialog h2").textContent());
  assert.equal(Number(all), g.n);
  assert.ok(hit / all > 0.9, `hit ${hit} of ${all} at 85%`);
  await press(t, "Faster");
  await page.waitForFunction(() => window.__fretstorm.show?.gig.span?.speed === 1);
  await t.close();
}
