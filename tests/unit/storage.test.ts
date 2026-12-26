import { test } from "node:test";
import assert from "node:assert/strict";
import { Shelf } from "../../src/library/db.ts";

/** Just enough of IndexedDB: a store for each name, connections that can die, and a disk that can be full. */
function disk() {
  const all = new Map<string, Map<string, unknown>>(), d = { opened: 0, dead: false, full: false, away: false, onclose: null as (() => void) | null };
  const later = (f: () => void) => setTimeout(f);
  const request = (work: () => unknown) => ({ result: undefined as unknown, error: null as Error | null, work });
  const store = (kept: Map<string, unknown>) => ({
    get: (k: string) => request(() => kept.get(k)), getAllKeys: () => request(() => [...kept.keys()]), delete: (k: string) => request(() => void kept.delete(k)),
    add: (v: unknown, k: string) => request(() => { if (kept.has(k)) throw Object.assign(new Error("there already"), { name: "ConstraintError" }); kept.set(k, v); return k; }),
    put: (v: unknown, k: string) => request(() => { if (d.full) throw Object.assign(new Error("full"), { name: "QuotaExceededError" }); kept.set(k, v); return k; }),
  });
  (globalThis as { indexedDB?: unknown }).indexedDB = { open(name: string) {
    if (!all.has(name)) all.set(name, new Map());
    const r = { result: null as unknown, error: null as Error | null, onsuccess: () => {}, onerror: () => {} };
    d.opened++;
    if (d.away) { r.error = new Error("no storage"); later(() => r.onerror()); return r; }
    let alive = true;
    d.dead = false;
    r.result = { close() {}, transaction() {
      if (d.dead || !alive) { alive = false; throw Object.assign(new Error("closing"), { name: "InvalidStateError" }); }
      const tx = { error: null as Error | null, oncomplete: () => {}, onerror: () => {}, onabort: () => {}, objectStore: () => Object.fromEntries(Object.entries(store(all.get(name)!)).map(([n, f]) => [n, (...a: never[]) => { const q = (f as (...a: never[]) => ReturnType<typeof request>)(...a); later(() => { try { q.result = q.work(); tx.oncomplete(); } catch (e) { tx.error = e as Error; tx.onabort(); } }); return q; }])) };
      return tx;
    } };
    later(() => r.onsuccess());
    return r;
  } };
  return d;
}

test("a connection that was closed in the background is opened again", async () => {
  const d = disk(), s = new Shelf<string>("db", "songs");
  assert.equal(await s.put("a", "music"), true);
  d.dead = true;
  assert.equal(await s.get("a"), "music");
  assert.equal(d.opened, 2);
  assert.deepEqual([await s.keys(), await s.get("b")], [["a"], undefined]);
  assert.equal(d.opened, 2, "one connection is enough");
});

test("no answer is not the same as nothing there", async () => {
  const d = disk(), s = new Shelf<string>("db", "songs");
  d.away = true;
  await assert.rejects(s.get("a"));
  assert.deepEqual([await s.keys(), await s.put("a", "x"), await s.remove("a")], [[], false, false]);
  d.away = false;
  assert.equal(await s.get("a"), undefined, "and it recovers by itself");
});

test("a full disk says so at once", async () => {
  const d = disk(), s = new Shelf<string>("db", "songs");
  d.full = true;
  assert.equal(await s.put("a", "x"), false);
  assert.equal(d.opened, 1, "no second try");
});

test("records set in two tabs are both kept", async () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });
  type Scores = typeof import("../../src/app/scores.ts");
  const at = "../../src/app/scores.ts", one = (await import(`${at}?one`)) as Scores, two = (await import(`${at}?two`)) as Scores;
  const r = (score: number, full = false) => ({ score, stars: 3, accuracy: 0.9, streak: 9, full, at: 0 });
  assert.equal(one.submit("a", "hard", r(100, true)), true);
  assert.equal(two.submit("b", "hard", r(50)), true);
  assert.equal(two.submit("a", "hard", r(80)), false, "the other tab's record stands");
  assert.equal(two.submit("a", "hard", r(120)), true);
  const three = (await import(`${at}?three`)) as Scores;
  assert.deepEqual([three.best("a", "hard")?.score, three.best("a", "hard")?.full, three.best("b", "hard")?.score], [120, true, 50]);
  // A full combo stays, whichever tab made it, and whichever has the better score.
  assert.equal(one.submit("b", "hard", r(40, true)), false);
  two.submit("b", "hard", r(60));
  one.submit("c", "hard", r(1));
  const four = (await import(`${at}?four`)) as Scores;
  assert.deepEqual([four.best("b", "hard")?.score, four.best("b", "hard")?.full, four.best("c", "hard")?.score], [60, true, 1]);
});

