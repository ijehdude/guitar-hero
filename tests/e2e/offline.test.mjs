import { assert, game, onStage, open, openSong, press, ready } from "./kit.mjs";

/** Played once, playable on a train. Also: panels, search and small windows. */
export default async function () {
  const t = await open({ w: 820, h: 1180 }), { page, context } = t;
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  await page.reload(); // now through the offline helper
  await openSong(t, /Signal Fires/);
  await ready(t);
  await press(t, "Watch it played");
  await onStage(t);
  await page.waitForTimeout(800);
  await context.setOffline(true);
  t.expect(/ERR_INTERNET_DISCONNECTED|Failed to load resource/);
  await page.reload();
  await page.waitForSelector(".tile");
  await openSong(t, /Signal Fires/);
  await ready(t);
  assert.equal(await page.locator(".problem").textContent(), "");
  await press(t, "Watch it played");
  await onStage(t);
  await page.waitForTimeout(1500);
  assert.ok(await game(page, (g) => g.show.info.t > -3));
  await context.setOffline(false);
  await page.reload();

  await page.getByRole("searchbox").fill("ICE driver");
  await page.waitForFunction(() => document.querySelectorAll(".tile").length === 1);
  await page.getByRole("searchbox").fill("zzz");
  await page.waitForSelector(".nothing");
  await page.getByRole("searchbox").fill("");
  await press(t, "Settings");
  await page.getByRole("switch", { name: /Shapes on the notes/ }).check();
  await page.getByRole("button", { name: /Green: A/ }).click();
  await page.keyboard.press("KeyS"); // already red's key: the two swap
  await page.waitForSelector("button[aria-label^='Red: A']");
  await page.reload();
  assert.deepEqual(await game(page, (g) => [g.settings.shapes, g.settings.bindings.frets.join()]), [true, "KeyS,KeyA,KeyD,KeyF,KeyG"]);
  await t.close();
}
