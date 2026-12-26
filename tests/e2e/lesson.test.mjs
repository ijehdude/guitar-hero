import { assert, game, onStage, open, perform, press } from "./kit.mjs";

/** The sound check: it tells you what to press, sees that you did, and is not offered again. */
export default async function () {
  const t = await open(), { page } = t;
  // Whoever changes their mind while the band warms up is back on the wall at once.
  await press(t, "New here?");
  await page.waitForSelector(".curtain");
  await page.keyboard.press("Escape");
  await page.waitForSelector(".curtain", { state: "detached" });
  assert.deepEqual(await page.evaluate(() => [document.querySelector(".wall").inert, !!window.__fretstorm.show, document.activeElement.textContent.slice(0, 9)]), [false, false, "New here?"]);
  await press(t, "New here?");
  await onStage(t);
  await page.waitForSelector(".note:not(:empty)");
  await perform(t, 3.5);
  await page.waitForFunction(() => /Press A/.test(document.querySelector(".note").textContent));
  await page.waitForTimeout(3000);
  assert.ok(await game(page, (g) => g.show.tally.hits >= 2 && g.show.tally.misses === 0));
  await perform(t, 66);
  await page.waitForFunction(() => !window.__fretstorm.show, null, { timeout: 40000 });
  assert.equal(await page.getByRole("button", { name: "New here?" }).count(), 0, "only offered until you have done it");
  await t.close();
}
