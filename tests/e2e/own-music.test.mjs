import { assert, game, onStage, open, openSong, press, ready } from "./kit.mjs";
import { music } from "./tune.mjs";

/** Your own file: added, listened to, charted, still there tomorrow, and gone when you say so. */
export default async function () {
  const t = await open(), { page } = t;
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press(t, "Choose files")]);
  await chooser.setFiles([{ name: "Test Band - Practice Room.wav", mimeType: "audio/wav", buffer: await music() }, { name: "holiday.txt", mimeType: "text/plain", buffer: Buffer.from("no") }]);
  await page.waitForSelector(".tile >> text=Test Band");
  assert.match(await page.locator(".toasts").textContent(), /Practice Room is on the wall/);
  await openSong(t, /Practice Room/, /Expert/);
  await ready(t);
  assert.match(await page.locator(".facts").textContent(), /128 bpm/, "hears the tempo");
  const own = Number(/(\d+) notes/.exec(await page.locator(".facts").textContent())[1]);
  assert.ok(own > 40, `${own} notes written`);
  await press(t, "Watch it played");
  await onStage(t);
  await page.waitForTimeout(4500);
  assert.ok(await game(page, (g) => g.show.tally.hits > 3 && g.show.tally.misses === 0));

  await page.reload();
  await page.waitForSelector(".tile >> text=Test Band");
  await openSong(t, /Practice Room/);
  const t0 = Date.now();
  await ready(t);
  assert.ok(Date.now() - t0 < 2500, "the second time it already knows the song");
  await press(t, "Remove from this device");
  await page.waitForSelector(".tile >> text=Test Band", { state: "detached" });
  await page.reload();
  await page.waitForSelector(".tile");
  assert.equal(await page.locator(".tile").count(), 5);

  // Something that only claims to be music.
  const [again] = await Promise.all([page.waitForEvent("filechooser"), press(t, "Choose files")]);
  await again.setFiles({ name: "Broken.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("this is not music") });
  await openSong(t, /Broken/);
  await page.waitForSelector(".problem:not(:empty)");
  assert.match(await page.locator(".problem").textContent(), /cannot read/i);
  await t.close();
}
