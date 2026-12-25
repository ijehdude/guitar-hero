import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { BASE, assert, game, open, openSong, ready } from "./kit.mjs";
import { music } from "./tune.mjs";

/** Pair with a computer, stream from it, and keep playing after it goes to sleep. */
export default async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fretstorm-e2e-")), port = 19000 + (process.pid % 900);
  fs.writeFileSync(path.join(dir, ".host.json"), JSON.stringify({ token: "e2e token/&~" }));
  fs.writeFileSync(path.join(dir, "Deep Purple - Smoke on the Water.wav"), await music());
  const host = spawn(process.execPath, [path.resolve(import.meta.dirname, "../../tools/library-host.mjs")], { env: { ...process.env, MUSIC_DIR: dir, HOST_PORT: String(port), NO_TUNNEL: "1", PUBLIC_URL: "", ALLOW_ORIGIN: new URL(BASE).origin }, stdio: "ignore" });
  try {
    await new Promise((r) => setTimeout(r, 500));
    const t = await open({ w: 390, h: 844, touch: true, hash: `#connect=${encodeURIComponent(`http://localhost:${port}`)}~${encodeURIComponent("e2e token/&~")}` }), { page } = t;
    assert.ok(!page.url().includes("connect="), "the key leaves the address bar at once");
    await page.waitForSelector("dialog >> text=Connected");
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog", { state: "detached" });
    assert.equal(await page.locator(".tile[data-id=smoke-on-the-water]").count(), 1);

    // The same link opened in the tab the game is already in.
    await page.evaluate((link) => { window.same = true; window.__fretstorm.change({ host: null }); location.hash = link; }, `#connect=${encodeURIComponent(`http://localhost:${port}`)}~${encodeURIComponent("e2e token/&~")}`);
    await page.waitForSelector("dialog >> text=Connected");
    assert.ok(await page.evaluate(() => window.same && !location.hash && window.__fretstorm.settings.host), "paired without leaving the page");
    await page.keyboard.press("Escape");
    await page.waitForSelector("dialog", { state: "detached" });
    await openSong(t, /Smoke on the Water/);
    await ready(t);
    assert.equal(await page.locator(".problem").textContent(), "");
    await page.getByRole("button", { name: "Back to the wall" }).tap();
    await page.waitForSelector(".sheet", { state: "detached" });

    host.kill();
    t.expect(/ERR_CONNECTION_REFUSED|Failed to load resource/);
    await page.reload();
    await page.waitForSelector(".tool[data-host=offline]");
    assert.equal(await game(page, (g) => g.lib.where("smoke-on-the-water")), "saved");
    await openSong(t, /Smoke on the Water/);
    await ready(t);
    assert.equal(await page.locator(".problem").textContent(), "", "still plays from this device");
    await t.close();
  } finally { host.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
}
