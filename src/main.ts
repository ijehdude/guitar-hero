/** Who is on screen, and what happens next. */
import "@fontsource-variable/archivo/standard.css";
import "./ui/style.css";
import { Library, takePairing } from "./library/library.ts";
import { excerpt, load, type Loaded } from "./library/load.ts";
import type { Song } from "./library/catalog.ts";
import { HOUSE } from "./library/catalog.ts";
import { change, settings } from "./app/settings.ts";
import { submit } from "./app/scores.ts";
import { setVolume, unlock } from "./audio/context.ts";
import { arrange } from "./chart/arrange.ts";
import { between, forThumbs } from "./chart/fit.ts";
import type { Chart } from "./chart/types.ts";
import { guitarPad } from "./game/input.ts";
import { SOUND_CHECK, lessonChart, lessonWords } from "./songs/lesson.ts";
import { typeReady } from "./art/poster.ts";
import { Wall } from "./ui/wall.ts";
import { Sheet, keyName, type Ask } from "./ui/sheet.ts";
import { Results } from "./ui/results.ts";
import { openConnect, openDrillDone, openPause, openPractice, openSettings, type Drill } from "./ui/panels.ts";
import { steer } from "./ui/focus.ts";
import { h, isTouch, morph, toast } from "./ui/dom.ts";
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
steer(() => !show || document.querySelector("dialog[open]") !== null);
if (paired) openConnect(lib);
// A pairing link opened in the tab the game is already in does not load the page again.
window.addEventListener("hashchange", () => {
  if (!takePairing()) return;
  void lib.connect();
  if (show || document.querySelector("dialog[open]")) toast("Paired with your computer."); else openConnect(lib);
});
for (const e of ["pointerdown", "keydown"]) window.addEventListener(e, () => { void unlock().then(() => setVolume(settings.volume)); }, { capture: true, passive: true });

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
  if (sheet) return;
  tile = from;
  const small = from.querySelector<HTMLElement>("canvas");
  const s = (sheet = new Sheet(lib, song, { closed: closeSheet, go }));
  fly(small);
  morph(() => {
    fly(s.canvas);
    wall.el.inert = true;
    document.body.classList.add("up");
    document.body.append(s.el);
    s.open();
  });
}

function closeSheet(): void {
  const s = sheet;
  sheet = null;
  if (!s) return;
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
  document.body.classList.remove("up");
  wall.refresh();
}

const chartFor = (l: Loaded): Chart => { const c = arrange(l.map, settings.difficulty); return isTouch() && !guitarPad() ? forThumbs(c) : c; };

function go(ask: Ask, song: Song, loaded: Loaded): void {
  if (ask === "practice") openPractice(loaded.map, null, (d) => void drill(song, loaded, d));
  else void run({ song, loaded, chart: chartFor(loaded), mode: ask });
}

// --- playing -----------------------------------------------------------------

const curtain = h("div", { class: "curtain", role: "status" });
function lower(text: string): void { curtain.textContent = text; if (!curtain.isConnected) document.body.append(curtain); }

async function run(gig: Gig): Promise<void> {
  if (gig.loaded.tracks.band.duration > 0 && !curtain.isConnected) lower("");
  let s: Show;
  try {
    const { Show } = await import("./ui/show.ts");
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); // let the curtain fall first
    show?.dispose();
    show = null;
    s = show = new Show(gig, (me, resume) => openPause(gig.song.title, {
      resume, restart: () => void run(gig), leave: () => me.leave(),
      practice: gig.mode === "show" ? () => { const t = me.info.t; me.leave(); openPractice(gig.loaded.map, near(gig.loaded, t), (d) => void drill(gig.song, gig.loaded, d)); } : undefined,
    }));
  } catch (e) {
    curtain.remove();
    show?.dispose();
    show = null;
    console.error(e);
    toast(/webgl|context/i.test(String(e)) ? "This browser cannot draw the stage. Turn on hardware acceleration and try again." : "The stage would not open. Reload the page and try again.", 8000);
    return;
  }
  wall.el.inert = true;
  document.body.classList.add("up");
  clear();
  requestAnimationFrame(() => curtain.remove());
  const out = await s.done;
  if (show === s) after(out);
}

