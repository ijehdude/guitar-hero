import { assert, game, onStage, open, openSong, press, ready } from "./kit.mjs";
import { music, silence } from "./tune.mjs";

/** Your own file: added, listened to, charted, still there tomorrow, and gone when you say so. */
export default async function () {
  const t = await open(), { page } = t;
  const add = async (...files) => { const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press(t, /Choose files|Add your songs/)]); await chooser.setFiles(files); };
  const wall = async () => { await page.keyboard.press("Escape"); await page.waitForSelector(".sheet", { state: "detached" }); };
  await add({ name: "Test Band - Practice Room.wav", mimeType: "audio/wav", buffer: await music() }, { name: "holiday.txt", mimeType: "text/plain", buffer: Buffer.from("no") });
  await page.waitForSelector(".tile >> text=Test Band");
  assert.match(await page.locator(".toasts").textContent(), /Practice Room is on the wall.*holiday\.txt is not a music file/);
  await openSong(t, /Practice Room/, /Expert/);
  assert.equal(await page.locator(".toast").count(), 0, "news from the wall stays there");
  await ready(t);
  assert.match(await page.locator(".facts").textContent(), /128 bpm/, "hears the tempo");
  const own = Number(/(\d+) notes/.exec(await page.locator(".facts").textContent())[1]);
  assert.ok(own > 40, `${own} notes written`);
  await press(t, "Watch it played");
  await onStage(t);
  // A file dropped in the middle of a song must not take the browser away from the game.
  const drag = (type, name = "A Band - Dropped.wav") => page.evaluate(([type, name]) => {
    const d = new DataTransfer();
    d.items.add(new File(["sound"], name, { type: "audio/wav" }));
    const e = new DragEvent(type, { dataTransfer: d, bubbles: true, cancelable: true });
    document.body.dispatchEvent(e);
    return [e.defaultPrevented, !!document.querySelector(".drop")];
  }, [type, name]);
  assert.deepEqual([await drag("dragenter"), await drag("dragover"), await drag("drop")], [[false, false], [true, false], [true, false]]);
  await page.waitForTimeout(4500);
  assert.ok(await game(page, (g) => g.show.tally.hits > 3 && g.show.tally.misses === 0));
  assert.equal(await game(page, (g) => g.lib.songs.some((s) => s.title === "Dropped")), false);

  await page.reload();
  await page.waitForSelector(".tile >> text=Test Band");
  await openSong(t, /Practice Room/);
  const t0 = Date.now();
  await ready(t);
  assert.ok(Date.now() - t0 < 2500, "the second time it already knows the song");
  const facts = await page.locator(".facts").textContent();
  await wall();

  // Phones close the storage of a page left in the background. One dead connection must go unnoticed; no storage at all must not cost you the song.
  const other = async () => { await openSong(t, /Slow Burn/); await ready(t); await wall(); }; // so that nothing is left in memory
  await other();
  await page.evaluate(() => { const real = IDBDatabase.prototype.transaction; window.dead = 1; IDBDatabase.prototype.transaction = function (...a) { if (window.dead-- > 0) throw new DOMException("closing", "InvalidStateError"); return real.apply(this, a); }; });
  await openSong(t, /Practice Room/);
  await ready(t);
  assert.equal(await page.locator(".problem").textContent(), "");
  assert.ok(await page.evaluate(() => window.dead < 0), "a dead connection was met");
  await wall();
  await other();
  await page.evaluate(() => { window.dead = 1e9; });
  await openSong(t, /Practice Room/);
  await page.waitForSelector(".problem:not(:empty)");
  assert.match(await page.locator(".problem").textContent(), /not answering/);
  await page.evaluate(() => { window.dead = 0; });
  await press(t, "Try again");
  await onStage(t); // it was the way in, so it goes in
  await page.keyboard.press("Escape");
  await press(t, "Leave the stage");
  await page.waitForFunction(() => /notes/.test(document.querySelector(".facts")?.textContent));
  assert.equal(await page.locator(".facts").textContent(), facts);
  // The show is over, so a file dropped here is welcome again.
  await drag("dragenter");
  await drag("drop", "A Band - Encore.wav");
  await page.waitForFunction(() => window.__fretstorm.lib.songs.some((s) => s.title === "Encore"));
  await game(page, (g) => g.lib.removeSaved(g.lib.songs.find((s) => s.title === "Encore").id));

  // A slip of the finger can be taken back.
  await press(t, "Remove from this device");
  await page.waitForSelector(".tile >> text=Test Band", { state: "detached" });
  await page.evaluate(() => { const b = [...document.querySelectorAll(".toast button")].at(-1); b.click(); b.click(); }); // twice, in a hurry
  await page.waitForSelector(".tile >> text=Test Band");
  assert.equal(await page.locator(".toast", { hasText: /could not|already/ }).count(), 0);
  await openSong(t, /Practice Room/);
  await ready(t);
  assert.equal(await page.locator(".facts").textContent(), facts);
  await wall();

  // If the storage will not let go of it, or not take it back, you are told, and what you see is what there is.
  const stuck = (on) => page.evaluate((v) => { window.dead = v ? 1e9 : 0; }, on), words = (re) => page.waitForFunction(([src]) => [...document.querySelectorAll(".toast")].some((e) => new RegExp(src).test(e.textContent)), [re.source]);
  await openSong(t, /Practice Room/);
  await ready(t);
  await stuck(true);
  await press(t, "Remove from this device");
  await words(/could not be removed/);
  await stuck(false);
  assert.equal(await page.locator(".tile >> text=Test Band").count(), 1, "still on the wall");
  await openSong(t, /Practice Room/);
  await press(t, "Remove from this device");
  await words(/was removed/);
  await stuck(true);
  await press(t, "Undo");
  await words(/could not be put back/);
  await stuck(false);
  assert.equal(await page.locator(".tile >> text=Test Band").count(), 0);
  await add({ name: "Test Band - Practice Room.wav", mimeType: "audio/wav", buffer: await music() });
  await page.waitForSelector(".tile >> text=Test Band");

  // A new take under the same name, exactly as long as the old one, gets its own notes.
  assert.equal((await music(20)).length, (await music()).length);
  const edits = await game(page, (g) => g.lib.edit("imp:test band practice room wav"));
  await add({ name: "Test Band - Practice Room.wav", mimeType: "audio/wav", buffer: await music(20) });
  await page.waitForFunction((n) => window.__fretstorm.lib.edit("imp:test band practice room wav") > n, edits);
  // And if the file changes again while its page is open, whether it is still being read or not, the page follows.
  await openSong(t, /Practice Room/);
  const swap = async (from) => page.evaluate(async (bytes) => {
    const s = atob(bytes), b = Uint8Array.from({ length: s.length }, (_, i) => s.charCodeAt(i));
    await window.__fretstorm.lib.import([new File([b], "Test Band - Practice Room.wav", { type: "audio/wav" })]);
  }, (await music(from)).toString("base64"));
  const reads = (what) => page.waitForFunction((x) => !document.querySelector(".go.busy") && /notes/.test(document.querySelector(".facts").textContent) && (document.querySelector(".facts").textContent === x[0]) === x[1], [facts, what], { timeout: 90000 });
  assert.ok(await page.evaluate(() => !!document.querySelector(".go.busy")), "still reading");
  await swap();
  await reads(true);
  await swap(20);
  await reads(false);
  await swap();
  await reads(true);
  await wall();
  await openSong(t, /Practice Room/);
  await ready(t);
  assert.equal(await page.locator(".facts").textContent(), facts);

  // Dropped on the wall, a file is welcome.
  await wall();
  assert.deepEqual([await drag("dragenter"), await drag("dragover"), await drag("drop")], [[false, true], [true, true], [true, false]]);
  await page.waitForSelector(".tile >> text=A Band");
  await openSong(t, /Dropped/);
  await press(t, "Remove from this device");
  await page.waitForSelector(".tile >> text=A Band", { state: "detached" });
  await openSong(t, /Practice Room/);
  await press(t, "Remove from this device");
  await page.waitForSelector(".tile >> text=Test Band", { state: "detached" });
  await page.reload();
  await page.waitForSelector(".tile");
  assert.equal(await page.locator(".tile").count(), 5);

  // A live version does not wipe out the record. The same file again is still the same song, also after a reload.
  const wav = (name) => ({ name, mimeType: "audio/wav", buffer: silent }), silent = await silence();
  await add(wav("Metallica - One.wav"));
  await page.waitForSelector(".tile[data-id=one]");
  await page.reload();
  await page.waitForSelector(".tile[data-id=one]");
  await add(wav("Metallica - One (Live 1989).wav"));
  await page.waitForSelector(".tile >> text=/One \\(Live 1989\\)/", { state: "attached" });
  assert.equal(await page.locator(".tile[data-id=one]").count(), 1);
  const before = await game(page, (g) => [g.lib.songs.length, g.lib.edit("one")]);
  await add(wav("Metallica - One.wav"));
  await page.waitForFunction((n) => window.__fretstorm.lib.edit("one") > n, before[1]);
  assert.equal(await game(page, (g) => g.lib.songs.length), before[0]);

  // A full device is not the file's fault.
  await page.evaluate(() => { const real = IDBObjectStore.prototype.put; window.full = true; IDBObjectStore.prototype.put = function (...a) { if (window.full) throw new DOMException("full", "QuotaExceededError"); return real.apply(this, a); }; });
  await add({ name: "Big.wav", mimeType: "audio/wav", buffer: await silence() });
  await words(/Big\.wav could not be kept on this device/);
  await page.evaluate(() => { window.full = false; });

  // Something that only claims to be music.
  await add({ name: "Broken.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("this is not music") }, { name: "Silence.wav", mimeType: "audio/wav", buffer: await silence() });
  for (const [name, says] of [[/Broken/, /cannot read/i], [/Silence/, /nothing in this file to play/i]]) {
    await openSong(t, name);
    await page.waitForSelector(".problem:not(:empty)");
    assert.match(await page.locator(".problem").textContent(), says);
    await wall();
  }
  await t.close();
}
