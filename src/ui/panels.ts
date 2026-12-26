/** Settings, timing, pairing and practice: the panels that open over everything else. */
import { h, isTouch, toast } from "./dom.ts";
import { panel, type Panel } from "./dialog.ts";
import { keyName } from "./sheet.ts";
import { BINDINGS, change, settings, type Bindings, type Settings } from "../app/settings.ts";
import { pair, type Library } from "../library/library.ts";
import { audio, unlock } from "../audio/context.ts";
import { play as sfx } from "../audio/sfx.ts";
import type { SongMap } from "../chart/types.ts";
import { FRETS } from "../gfx/frets.ts";

// --- building blocks ---------------------------------------------------------

type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
const toggle = (key: Flag, label: string, note = "") =>
  h("label", { class: "set" }, h("span", null, h("b", null, label), note && h("small", null, note)),
    h("input", { type: "checkbox", role: "switch", class: "switch", checked: settings[key], onchange: (e: Event) => { change({ [key]: (e.target as HTMLInputElement).checked }); sfx("tick", 0.6); } }));

interface SlideOptions { label: string; min: number; max: number; step: number; value: number; show: (v: number) => string; set: (v: number) => void; note?: string; done?: () => void }
function slide(o: SlideOptions): HTMLElement & { put(v: number): void } {
  const out = h("output", { class: "num" }, o.show(o.value));
  const input = h("input", { type: "range", min: String(o.min), max: String(o.max), step: String(o.step), "aria-label": o.label, oninput: () => { const v = Number(input.value); out.textContent = o.show(v); paint(); o.set(v); }, onchange: () => o.done?.() });
  const paint = () => input.style.setProperty("--v", String((Number(input.value) - o.min) / (o.max - o.min)));
  input.value = String(o.value);
  paint();
  const el = h("div", { class: "set col" }, h("span", null, h("b", null, o.label), out), input, o.note && h("small", null, o.note));
  return Object.assign(el, { put(v: number) { input.value = String(v); out.textContent = o.show(v); paint(); o.set(v); } });
}

function choice<T extends string | number>(label: string, value: T, options: [T, string][], set: (v: T) => void, note = ""): HTMLElement {
  const name = "c" + Math.random().toString(36).slice(2);
  return h("div", { class: "set col" }, h("span", null, h("b", null, label)),
    h("fieldset", { class: "seg" }, h("legend", { class: "sr" }, label), options.map(([v, text]) => h("label", null, h("input", { type: "radio", name, checked: v === value, onchange: () => { set(v); sfx("tick", 0.6); } }), h("span", null, text)))),
    note && h("small", null, note));
}
const part = (title: string, ...kids: (Node | string | null | false)[]) => h("section", { class: "sets" }, h("h3", null, title), kids);

// --- settings ----------------------------------------------------------------

export function openSettings(onClose?: () => void, playing = false): Panel {
  const touch = isTouch(), keys = !touch && !playing ? keysPart() : null;
  const speed = (v: number) => (v < 0.8 ? "Very fast" : v < 1 ? "Fast" : v < 1.3 ? "Normal" : v < 1.7 ? "Slow" : "Very slow");
  const p = panel("Settings", [
    part("Playing",
      slide({ label: "Note speed", min: 0, max: 1.65, step: 0.05, value: 2.2 - settings.travel, show: (v) => speed(2.2 - v), set: (v) => change({ travel: Math.round((2.2 - v) * 100) / 100 }), note: "Faster notes are spread further apart, which makes busy parts easier to read." }),
      !touch && !playing && choice("Keys", settings.keys, [["tap", "Press to play"], ["strum", "Fret and strum"]], (v) => change({ keys: v })),
      !playing && toggle("forgiving", "Forgiving timing", "Widens the moment in which a note counts."),
      !playing && toggle("noFail", "Never fail", "The crowd stays whatever happens."),
      !touch && !playing && toggle("autoStar", "Star power by itself", "Off: you choose the moment."),
      toggle("lefty", "Left-handed neck")),
    part("Sound",
      slide({ label: "Volume", min: 0, max: 1, step: 0.01, value: settings.volume, show: (v) => `${Math.round(v * 100)}%`, set: (v) => change({ volume: v }), done: () => sfx("pick", 0.4) }),
      slide({ label: "Tap sound", min: 0, max: 1, step: 0.05, value: settings.hitSound, show: (v) => (v ? `${Math.round(v * 100)}%` : "Off"), set: (v) => change({ hitSound: v }), done: () => sfx("tap", settings.hitSound) }),
      h("div", { class: "set" }, h("span", null, h("b", null, "Timing"), h("small", null, "For wireless headphones and slow screens.")), h("button", { type: "button", class: "quiet", onclick: () => openTiming() }, "Calibrate"))),
    part("Picture",
      toggle("shapes", "Shapes on the notes", "A different mark for every fret, so colour is never the only clue."),
      toggle("calm", "Calm lights", "The stage glows steadily. Nothing pulses or flashes."),
      toggle("shake", "Camera shake"),
      touch && "vibrate" in navigator && toggle("haptics", "Vibrate on hits"),
      choice("Detail", settings.quality, [["auto", "Automatic"], ["high", "High"], ["low", "Light"]], (v) => change({ quality: v }))),
    keys?.el ?? "",
  ], { onClose: () => { keys?.stop(); onClose?.(); } });
  return p;
}

