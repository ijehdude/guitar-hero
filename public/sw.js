/* Lets the game open without a connection. Pages come from the network first, so a new version is never missed;
   files under /assets/ have their contents in their name, so once fetched they are good for ever. */
const CACHE = "fretstorm-app-2";
const FILES = []; // everything in this version, filled in by the build
const SPARE = 60; // files of earlier versions to keep, for tabs that still run one
const PATIENCE = 4000; // ms for a connection that is there but does not answer, before the copy we have will do

self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(stock()); });
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("fretstorm-app-") && k !== CACHE) await caches.delete(k);
  await tidy();
  await self.clients.claim();
})()));

self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin || r.headers.has("range")) return;
  if (u.pathname.includes("/assets/")) e.respondWith(kept(e));
  else if (r.mode === "navigate" || /\.(svg|png|webmanifest)$/.test(u.pathname)) e.respondWith(fresh(e));
});

const at = (f) => new URL(f, self.registration.scope).href;
const HOME = at("./"), LASTING = FILES.filter((f) => f.startsWith("assets/"));
/** Some servers mark every answer as different for each page that asks. Ours are not. */
const find = (r) => caches.match(r, { cacheName: CACHE, ignoreVary: true }).catch(() => undefined);
/** Storage can be full. That must cost the next visit some time, never this one its answer. */
async function store(key, res) { try { await (await caches.open(CACHE)).put(key, res); return true; } catch { return false; } }
/** Fetch and keep. What fails now is fetched when it is needed. */
const take = async (f, how) => { try { const res = await fetch(at(f), how); return res.ok && (await store(at(f), res)); } catch { return false; } };

/** Fetch the whole game on the first visit, so that one visit is enough. */
async function stock() {
  const page = await fetch(HOME, { cache: "no-cache" }).catch(() => null);
  await Promise.all([page?.ok && keepPage(page), ...FILES.filter((f) => !LASTING.includes(f)).map((f) => take(f, { cache: "no-cache" }))]);
}

/**
 * The page goes into the cache last, once everything it needs is there. Until then the one before it stays, with its own files,
 * or a connection lost halfway through an update would leave a game that does not open. A page that asks for files
 * we have never heard of belongs to a newer version, which brings a helper of its own.
 */
async function keepPage(page) {
  const text = await page.clone().text();
  if (!(text.match(/assets\/[\w.-]+/g) ?? []).every((f) => LASTING.includes(f))) return;
  const all = await Promise.all(LASTING.map(async (f) => (await find(at(f))) !== undefined || take(f)));
  if (all.every(Boolean)) await store(HOME, page);
}

async function kept(e) {
  const hit = await find(e.request);
  if (hit) return hit;
  const res = await fetch(e.request);
  if (res.ok) e.waitUntil(store(e.request, res.clone()));
  return res;
}

async function fresh(e) {
  // Only the page itself: somebody may open one of the pictures in a tab.
  const page = e.request.mode === "navigate" && [HOME, at("index.html")].includes(e.request.url.replace(/[?#].*/, "")), key = page ? HOME : e.request;
  const net = fetch(e.request);
  e.waitUntil(net.then((res) => { if (res.ok) { const copy = res.clone(); return page ? keepPage(copy) : store(key, copy); } }).catch(() => {}));
  const res = await Promise.race([net.catch(() => null), new Promise((r) => setTimeout(r, PATIENCE))]);
  return res ?? (await find(key)) ?? net;
}

async function tidy() {
  try {
    const c = await caches.open(CACHE), now = new Set(FILES.map(at));
    const old = (await c.keys()).filter((k) => k.url.includes("/assets/") && !now.has(k.url));
    for (const k of old.slice(0, Math.max(0, old.length - SPARE))) await c.delete(k);
  } catch { /* try again next time */ }
}