/** Take down whatever was in front of the wall. */
function clear(): void {
  sheet?.destroy(); sheet?.el.remove(); sheet = null;
  results?.destroy(); results?.el.remove(); results = null;
}

function offstage(then: () => void): void { morph(() => { show?.dispose(); show = null; then(); }); }

const near = (l: Loaded, t: number): Drill => { const s = l.map.sections, i = Math.max(0, s.findLastIndex((x) => x.t <= t + 0.1)); return { from: s[i].t, to: s[i + 1]?.t ?? l.map.duration, speed: 0.75 }; };

function back(song: Song): void {
  toWall();
  const t = document.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(song.id)}"]`);
  if (t) { t.scrollIntoView({ block: "center", behavior: "instant" }); openSheet(song, t); }
}

function after(o: Outcome): void {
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
  if (o.end === "left" || gig.mode !== "show") { offstage(() => back(song)); return; }

  const record = o.end === "finished" && submit(song.id, gig.chart.difficulty, { score: Math.round(tally.score), stars: tally.stars, accuracy: tally.accuracy, streak: tally.bestStreak, full: tally.fullCombo, at: Date.now() });
  const r = new Results(o, record, {
    again: () => void run({ ...gig, chart: chartFor(loaded) }),
    noFail: () => { change({ noFail: true }); void run(gig); },
    practice: (from, to) => openPractice(loaded.map, { from, to, speed: 0.75 }, (d) => void drill(song, loaded, d)),
    wall: () => morph(() => { r.el.remove(); results = null; toWall(); const t = document.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(song.id)}"]`); t?.scrollIntoView({ block: "nearest" }); t?.focus({ preventScroll: true }); }),
  });
  results = r;
  offstage(() => { document.body.append(r.el); r.open(); });
}

const TAIL = 0.25;
let kept: { key: string; tracks: Awaited<ReturnType<typeof excerpt>> } | null = null;
async function drill(song: Song, loaded: Loaded, d: Drill): Promise<void> {
  const from = Math.max(0, d.from - 2.4 * d.speed), key = [song.id, d.from, d.to, d.speed].join();
  try {
    if (kept?.key !== key) { lower(d.speed < 1 ? "Slowing it down" : "Finding the place"); kept = { key, tracks: await excerpt(loaded.tracks, from, d.to + 0.8, d.speed) }; }
    await run({ song, loaded, chart: between(chartFor(loaded), d.from, d.to), mode: "practice", span: { from: d.from, to: d.to + TAIL, speed: d.speed, tracks: kept.tracks, audioFrom: from } });
  } catch (e) { curtain.remove(); console.error(e); toast("That part could not be prepared. Try another."); }
}

async function lesson(): Promise<void> {
  const song: Song = { id: SOUND_CHECK.id, title: SOUND_CHECK.title, artist: SOUND_CHECK.artist, bpm: SOUND_CHECK.bpm, group: HOUSE.id, original: true, heat: 1, print: lib.songs[0].print };
  void unlock();
  lower("The band is warming up");
  try {
    const loaded = await load(lib, song, (text, p) => lower(`${text} ${Math.round(p * 100)}%`));
    const how = guitarPad() ? "strum" : isTouch() ? "touch" : settings.keys, k = settings.bindings;
    await run({ song, loaded, chart: lessonChart(loaded.map), mode: "lesson", captions: lessonWords(loaded.map, how, guitarPad() ? ["green", "red", "yellow"] : k.frets.slice(0, 3).map(keyName), guitarPad() ? "the strum bar" : keyName(k.strumDown)) });
  } catch (e) { curtain.remove(); console.error(e); toast("The band could not start. Reload the page and try again."); }
}

// Have the stage ready before it is asked for, and let the game open without a connection next time.
setTimeout(() => { void import("./ui/show.ts").catch(() => {}); }, 2500);
if (import.meta.env.PROD && "serviceWorker" in navigator) window.addEventListener("load", () => { void navigator.serviceWorker.register("./sw.js").catch(() => {}); });

if (import.meta.env.DEV || new URLSearchParams(location.search).has("test")) {
  (window as unknown as Record<string, unknown>).__fretstorm = { lib, get show() { return show; }, get sheet() { return sheet; }, settings, change };
}
