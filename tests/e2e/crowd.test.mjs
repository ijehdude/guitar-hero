import { assert, game, noSideScroll, onStage, open, openSong, press, pressable, ready } from "./kit.mjs";

/** Not a note played: the crowd leaves, and every way back in works. */
export default async function () {
  const t = await open({ w: 390, h: 844, touch: true }), { page } = t;
  const walkOut = async () => {
    await onStage(t);
    await game(page, (g) => { g.show.seek(40); g.show.tally.rock = 0.06; }); // their patience is nearly gone
    await page.waitForSelector(".results");
    assert.equal(await page.locator(".sheet-head h2").textContent(), "The crowd walked out");
    assert.equal(await page.locator(".show").count(), 0);
  };
  await openSong(t, /Cathedral of Rust/, /Medium/);
  await ready(t);
  await press(t, "Play");
  await walkOut();
  await noSideScroll(page, "after a bad night");
  await pressable(page, "after a bad night");
  assert.equal(await page.getByRole("button", { name: /Share/ }).count(), 0, "nobody wants that poster");
  await press(t, "Try again");
  await walkOut();
  await press(t, "Play it on easy");
  await walkOut();
  assert.equal(await game(page, (g) => g.settings.difficulty), "easy");
  await press(t, "Play without failing");
  await onStage(t);
  await game(page, (g) => { g.show.seek(40); g.show.tally.rock = 0.02; });
  await page.waitForFunction(() => window.__fretstorm.show.tally.misses > 3);
  assert.deepEqual(await game(page, (g) => [g.settings.noFail, g.show.info.over, g.show.tally.rock]), [true, false, 0], "they stay, whatever happens");
  await page.locator(".pause").tap();
  await press(t, "Leave the stage");
  await page.waitForSelector(".sheet .go");
  assert.match(await page.locator(".sheet h2").textContent(), /Cathedral of Rust/, "back at the song");
  await t.close();
}