test("two lots of files at once both keep their titles", async () => {
  const store = new Map<string, string>();
  disk();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });
  const { Library } = await import("../../src/library/library.ts"), lib = new Library(), file = (name: string) => new File(["music"], name, { type: "audio/mpeg" });
  let first: string[] = [];
  const titles = () => Object.values(JSON.parse(store.get("fretstorm.imports.v1") ?? "{}") as Record<string, { title: string }>).map((n) => n.title).sort();
  lib.onChange(() => { if (!first.length) first = titles(); });
  const [a, b] = await Promise.all([lib.import([file("Кино - Группа крови.mp3"), file("Band - Two.mp3"), file("Band - Three.mp3")]), lib.import([file("Band - Four.mp3"), file("notes.txt")].map((f) => (f.name.endsWith("txt") ? new File([""], f.name) : f)))]);
  assert.deepEqual([a.added.length, b.added.length, b.refused], [3, 1, ["notes.txt"]]);
  assert.deepEqual(titles(), ["Four", "Three", "Two", "Группа крови"]);
  assert.ok(first.length > 0, "written down before the wall shows them: the page may be closed at any time");
});

test("another recording of a song never takes the place of the one that is here", async () => {
  const store = new Map<string, string>(), at = "../../src/library/library.ts";
  disk();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });
  const { Library } = (await import(`${at}?takes`)) as typeof import("../../src/library/library.ts"), lib = new Library();
  const file = (name: string, sound: string) => new File([sound], name, { type: "audio/mpeg" }), sound = async (id: string) => (await lib.file(id, () => {})).text();
  const add = async (...f: File[]) => (await lib.import(f)).added.map((s) => [s.id, s.title]);
  assert.deepEqual(await add(file("Metallica - One.mp3", "studio")), [["one", "One"]]);
  const live = "imp:metallica one live 1989 mp3";
  assert.deepEqual(await add(file("Metallica - One (Live 1989).mp3", "live")), [[live, "One (Live 1989)"]]);
  assert.deepEqual([await sound("one"), await sound(live)], ["studio", "live"]);
  // The same name is the same song, with whatever is in the file now.
  assert.deepEqual(await add(file("Metallica - One.mp3", "studio, louder"), file("metallica_one (live 1989).mp3", "live, louder")), [["one", "One"], [live, "One (live 1989)"]].map(([id]) => [id, lib.find(id)!.title]));
  assert.deepEqual([await sound("one"), await sound(live)], ["studio, louder", "live, louder"]);
  // Taken off and put back, it is still known by its name.
  await (await lib.removeSaved("one"))!.undo!();
  await add(file("Metallica - One (demo).mp3", "demo"));
  assert.equal(await sound("one"), "studio, louder");
  // Undo does not cost you what you added in the meantime.
  const { undo } = (await lib.removeSaved("one"))!;
  await add(file("Metallica - One.flac", "better"));
  assert.deepEqual([await undo!(), await sound("one")], ["there", "better"]);
  // A file that cannot be copied can be removed, but nobody is promised a way back.
  const big = file("Queen - Bohemian Rhapsody.wav", "huge");
  big.arrayBuffer = () => Promise.reject(new Error("no memory"));
  const [[rhapsody]] = await add(big);
  assert.deepEqual(await lib.removeSaved(rhapsody), {});
  // A second tab does not know what the first has stored, but the storage does.
  const tab = new ((await import(`${at}?tab`)) as typeof import("../../src/library/library.ts")).Library();
  assert.equal(tab.isSaved("one"), false);
  assert.deepEqual((await tab.import([file("Metallica - One (1988).mp3", "from the other tab")])).added.map((s) => s.id), ["imp:metallica one 1988 mp3"]);
  assert.equal(await sound("one"), "better");
  // A file that has a place of its own goes back there, even when the record it is a version of has been taken off.
  await lib.removeSaved("one");
  assert.deepEqual(await add(file("Metallica - One (Live 1989).mp3", "live, repaired")), [[live, "One (Live 1989)"]]);
  assert.deepEqual([await sound(live), lib.isSaved("one")], ["live, repaired", false]);
  // Two lots at the same moment, before either is on the wall.
  const [a, b] = await Promise.all([add(file("Queen - Killer Queen.mp3", "studio")), add(file("Queen - Killer Queen (Live).mp3", "live"))]);
  assert.deepEqual([a[0][0], b[0][0]], ["killer-queen", "imp:queen killer queen live mp3"]);
});
