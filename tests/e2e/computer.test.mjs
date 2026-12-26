import fs from "node:fs";
import os from "node:os";
import http from "node:http";
import path from "node:path";
import { spawn } from "node:child_process";
import { BASE, assert, game, open, openSong, ready } from "./kit.mjs";
import { music } from "./tune.mjs";

/** Pair with a computer, stream from it, and keep playing after it goes to sleep. */
export default async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fretstorm-e2e-")), port = 19000 + (process.pid % 900);
  fs.writeFileSync(path.join(dir, ".host.json"), JSON.stringify({ token: "e2e token/&~" }));
  fs.writeFileSync(path.join(dir, "Deep Purple - Smoke on the Water.wav"), await music());
  fs.writeFileSync(path.join(dir, "My Band - Demo 3.wav"), await music());
  // An old address that takes its time, and then answers after all.
  const old = http.createServer((q, r) => { setTimeout(() => { r.writeHead(200, { "Access-Control-Allow-Origin": "*", "Content-Type": "application/json" }); r.end(JSON.stringify({ files: ["Old Band - Yesterday.mp3"] })); }, 900); }).listen(port + 1000);
  const host = spawn(process.execPath, [path.resolve(import.meta.dirname, "../../tools/library-host.mjs")], { env: { ...process.env, MUSIC_DIR: dir, HOST_PORT: String(port), NO_TUNNEL: "1", PUBLIC_URL: "", ALLOW_ORIGIN: new URL(BASE).origin }, stdio: "ignore" });
  try {
    await new Promise((r) => setTimeout(r, 500));
    const t = await open({ w: 390, h: 844, touch: true, hash: `#connect=${encodeURIComponent(`http://localhost:${port}`)}~${encodeURIComponent("e2e token/&~")}` }), { page } = t;
    assert.ok(!page.url().includes("connect="), "the key leaves the address bar at once");
    await page.waitForSelector("dialog >> text=Connected");
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog", { state: "detached" });
    assert.equal(await page.locator(".tile[data-id=smoke-on-the-water]").count(), 1);

    // The same link opened in the tab the game is already in, while it is still waiting for an old address.
    await page.evaluate(([link, slow]) => { window.same = true; window.__fretstorm.change({ host: { baseUrl: slow, token: "x" } }); void window.__fretstorm.lib.connect(); location.hash = link; }, [`#connect=${encodeURIComponent(`http://localhost:${port}`)}~${encodeURIComponent("e2e token/&~")}`, `http://localhost:${port + 1000}`]);
    await page.waitForSelector("dialog >> text=Connected");
    await page.waitForTimeout(1100);
    assert.deepEqual(await game(page, (g) => [g.lib.host, g.lib.songs.some((s) => s.artist === "Old Band"), g.lib.songs.some((s) => s.title === "Demo 3")]), ["online", false, true], "the old address answers too late to matter");
    assert.ok(await page.evaluate(() => window.same && !location.hash && window.__fretstorm.settings.host), "paired without leaving the page");
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog", { state: "detached" });
    for (const song of [/Smoke on the Water/, /Demo 3/]) {
      await openSong(t, song);
      await ready(t);
      assert.equal(await page.locator(".problem").textContent(), "");
      await page.getByRole("button", { name: "Back to the wall" }).tap();
      await page.waitForSelector(".sheet", { state: "detached" });
    }

    // A second tab: unpaired there, then paired again. The first one follows, and does not write its own old copy back.
    const two = await t.context.newPage();
    await two.goto(`${BASE}?test`);
    await two.waitForSelector(".tool[data-host=online]");
    await two.evaluate(() => window.__fretstorm.lib.forgetHost());
    await page.waitForSelector(".tool[data-host=none]");
    await two.evaluate((link) => { location.hash = link; }, `#connect=${encodeURIComponent(`http://localhost:${port}`)}~${encodeURIComponent("e2e token/&~")}`);
    await page.waitForSelector(".tool[data-host=online]");
    await page.evaluate(() => window.__fretstorm.change({ difficulty: "hard" }));
    assert.ok(await two.evaluate(() => JSON.parse(localStorage.getItem("fretstorm.settings.v1")).host), "still paired");
    await two.waitForFunction(() => window.__fretstorm.settings.difficulty === "hard");
    await two.close();

    host.kill();
    t.expect(/ERR_CONNECTION_REFUSED|Failed to load resource/);
    await page.reload();
    await page.waitForSelector(".tool[data-host=offline]");
    assert.equal(await game(page, (g) => g.lib.where("smoke-on-the-water")), "saved");
    await openSong(t, /Smoke on the Water/);
    await ready(t);
    assert.equal(await page.locator(".problem").textContent(), "", "still plays from this device");
    assert.deepEqual(await game(page, (g) => g.lib.songs.filter((s) => s.group === "imports").map((s) => [s.artist, s.title])), [["My Band", "Demo 3"]], "and is still called what it is called");
    await t.close();
  } finally { host.kill(); old.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
