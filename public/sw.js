/* Lets the game open without a connection. Pages come from the network first, so a new version is never missed;
   files under /assets/ have their contents in their name, so once fetched they are good for ever. */
const CACHE = "fretstorm-app-2";
const KEEP = 90;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("fretstorm-app-") && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin || r.headers.has("range")) return;
  if (u.pathname.includes("/assets/")) e.respondWith(kept(r));
  else if (r.mode === "navigate" || /\.(svg|png|webmanifest)$/.test(u.pathname)) e.respondWith(fresh(r));
});

async function kept(r) {
  const c = await caches.open(CACHE), hit = await c.match(r);
  if (hit) return hit;
  const res = await fetch(r);
  if (res.ok) {
    await c.put(r, res.clone());
    const keys = await c.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - KEEP))) await c.delete(old);
  }
  return res;
}

async function fresh(r) {
  const c = await caches.open(CACHE), key = r.mode === "navigate" ? new URL("./", self.registration.scope).href : r;
  try {
    const res = await fetch(r);
    if (res.ok) await c.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = await c.match(key);
    if (hit) return hit;
    throw err;
  }
}