/** Choose a key for everything. `stop` gives up waiting for one. */
function keysPart(): { el: HTMLElement; stop(): void } {
  const names: [string, (b: Bindings) => string, (b: Bindings, c: string) => void, string?][] = [
    ...(["Green", "Red", "Yellow", "Blue", "Orange"].map((n, i) => [n, (b: Bindings) => b.frets[i], (b: Bindings, c: string) => { b.frets[i] = c; }, FRETS[i]] as [string, (b: Bindings) => string, (b: Bindings, c: string) => void, string])),
    ["Strum down", (b) => b.strumDown, (b, c) => { b.strumDown = c; }], ["Strum up", (b) => b.strumUp, (b, c) => { b.strumUp = c; }],
    ["Star power", (b) => b.star, (b, c) => { b.star = c; }], ["Bend", (b) => b.whammy, (b, c) => { b.whammy = c; }], ["Pause", (b) => b.pause, (b, c) => { b.pause = c; }],
  ];
  let off: AbortController | null = null; // one waits at a time
  const caps = names.map(() => h("button", { type: "button", class: "cap" }));
  const draw = () => caps.forEach((cap, i) => { const k = keyName(names[i][1](settings.bindings)); cap.textContent = k; cap.classList.remove("wait"); cap.setAttribute("aria-label", `${names[i][0]}: ${k}. Press to change`); });
  const stop = () => { off?.abort(); off = null; draw(); };
  names.forEach(([name, get, put], i) => caps[i].addEventListener("click", () => {
    stop();
    const cap = caps[i], o = { signal: (off = new AbortController()).signal, capture: true };
    cap.focus(); // Safari does not do that for a click
    cap.textContent = "Press a key";
    cap.setAttribute("aria-label", `${name}: press a key`);
    cap.classList.add("wait");
    cap.addEventListener("blur", stop, o);
    window.addEventListener("keydown", (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.repeat || !e.code) return;
      if (/^(Meta|OS|CapsLock|ContextMenu|Fn)/.test(e.code)) { toast("Your computer keeps that key for itself. Pick another."); return; }
      const other = names.find(([n, key]) => n !== name && key(settings.bindings) === e.code);
      if (other && name === "Pause") { toast(`${other[0]} is on that key. Pick another.`); return; } // a swap could hand out Escape
      if (e.code !== "Escape" || name === "Pause") {
        const b: Bindings = { ...settings.bindings, frets: [...settings.bindings.frets] }, old = get(b);
        other?.[2](b, old); // swap, so no key is lost
        put(b, e.code);
        change({ bindings: b });
        sfx("tick", 0.6);
      }
      stop();
    }, o);
  }));
  draw();
  const el = part("Keys", h("div", { class: "keys" }, names.map(([name, , , colour], i) => h("div", { class: "key" }, colour && h("i", { style: { background: colour } }), h("span", null, name), caps[i]))),
    h("div", { class: "row" }, h("button", { type: "button", class: "tiny", onclick: () => { change({ bindings: { ...BINDINGS, frets: [...BINDINGS.frets] } }); stop(); } }, "Back to the usual keys")));
  return { el, stop };
}

// --- timing ------------------------------------------------------------------

