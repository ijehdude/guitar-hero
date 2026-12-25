import { assert, game, onStage, open, perform, press } from "./kit.mjs";

/** The sound check: it tells you what to press, sees that you did, and is not offered again. */
export default async function () {
  const t = await open(), { page } = t;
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
