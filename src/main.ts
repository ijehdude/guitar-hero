/** Who is on screen, and what happens next. */
import "@fontsource-variable/archivo/standard.css";
import "./ui/style.css";
import { Library, takePairing } from "./library/library.ts";
import { excerpt, load, type Loaded } from "./library/load.ts";
import type { Song } from "./library/catalog.ts";
import { HOUSE } from "./library/catalog.ts";
import { change, settings } from "./app/settings.ts";
import { best, submit } from "./app/scores.ts";
import { unlock } from "./audio/context.ts";
import { arrange } from "./chart/arrange.ts";
import { between, forThumbs } from "./chart/fit.ts";
import type { Chart, Difficulty } from "./chart/types.ts";
import { guitarPad } from "./game/input.ts";
import { RUN_UP } from "./game/rules.ts";
import { SOUND_CHECK, lessonChart, lessonWords } from "./songs/lesson.ts";
import { typeReady } from "./art/poster.ts";
import { Wall } from "./ui/wall.ts";
import { Sheet, keyName, type Ask } from "./ui/sheet.ts";
import { Results } from "./ui/results.ts";
import { openConnect, openDrillDone, openPause, openPractice, openSettings, type Drill } from "./ui/panels.ts";
import { steer } from "./ui/focus.ts";
import { goBack, onBack } from "./ui/dialog.ts";
import { h, hush, isTouch, morph, toast } from "./ui/dom.ts";
import type { Gig, Outcome, Show } from "./ui/show.ts";

const paired = takePairing();
const lib = new Library();
let sheet: Sheet | null = null;
let show: Show | null = null;
let results: Results | null = null;
let tile: HTMLElement | null = null;

const wall = new Wall(lib, { open: openSheet, settings: () => openSettings(), connect: () => openConnect(lib), lesson: () => void lesson() });
document.getElementById("app")!.replaceChildren(wall.el);
void typeReady().then(() => { wall.start(); sheet?.print(); });
void lib.open();
steer(() => !show || curtain.isConnected || document.querySelector("dialog[open]") !== null);
if (paired) openConnect(lib);
// A pairing link opened in the tab the game is already in does not load the page again.
window.addEventListener("hashchange", () => {
  if (!takePairing()) return;
  void lib.connect();
  if (show || document.querySelector("dialog[open]")) toast("Paired with your computer."); else openConnect(lib);
});
// Phones open the link in a new tab. The one that was already open joins in.
window.addEventListener("storage", () => lib.follow());
for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, () => void unlock(), { capture: true, passive: true });

// --- the wall and the song sheet ---------------------------------------------

/** The poster that flies between the wall and the song page. Only one may carry the name at a time, or the browser drops the animation. */
let flier: HTMLElement | null = null, landed = 0;
function fly(e: HTMLElement | null): void {
  clearTimeout(landed);
  if (flier) flier.style.viewTransitionName = "";
  flier = e;
  if (e) e.style.viewTransitionName = "poster";
}

function openSheet(song: Song, from: HTMLElement): void {
  if (sheet || show) return;
  hush();
  fly(from.querySelector<HTMLElement>("canvas"));
  const s = make(song, from); // now, not when the browser is ready to draw it: a double click would open two
  morph(() => { mount(s); fly(s.canvas); });
}

function make(song: Song, from: HTMLElement): Sheet {
  tile = from;
  return (sheet = new Sheet(lib, song, { closed: closeSheet, go }));
}

function mount(s: Sheet): void {
  if (sheet !== s) return; // closed again already
  wall.el.inert = true;
  document.body.classList.add("up");
  document.body.append(s.el);
  s.open();
}

function closeSheet(): void {
  const s = sheet;
  sheet = null;
  if (!s) return;
  if (!tile?.isConnected) tile = tileOf(s.song);
  const small = tile?.querySelector<HTMLElement>("canvas") ?? null;
  morph(() => {
    s.el.remove();
    toWall();
    fly(small);
    landed = window.setTimeout(() => fly(null), 600);
    tile?.focus({ preventScroll: true });
  });
}

function toWall(): void {
  wall.el.inert = false;
  document.body.classList.remove("up", "on-stage");
  wall.refresh();
}

const chartFor = (l: Loaded): Chart => { const c = arrange(l.map, settings.difficulty); return isTouch() && !guitarPad() ? forThumbs(c) : c; };

function go(ask: Ask, song: Song, loaded: Loaded): void {
  if (ask === "practice") openPractice(loaded.map, null, (d) => void drill(song, loaded, d));
  else void run({ song, loaded, chart: chartFor(loaded), mode: ask });
}