export function openTiming(onClose?: () => void): Panel {
  const BPM = 96, beat = 60 / BPM, need = 12;
  let start = 0, timer = 0, raf = 0, next = 0;
  const taps: number[] = [];
  const ball = h("i"), lane = h("div", { class: "metro", "aria-hidden": "true" }, h("b"), ball);
  const say = h("p", { class: "lead" }, `Tap the button${isTouch() ? "" : ", or any key,"} on every click. Close your eyes if it helps.`);
  const pad = h("button", { type: "button", class: "tap-pad", "data-first": true }, "Tap");
  const delay = slide({ label: "Sound arrives late by", min: -150, max: 400, step: 1, value: settings.audioMs, show: (v) => `${Math.round(v)} ms`, set: (v) => change({ audioMs: v }), note: "Bluetooth headphones are often 100 to 250 ms late." });
  const picture = slide({ label: "Picture arrives late by", min: -100, max: 200, step: 1, value: settings.videoMs, show: (v) => `${Math.round(v)} ms`, set: (v) => change({ videoMs: v }), note: "Move this until the ball lands exactly on the click." });

  const c = audio();
  const heardNow = (perf: number) => { const s = c.getOutputTimestamp?.(); return s?.contextTime && s.performanceTime ? s.contextTime + (perf - s.performanceTime) / 1000 : c.currentTime - (c.outputLatency || 0) - (performance.now() - perf) / 1000; };
  const tap = (perf: number) => {
    const t = heardNow(perf) - start, off = t - Math.round(t / beat) * beat;
    pad.classList.remove("hit"); void pad.offsetWidth; pad.classList.add("hit");
    taps.push(off * 1000);
    if (taps.length < need) { say.textContent = `${need - taps.length} more`; return; }
    const recent = taps.slice(-need).sort((a, b) => a - b), mid = recent[need >> 1], spread = recent[need - 3] - recent[2];
    if (spread > 90) { say.textContent = "Those taps were far apart. Keep going until they settle."; return; }
    delay.put(Math.max(-150, Math.min(400, Math.round(mid))));
    say.textContent = `Set to ${Math.round(mid)} ms. Now check that the ball lands on the click.`;
  };
  pad.addEventListener("pointerdown", (e) => { e.preventDefault(); tap(e.timeStamp); });
  pad.addEventListener("click", (e) => { if (e.detail === 0) tap(e.timeStamp); }); // a controller, or a screen reader
  const key = (e: KeyboardEvent) => { if (e.repeat || e.code === "Escape" || e.code === "Tab" || e.target instanceof HTMLInputElement || (e.target as HTMLElement).closest?.("header")) return; e.preventDefault(); tap(e.timeStamp); };

  const clicks = () => { while (next < c.currentTime + 0.5) { const n = Math.round((next - start) / beat); sfx("stick", n % 4 === 0 ? 0.6 : 0.4, next, n % 4 === 0 ? 1.12 : 1); next += beat; } };
  const swing = (now: number) => {
    raf = requestAnimationFrame(swing);
    const x = (heardNow(now) - start - settings.audioMs / 1000 + settings.videoMs / 1000 + 0.02) / beat, f = x - Math.floor(x);
    ball.style.transform = `translateY(${-(1 - (2 * f - 1) ** 2) * 100}%)`;
    lane.classList.toggle("on", f < 0.12);
  };
  const p = panel("Timing", [say, h("div", { class: "timing" }, lane, pad), delay, picture], { onClose: () => { clearInterval(timer); cancelAnimationFrame(raf); window.removeEventListener("keydown", key); onClose?.(); } });
  window.addEventListener("keydown", key);
  void unlock().then(() => { if (!p.el.open) return; start = next = c.currentTime + 0.3; clicks(); timer = window.setInterval(clicks, 120); raf = requestAnimationFrame(swing); });
  return p;
}

// --- your computer -----------------------------------------------------------

export function openConnect(lib: Library): Panel {
  const box = h("div", { class: "connect" });
  const link = h("input", { type: "text", placeholder: "Paste the pairing link", "aria-label": "Pairing link", autocomplete: "off", spellcheck: false });
  const wrong = h("p", { class: "problem", role: "alert" });
  link.addEventListener("input", () => { wrong.textContent = ""; });
  const draw = () => {
    const form = h("form", { class: "row", onsubmit: (e: Event) => { e.preventDefault(); if (pair(link.value)) void lib.connect(); else { wrong.textContent = "That does not look like a pairing link. Copy all of it, from https to the end."; link.focus(); } } }, link, h("button", { type: "submit", class: "solid" }, "Pair"), wrong);
    const steps = h("ol", null,
      h("li", null, "On the computer that has your music, open the game's folder and run ", h("code", null, "npm run host"), "."),
      h("li", null, isTouch() ? "Scan the code it shows with this device's camera, or paste the link here." : "Paste the link it shows here."),
      h("li", null, "Your songs appear on the wall. Each one is kept on this device after the first play."));
    const say: Record<typeof lib.host, (Node | string)[]> = {
      none: [h("p", { class: "lead" }, "Play the music on your computer from this device. It streams straight across and is never uploaded."), steps, form],
      checking: [h("p", { class: "lead" }, "Looking for your computer…")],
      online: [h("p", { class: "lead" }, "Connected. The songs on your computer are on the wall."), row(["Check again", () => void lib.connect()], ["Disconnect", () => lib.forgetHost()])],
      offline: [h("p", { class: "lead" }, "Your computer is not answering. Songs you have already played still work."), h("p", null, "Wake it up and make sure ", h("code", null, "npm run host"), " is running there."), row(["Try again", () => void lib.connect()], ["Disconnect", () => lib.forgetHost()]), form],
      refused: [h("p", { class: "lead" }, "Your computer answered, but its pairing code has changed."), steps, form, row(["Disconnect", () => lib.forgetHost()])],
    };
    box.replaceChildren(...say[lib.host]);
  };
  const row = (...b: [string, () => void][]) => h("div", { class: "row" }, b.map(([t, f], i) => h("button", { type: "button", class: i ? "quiet" : "solid", onclick: f }, t)));
  draw();
  const off = lib.onChange(draw);
  return panel("Your computer", [box], { onClose: off });
}

