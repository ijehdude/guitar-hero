import { assert, game, onStage, open, openSong, press, ready } from "./kit.mjs";

/** Panels on top of panels, going back through them, and choosing your own keys. */
export default async function () {
  const t = await open(), { page } = t;
  const focus = () => page.evaluate(() => { const e = document.activeElement, d = e.closest("dialog"); return [d?.getAttribute("aria-label") ?? "", e.getAttribute("aria-label") ?? e.textContent.trim()]; });
  const panels = () => page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.getAttribute("aria-label")));
  const key = (code) => page.keyboard.press(code);
  const cap = (name) => page.getByRole("button", { name: new RegExp(`^${name}: `) });
  const bound = () => game(page, (g) => g.settings.bindings);

  // A wrong pairing link is answered where it was typed.
  await press(t, "Connect your computer");
  await page.getByLabel("Pairing link").fill("https://example.com/");
  await press(t, "Pair");
  assert.match(await page.locator("dialog .problem").textContent(), /does not look like/);
  await page.getByLabel("Pairing link").fill("https://example.com/x");
  assert.equal(await page.locator("dialog .problem").textContent(), "");
  await key("Escape");

  // Keys: one question at a time, and an unanswered one is forgotten with the panel.
  await press(t, "Settings");
  await page.evaluate(() => { for (const n of ["Green", "Red"]) document.querySelector(`[aria-label^="${n}: "]`).click(); }); // Safari clicks without moving the focus, as this does
  assert.equal(await page.locator(".cap.wait").count(), 1);
  await key("KeyJ");
  assert.deepEqual((await bound()).frets.slice(0, 2), ["KeyA", "KeyJ"], "the last one asked is the one that gets it");
  await page.evaluate(() => { document.querySelector('[aria-label^="Green: "]').click(); });
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("searchbox").click();
  await key("KeyS");
  assert.equal(await page.getByRole("searchbox").inputValue(), "s", "the search gets the letter");
  assert.equal((await bound()).frets[0], "KeyA");
  await page.getByRole("searchbox").fill("");

  await press(t, "Settings");
  await cap("Pause").click();
  await key("KeyA");
  assert.match(await page.locator("dialog .toast").last().textContent(), /Green is on that key/);
  await key("KeyP");
  await cap("Green").click();
  await key("KeyP");
  assert.deepEqual([(await bound()).frets[0], (await bound()).pause], ["KeyP", "KeyA"], "they trade places, where you can see it");
  await cap("Yellow").click();
  await key("ControlLeft");
  await cap("Bend").click();
  await key("AltLeft");
  await key("Escape");
  assert.deepEqual(await panels(), []);

  // Calibrating by keyboard: the space bar taps. It does not press whatever has the focus.
  await press(t, "Settings");
  await press(t, "Calibrate");
  assert.deepEqual(await focus(), ["Timing", "Tap"]);
  for (let i = 0; i < 3; i++) { await key("Space"); await page.waitForTimeout(150); }
  const more = () => page.locator('dialog[aria-label="Timing"] .lead').textContent();
  assert.deepEqual([await panels(), await more()], [["Settings", "Timing"], "9 more"]);
  await page.evaluate(() => document.activeElement.click()); // which is what a controller does
  assert.equal(await more(), "8 more");
  await key("Escape");
  await key("Escape");
  assert.deepEqual(await panels(), []);

  await openSong(t, /Signal Fires/, /Easy/);
  await ready(t);
  await press(t, "Play");
  await onStage(t);
  const held = () => game(page, (g) => g.show.judge.held);
  for (const [code, bits] of [["KeyP", 1], ["ControlLeft", 4]]) { await page.keyboard.down(code); assert.equal(await held(), bits, code); await page.keyboard.up(code); assert.equal(await held(), 0, code); }
  await page.keyboard.down("AltLeft");
  await page.keyboard.down("KeyJ");
  assert.equal(await held(), 2, "a fret still works while the bend is held");
  await page.waitForFunction(() => window.__fretstorm.show.bend > 0.5);
  await page.keyboard.up("KeyJ");
  await page.keyboard.up("AltLeft");

  // Arrows stay in the panel on top.
  await key("Escape");
  assert.deepEqual(await focus(), ["Paused", "Keep playing"]);
  await press(t, "Settings");
  assert.deepEqual((await focus())[0], "Settings", "inside, with no button chosen for you");
  assert.equal(await page.evaluate(() => document.activeElement.tagName), "DIALOG");
  await key("ArrowDown");
  const first = await focus();
  await key("ArrowDown");
  const second = await focus();
  assert.deepEqual([first[0], second[0]], ["Settings", "Settings"]);
  assert.notEqual(first[1], second[1]);
  await key("Escape");
  assert.deepEqual(await panels(), ["Paused"], "one step at a time");

  // From a song to practice: back closes the panel first, then the song's page.
  await press(t, "Practice this part");
  await page.waitForSelector('dialog[aria-label="Practice"]');
  await page.waitForSelector(".sheet");
  await page.goBack();
  await page.waitForSelector("dialog", { state: "detached" });
  assert.equal(await page.locator(".sheet").count(), 1, "the song is still open");
  await page.goBack();
  await page.waitForSelector(".sheet", { state: "detached" });
  await t.close();
}