// --- playing -----------------------------------------------------------------

const words = h("span"), curtain = h("div", { class: "curtain", role: "status", tabIndex: -1 }, words, h("button", { type: "button", class: "quiet", onclick: () => goBack() }, "Cancel"));
let under: HTMLElement | null = null;
function lower(text: string): void {
  words.textContent = text;
  if (curtain.isConnected) return;
  under = document.activeElement as HTMLElement | null;
  document.body.append(curtain);
  curtain.focus(); // or a second Enter would press Play again
}
function raise(): void {
  curtain.remove();
  if (under?.isConnected && document.activeElement === document.body) under.focus({ preventScroll: true });
  under = null;
}

/** Work done behind the curtain. Going back calls it off, and then there is no result. */
async function behind<T>(text: string, work: (stop: AbortSignal) => Promise<T>): Promise<T | null> {
  const c = new AbortController(), off = onBack(() => c.abort()), left = new Promise<null>((r) => c.signal.addEventListener("abort", () => r(null)));
  if (text || !curtain.isConnected) lower(text);
  // A download cannot be told to stop, so do not wait for it either.
  try { const r = await Promise.race([work(c.signal), left]); return c.signal.aborted ? null : r; }
  catch (e) { if (c.signal.aborted) return null; throw e; }
  finally { off(); }
}
/** Called off, or impossible. If all there is left is the stage of a song that is over, go to the song's page. */
function retreat(song: Song): void { raise(); if (show) offstage(() => back(song)); }

let turn = 0;
async function run(gig: Gig): Promise<void> {
  const mine = ++turn;
  let s: Show, wish: (() => void) | undefined;
  try {
    const Show = await behind("", async () => { const m = await import("./ui/show.ts"); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); return m.Show; }); // the curtain falls first
    if (mine !== turn) return; // asked for twice
    if (!Show) { retreat(gig.song); return; }
    show?.dispose();
    show = null;
    s = show = new Show(gig, (me, resume) => openPause(gig.song.title, {
      resume, restart: () => void run(gig), leave: () => me.leave(),
      practice: gig.mode === "show" ? () => { const t = me.info.t; wish = () => openPractice(gig.loaded.map, near(gig.loaded, t), (d) => void drill(gig.song, gig.loaded, d)); me.leave(); } : undefined,
    }));
  } catch (e) {
    raise();
    show?.dispose();
    show = null;
    if (!sheet && !results) back(gig.song); // it was a second try, and nothing else is left on screen
    console.error(e);
    toast(/webgl|context/i.test(String(e)) ? "This browser cannot draw the stage. Turn on hardware acceleration and try again." : "The stage would not open. Reload the page and try again.", 8000);
    return;
  }
  wall.el.inert = true;
  document.body.classList.add("up", "on-stage"); // hides the wall, or it would show through whatever fades in next
  clear();
  hush();
  requestAnimationFrame(raise);
  const out = await s.done;
  if (show === s) after(out, wish);
}

/** Take down whatever was in front of the wall. */
function clear(): void {
  sheet?.destroy(); sheet?.el.remove(); sheet = null;
  results?.destroy(); results?.el.remove(); results = null;
}

function offstage(then: () => void): void { morph(() => { show?.dispose(); show = null; then(); }); }

const near = (l: Loaded, t: number): Drill => { const s = l.map.sections, i = Math.max(0, s.findLastIndex((x) => x.t <= t + 0.1)); return { from: s[i].t, to: s[i + 1]?.t ?? l.map.duration, speed: 0.75 }; };

const tileOf = (song: Song) => document.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(song.id)}"]`);

/** From the stage to the song's own page. The wall stays dark behind it until that is closed. */
function back(song: Song): void {
  const t = tileOf(song);
  if (!t) { toWall(); return; }
  t.scrollIntoView({ block: "center", behavior: "instant" });
  mount(make(song, t));
}