// --- practice ----------------------------------------------------------------

export interface Drill { from: number; to: number; speed: number }

/** Choose a stretch of the song and how slowly to play it. */
export function openPractice(map: SongMap, start: Drill | null, go: (d: Drill) => void, onClose?: () => void): Panel {
  const secs = map.sections.map((s, i) => ({ name: s.name, from: s.t, to: map.sections[i + 1]?.t ?? map.duration }));
  let a = Math.max(0, secs.findIndex((s) => start && start.from < s.to - 0.1)), b = a, speed = start?.speed ?? 0.75, going = false;
  const buttons = secs.map((s, i) => h("button", { type: "button", class: "chunk", style: { flex: `${Math.max(3, s.to - s.from)} 1 auto` }, onclick: () => { if (i > a && b === a) b = i; else a = b = i; sfx("tick", 0.6); draw(); } }, s.name));
  const what = h("p", { class: "lead" });
  const draw = () => { buttons.forEach((x, i) => { x.classList.toggle("on", i >= a && i <= b); x.setAttribute("aria-pressed", String(i >= a && i <= b)); }); what.textContent = a === b ? secs[a].name : `${secs[a].name} to ${secs[b].name}`; };
  draw();
  const p = panel("Practice", [
    h("p", { class: "how-to" }, "Pick a part. Press a later one as well to play everything between them."),
    h("div", { class: "chunks" }, buttons),
    choice("Speed", speed, [[0.5, "50%"], [0.65, "65%"], [0.75, "75%"], [0.85, "85%"], [1, "Full"]], (v) => { speed = v; }),
  ], {
    wide: true, onClose: () => { if (!going) onClose?.(); },
    foot: h("div", { class: "picked" }, what, h("button", { type: "button", class: "go small", "data-first": true, onclick: () => { going = true; p.close(); go({ from: secs[a].from, to: secs[b].to, speed }); } }, "Start")),
  });
  return p;
}

type Next = "again" | "faster" | "slower" | "done";
/** Between tries in practice. */
export function openDrillDone(text: string, speed: number, act: (what: Next) => void): Panel {
  let chose = false;
  const b = (label: string, what: Next, cls = "quiet") => h("button", { type: "button", class: cls, "data-first": what === "again", onclick: () => { chose = true; p.close(); act(what); } }, label);
  const p = panel(text, [h("div", { class: "row" }, b("Again", "again", "solid"), speed < 1 && b("Faster", "faster"), speed > 0.5 && b("Slower", "slower"), b("Done", "done"))], { onClose: () => { if (!chose) act("done"); } });
  return p;
}

// --- pause -------------------------------------------------------------------

export function openPause(title: string, acts: { resume(): void; restart(): void; practice?: () => void; leave(): void }): Panel {
  let chose = false;
  const b = (label: string, f: () => void, cls = "quiet") => h("button", { type: "button", class: cls, "data-first": f === acts.resume, onclick: () => { chose = true; p.close(); f(); } }, label);
  const p = panel("Paused", [
    h("p", { class: "lead cut" }, title),
    h("div", { class: "stackup" }, b("Keep playing", acts.resume, "go small"), b("Start over", acts.restart), ...(acts.practice ? [b("Practice this part", acts.practice)] : []),
      h("button", { type: "button", class: "quiet", onclick: () => openSettings(undefined, true) }, "Settings"), b("Leave the stage", acts.leave)),
  ], { className: "pause-panel", onClose: () => { if (!chose) acts.resume(); } });
  return p;
}
