import { assert, game, noSideScroll, onStage, open, perform, press, pressable, ready } from "./kit.mjs";

/** A whole evening without touching the mouse: find a song, play it, get a score, see it on the wall. */
export default async function () {
  const t = await open(), { page } = t;
  assert.equal(await page.locator(".tile").count(), 5, "five house songs");
  await noSideScroll(page, "wall");
  await pressable(page, "wall");

  await page.locator(".tile").first().focus();
  await page.keyboard.press("ArrowRight");
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Black Ice Driver/);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".sheet");
  await pressable(page, "song sheet");
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Play/, "play is ready under your finger");
  await page.getByRole("radio", { name: /Hard/ }).check({ force: true });
  await ready(t);
  assert.match(await page.locator(".facts").textContent(), /2:36.*150 bpm.*notes/);
  await page.locator(".go").focus();
  await page.keyboard.press("Enter");
  await onStage(t);

  const due = await game(page, (g) => g.show.gig.chart.notes.filter((n) => n.t > 146.05).length);
  await perform(t, 146);
  await page.waitForSelector(".results");
  const r = await game(page, (g) => g.settings.difficulty);
  assert.equal(r, "hard");
  const [hit, all] = (await page.locator(".stats dd").first().textContent()).split(" of ").map(Number);
  assert.ok(due > 8 && Math.abs(all - due) <= 1, `${all} notes counted, ${due} were due`);
  assert.ok(hit / all > 0.93, `hit ${hit} of ${all}`);
  assert.match(await page.locator(".sheet-head h2").textContent(), /They want an encore|Every single note|Good show/);
  await pressable(page, "results");

  await press(t, "Back to the wall");
  await page.waitForSelector(".results", { state: "detached" });
  assert.equal(await page.locator(".tile[data-id=paper-crowns] .stars").count(), 1, "stars on the poster");
  await page.reload();
  await page.waitForSelector(".tile[data-id=paper-crowns] .stars");

  // Escape goes back one step at a time: from a panel, then from the song.
  await page.locator(".tile").first().focus();
  await page.keyboard.press("Enter");
  await ready(t);
  await press(t, "Practice a part");
  await page.waitForSelector("dialog[open]");
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog", { state: "detached" });
  assert.equal(await page.locator(".sheet").count(), 1, "the song is still open");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".sheet", { state: "detached" });
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Paper Crowns/, "back where you were on the wall");
  for (const n of [1, 2, 0]) { // flicking through songs quickly must not trip over its own animation
    await page.locator(".tile").nth(n).click();
    await page.waitForSelector(".sheet .go");
    await page.keyboard.press("Escape");
    await page.waitForSelector(".sheet", { state: "detached" });
  }
  await t.close();
}
