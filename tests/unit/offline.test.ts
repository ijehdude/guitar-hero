import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const HOME = "https://app.example/", FILES = ["assets/index-1.js", "assets/show-1.js", "icon.svg"];

/** The offline helper in a made-up browser: a network that can be off, or hang, or lose a file, and a cache that can be full. */
function helper(files = FILES, cache = new Map<string, string>()) {
  const w = { online: true, hangs: false, full: false, lost: "", page: "", asked: [] as string[] };
  const key = (r: unknown) => (typeof r === "string" ? r : (r as { url: string }).url);
  const c = {
    // Everything here was served with "Vary: Origin", and a page's own scripts are asked for with an origin.
    match: async (r: unknown, o?: { ignoreVary?: boolean }) => { const b = cache.get(key(r)); return b === undefined || (typeof r !== "string" && !o?.ignoreVary) ? undefined : new Response(b); }, delete: async (r: unknown) => cache.delete(key(r)), keys: async () => [...cache.keys()].map((url) => ({ url })),
    put: async (r: unknown, res: Response) => { if (w.full) throw new Error("QuotaExceededError"); cache.set(key(r), await res.text()); },
  };
  const on: Record<string, (e: unknown) => void> = {};
  const self = { location: { origin: new URL(HOME).origin }, registration: { scope: HOME }, clients: { claim: async () => {} }, skipWaiting() {}, addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; } };
  const source = fs.readFileSync(path.resolve(import.meta.dirname, "../../public/sw.js"), "utf8").replace("const FILES = [];", `const FILES = ${JSON.stringify(files)};`);
  vm.runInNewContext(source, {
    self, URL, Promise, Response, Set,
    setTimeout: (f: () => void) => setTimeout(f, 5), // nobody waits four seconds in a test
    caches: { open: async () => c, keys: async () => ["fretstorm-app-1"], delete: async () => true, match: c.match },
    fetch: async (r: unknown) => {
      const url = key(r);
      w.asked.push(url);
      if (!w.online || (w.lost && url.includes(w.lost))) throw new TypeError("offline");
      if (w.hangs) await new Promise((r) => setTimeout(r, 60));
      return new Response(w.page && url.split("?")[0] === HOME ? w.page : `from the network: ${url}`);
    },
  });
  const wait = async (name: string, extra: object = {}) => { const jobs: Promise<unknown>[] = []; let answer: Promise<Response> | undefined; on[name]({ ...extra, waitUntil: (p: Promise<unknown>) => jobs.push(p), respondWith: (p: Promise<Response>) => { answer = p; } }); const got = answer && (await answer.then((r) => r.text())); for (const j of jobs) await j; return got; };
  return { w, cache, install: () => wait("install"), activate: () => wait("activate"), get: (p: string, mode = "cors") => wait("fetch", { request: { method: "GET", url: HOME + p, mode, headers: new Headers() } }) };
}

test("one visit is enough to play without a connection", async () => {
  const s = helper();
  await s.install(); await s.activate();
  s.w.online = false;
  for (const f of FILES) assert.match((await s.get(f))!, new RegExp(f));
  assert.match((await s.get("?test", "navigate"))!, /network: https:\/\/app\.example\/$/);
  await assert.rejects(s.get("assets/other.js"));
});

test("full storage costs nothing but the next visit", async () => {
  const s = helper();
  s.w.full = true;
  await s.install(); await s.activate();
  assert.match((await s.get("", "navigate"))!, /network/, "the new page, not an old one");
  assert.match((await s.get(FILES[0]))!, /network/);
});

test("a new version comes from the network, and old files go in time", async () => {
  const s = helper();
  for (let i = 0; i < 100; i++) s.cache.set(`${HOME}assets/old-${i}.js`, "old");
  await s.install(); await s.activate();
  assert.equal([...s.cache.keys()].filter((k) => k.includes("old-")).length, 60);
  for (const f of FILES) assert.ok(s.cache.has(HOME + f));
  s.cache.set(HOME, "yesterday's page");
  assert.match((await s.get("", "navigate"))!, /network/);
  const asked = s.w.asked.length;
  await s.get(FILES[1]);
  assert.equal(s.w.asked.length, asked, "files with a fixed content are not fetched twice");
  await s.install();
  assert.deepEqual(s.w.asked.slice(asked).sort(), [HOME, HOME + "icon.svg"], "only what can change under the same name");
});

test("an update that breaks off halfway leaves the version before it in working order", async () => {
  const one = '<script src="./assets/index-1.js">', two = '<script src="./assets/index-2.js">';
  const old = helper();
  old.w.page = one;
  await old.install(); await old.activate();
  // The new page arrives through the old helper, which knows nothing of its files.
  old.w.page = two;
  assert.equal(await old.get("", "navigate"), two, "it is shown");
  assert.equal(old.cache.get(HOME), one, "but not kept");
  // Then the new helper comes, and the connection drops before the stage does.
  const s = helper(["assets/index-2.js", "assets/show-2.js", "icon.svg"], old.cache);
  s.w.page = two;
  s.w.lost = "show-2";
  await s.install(); await s.activate();
  assert.equal(s.cache.get(HOME), one);
  s.w.online = false;
  assert.equal(await s.get("", "navigate"), one);
  for (const f of FILES) assert.ok(await s.get(f), `${f} is still there`);
  // The next visit makes up for it.
  s.w.online = true;
  s.w.lost = "";
  await s.get("", "navigate");
  assert.equal(s.cache.get(HOME), two);
  s.w.online = false;
  assert.match((await s.get("assets/show-2.js"))!, /network/);
});

test("a picture opened in a tab does not take the place of the game", async () => {
  const s = helper();
  await s.install(); await s.activate();
  const page = s.cache.get(HOME);
  assert.match((await s.get("icon.svg", "navigate"))!, /icon/);
  assert.equal(s.cache.get(HOME), page);
  s.w.online = false;
  assert.equal(await s.get("index.html", "navigate"), page);
  assert.match((await s.get("icon.svg", "navigate"))!, /icon/);
});

test("a connection that hangs does not keep the game from opening", async () => {
  const s = helper();
  await s.install(); await s.activate();
  s.cache.set(HOME, "the copy we have");
  s.w.hangs = true;
  assert.equal(await s.get("", "navigate"), "the copy we have");
  assert.match(s.cache.get(HOME)!, /network/, "and the answer still counts when it comes");
  s.cache.clear();
  assert.match((await s.get("", "navigate"))!, /network/, "with no copy there is nothing to do but wait");
});