/** `wish` is what the player asked for on the way out. It waits until the song's own page is up, so that back leads there. */
function after(o: Outcome, wish?: () => void): void {
  const { gig, tally } = o, { song, loaded } = gig;
  if (gig.mode === "lesson") {
    if (o.end === "finished") { change({ welcomed: true }); toast("That is everything. Pick a poster."); }
    offstage(() => { toWall(); wall.rebuild(); });
    return;
  }
  if (gig.mode === "practice" && o.end === "finished") {
    const d = gig.span!, pct = Math.floor(tally.accuracy * 100), steps = [0.5, 0.65, 0.75, 0.85, 1];
    openDrillDone(`${tally.hits} of ${tally.hits + tally.misses} notes, ${pct}%`, d.speed, (what) => {
      if (what === "done") offstage(() => back(song));
      else if (what === "again") void run(gig);
      else { const i = steps.findIndex((x) => x >= d.speed - 0.01), next = steps[Math.max(0, Math.min(steps.length - 1, i + (what === "faster" ? 1 : -1)))]; void drill(song, loaded, { from: d.from, to: d.to - TAIL, speed: next }); }
    });
    return;
  }
  if (o.end === "left" || gig.mode !== "show") { offstage(() => { back(song); wish?.(); }); return; }

  const before = best(song.id, gig.chart.difficulty);
  const record = o.end === "finished" && submit(song.id, gig.chart.difficulty, { score: Math.round(tally.score), stars: tally.stars, accuracy: tally.accuracy, streak: tally.bestStreak, full: tally.fullCombo, at: Date.now() }) && before !== null;
  // If the file was replaced meanwhile, the way on leads through the song's own page, which reads the new one.
  const edit = lib.edit(song.id), still = <A extends unknown[]>(f: (...a: A) => void) => (...a: A): void => { if (lib.edit(song.id) === edit) f(...a); else morph(() => { clear(); back(song); }); };
  const r = new Results(o, record, {
    again: still(() => void run({ ...gig, chart: chartFor(loaded) })),
    level: still((difficulty: Difficulty) => { change({ difficulty }); void run({ ...gig, chart: chartFor(loaded) }); }),
    noFail: still(() => { change({ noFail: true }); void run(gig); }),
    practice: still((from: number, to: number) => openPractice(loaded.map, { from, to, speed: 0.75 }, (d) => void drill(song, loaded, d))),
    wall: () => morph(() => { r.el.remove(); results = null; toWall(); const t = tileOf(song); t?.scrollIntoView({ block: "nearest" }); t?.focus({ preventScroll: true }); }),
  });
  results = r;
  offstage(() => { document.body.append(r.el); r.open(); });
}

const TAIL = 0.25;
let kept: { key: string; tracks: Awaited<ReturnType<typeof excerpt>> } | null = null;
async function drill(song: Song, loaded: Loaded, d: Drill): Promise<void> {
  const from = Math.max(0, d.from - RUN_UP * d.speed), key = [song.id, lib.edit(song.id), d.from, d.to, d.speed].join();
  try {
    if (kept?.key !== key) {
      const tracks = await behind(d.speed < 1 ? "Slowing it down" : "Finding the place", (stop) => excerpt(loaded.tracks, from, d.to + 0.8, d.speed, stop));
      if (!tracks) { retreat(song); return; }
      kept = { key, tracks };
    }
  } catch (e) {
    retreat(song);
    console.error(e);
    toast("That part could not be prepared. Try a shorter one.");
    return;
  }
  await run({ song, loaded, chart: between(chartFor(loaded), d.from, d.to), mode: "practice", span: { from: d.from, to: d.to + TAIL, speed: d.speed, tracks: kept.tracks, audioFrom: from } });
}

async function lesson(): Promise<void> {
  const song: Song = { id: SOUND_CHECK.id, title: SOUND_CHECK.title, artist: SOUND_CHECK.artist, bpm: SOUND_CHECK.bpm, group: HOUSE.id, original: true, heat: 1, print: lib.songs[0].print };
  void unlock();
  try {
    const loaded = await behind("The band is warming up", (stop) => load(lib, song, (text, p) => { if (!stop.aborted) lower(`${text} ${Math.round(p * 100)}%`); }, stop));
    if (!loaded) { raise(); return; }
    const how = guitarPad() ? "strum" : isTouch() ? "touch" : settings.keys, k = settings.bindings;
    await run({ song, loaded, chart: lessonChart(loaded.map), mode: "lesson", captions: lessonWords(loaded.map, how, guitarPad() ? ["green", "red", "yellow"] : k.frets.slice(0, 3).map(keyName), guitarPad() ? "the strum bar" : keyName(k.strumDown)) });
  } catch (e) { raise(); console.error(e); toast("The band could not start. Reload the page and try again."); }
}

// Have the stage ready before it is asked for, and let the game open without a connection next time.
setTimeout(() => { void import("./ui/show.ts").catch(() => {}); }, 2500);
if (import.meta.env.PROD && "serviceWorker" in navigator) window.addEventListener("load", () => { void navigator.serviceWorker.register("./sw.js").catch(() => {}); });

if (import.meta.env.DEV || new URLSearchParams(location.search).has("test")) {
  (window as unknown as Record<string, unknown>).__fretstorm = { lib, get show() { return show; }, get sheet() { return sheet; }, settings, change };
}
