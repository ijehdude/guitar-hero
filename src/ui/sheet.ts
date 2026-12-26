/** One song, up close: the full poster, your records, and the way in. */
import { clock, h, icon, isTouch, starRow, toast } from "./dom.ts";
import { onBack } from "./dialog.ts";
import { dress } from "./tint.ts";
import { poster } from "../art/poster.ts";
import type { Song } from "../library/catalog.ts";
import type { Library } from "../library/library.ts";
import { load, type Loaded } from "../library/load.ts";
import { DIFFICULTIES, type Difficulty } from "../chart/types.ts";
import { arrange } from "../chart/arrange.ts";
import { change, settings } from "../app/settings.ts";
import { best } from "../app/scores.ts";
import { Player } from "../audio/player.ts";
import { play as sfx } from "../audio/sfx.ts";
import { unlock } from "../audio/context.ts";
import { Mood } from "../game/mood.ts";
import { guitarPad } from "../game/input.ts";

export type Ask = "show" | "watch" | "practice";
export interface SheetHooks { closed(): void; go(ask: Ask, song: Song, loaded: Loaded): void }

export const NAMES: Record<Difficulty, string> = { easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" };
const FEEL: Record<Difficulty, string> = { easy: "Three frets, the beat", medium: "Four frets, the tune", hard: "All five, most notes", expert: "Everything the guitar does" };

export class Sheet {
  readonly el: HTMLElement;
  readonly canvas = h("canvas", { "aria-hidden": "true", class: "big-poster" });
  readonly song: Song;
  private readonly lib: Library;
  private readonly hooks: SheetHooks;
  private readonly go: HTMLButtonElement;
  private readonly label = h("span", null, "Play");
  private readonly facts = h("p", { class: "facts" });
  private readonly problem = h("p", { class: "problem", role: "alert" });
  private readonly rows = new Map<Difficulty, HTMLElement>();
  private readonly stop = new AbortController();
  private readonly offBack: () => void;
  private readonly size: ResizeObserver;
  private loaded: Loaded | null = null;
  private edit = -1; // which version of the file that is
  private readonly offLib: () => void;
  private wanted: Ask | null = null;
  private preview: Player | null = null;
  private timer = 0;
  private printed = 0;
  private gone = false;

  constructor(lib: Library, song: Song, hooks: SheetHooks) {
    this.lib = lib;
    this.song = song;
    this.hooks = hooks;
    const group = h("fieldset", { class: "levels" }, h("legend", { class: "sr" }, "Difficulty"), DIFFICULTIES.map((d) => this.level(d)));
    this.go = h("button", { type: "button", class: "go", "data-first": true, onclick: () => this.ask("show") }, h("i", { class: "fill" }), this.label);
    const extra = h("div", { class: "row more" },
      h("button", { type: "button", class: "quiet", onclick: () => this.ask("practice") }, "Practice a part"),
      h("button", { type: "button", class: "quiet", onclick: () => this.ask("watch") }, "Watch it played"), this.drop());
    const x = h("button", { type: "button", class: "round back", "aria-label": "Back to the wall", onclick: () => this.close() }, icon("back"));
    this.el = h("section", { class: "sheet", "aria-label": `${song.title} by ${song.artist}`, "data-front": true }, x,
      h("div", { class: "sheet-poster" }, this.canvas),
      h("div", { class: "sheet-side" },
        h("div", { class: "sheet-head" }, h("h2", null, song.title), h("p", { class: "who" }, song.artist), song.blurb && h("p", { class: "blurb" }, song.blurb), this.facts),
        group, this.keys(), this.problem, h("div", { class: "sheet-go" }, this.go), extra));
    dress(this.el, song.print);
    this.describe();
    this.size = new ResizeObserver(() => this.print());
    this.offBack = onBack(() => this.shut());
    this.offLib = lib.onChange(() => { if (this.edit >= 0 && lib.edit(song.id) !== this.edit) { this.loaded = null; this.hush(); this.describe(); void this.fetch(); } }); // the file was replaced while we were looking
  }

  /** Call once it is on the page. */
  open(): void {
    this.size.observe(this.canvas.parentElement!);
    this.print();
    this.go.focus({ preventScroll: true });
    void unlock();
    void this.fetch();
  }

  print(): void {
    const box = this.canvas.parentElement!.getBoundingClientRect();
    if (box.width < 20) return;
    const hgt = Math.min(box.height, (box.width * 4) / 3), w = Math.round((hgt * 3) / 4), k = Math.min(2, Math.max(1.7, devicePixelRatio || 1), 1200 / w);
    if (Math.abs(this.printed - w * k) < 4) return;
    this.printed = w * k;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${Math.round(hgt)}px`;
    poster(this.canvas, this.song, Math.round(w * k), Math.round(hgt * k), this.song.bpm ? `${this.song.bpm} bpm` : "");
  }

  // --- choices ---------------------------------------------------------------

  private level(d: Difficulty): HTMLElement {
    const b = best(this.song.id, d);
    const row = h("label", { class: "level" },
      h("input", { type: "radio", name: "level", value: d, checked: settings.difficulty === d, onchange: () => { change({ difficulty: d }); sfx("tick", 0.6); this.describe(); } }),
      h("b", null, NAMES[d]), h("span", { class: "feel" }, b ? starRow(b.stars, b.full) : FEEL[d]), b && h("span", { class: "num pct" }, `${Math.floor(b.accuracy * 100)}%`));
    this.rows.set(d, row);
    return row;
  }

  private keys(): HTMLElement | null {
    if (isTouch()) return null;
    const guitar = guitarPad();
    if (guitar) return h("p", { class: "how" }, "Guitar controller found: hold the frets and strum.");
    const one = (v: "tap" | "strum", text: string) => h("label", null, h("input", { type: "radio", name: "keys", checked: settings.keys === v, onchange: () => { change({ keys: v }); sfx("tick", 0.6); this.hint(); } }), h("span", null, text));
    return h("div", { class: "how" }, h("fieldset", { class: "seg" }, h("legend", { class: "sr" }, "How the keys play"), one("tap", "Press to play"), one("strum", "Fret and strum")), this.tip);
  }
  private readonly tip = h("p", { class: "tip" });
  private hint(): void {
    const k = settings.bindings, name = (c: string) => keyName(c);
    this.tip.textContent = settings.keys === "tap" ? `${k.frets.map(name).join(" ")} play the five frets.` : `Hold ${k.frets.map(name).join(" ")} and strum with ${name(k.strumDown)} or Enter.`;
  }

  private drop(): HTMLElement | null {
    if (!this.lib.isSaved(this.song.id)) return null;
    const { id, title } = this.song;
    const remove = async () => {
      const gone = await this.lib.removeSaved(id), undo = gone?.undo;
      if (gone) toast(`${title} was removed.`, 7000, undo && ["Undo", () => void undo().then((r) => { if (r !== "new") toast(r === "there" ? `${title} is already on the wall.` : `${title} could not be put back. Add the file again.`, 7000); })]);
      else toast(`${title} could not be removed: this device's storage is not answering. Try again in a moment.`, 7000);
    };
    return h("button", { type: "button", class: "tiny", onclick: () => { void remove(); this.close(); } }, "Remove from this device");
  }

  private describe(): void {
    this.hint();
    const bits: string[] = [];
    if (this.loaded) {
      bits.push(clock(this.loaded.map.duration), `${Math.round(this.loaded.map.bpm)} bpm`);
      bits.push(`${arrange(this.loaded.map, settings.difficulty).notes.length.toLocaleString("en-US")} notes`);
    } else if (this.song.bpm) bits.push(`${this.song.bpm} bpm`);
    this.facts.textContent = bits.join("  ·  ");
  }

  // --- getting it ready ------------------------------------------------------

  private async fetch(): Promise<void> {
    const edit = (this.edit = this.lib.edit(this.song.id));
    this.problem.textContent = "";
    this.go.classList.add("busy");
    try {
      const l = await load(this.lib, this.song, (text, p) => { if (edit === this.edit) this.progress(text, p); }, this.stop.signal);
      if (this.gone || edit !== this.edit) return;
      this.loaded = l;
      this.go.classList.remove("busy");
      this.go.style.setProperty("--p", "1");
      this.label.textContent = "Play";
      this.describe();
      const a = this.wanted;
      this.wanted = null; // asked once, answered once
      if (a) this.ask(a); else this.sample();
    } catch (e) {
      if (this.gone || edit !== this.edit || (e as Error).name === "AbortError") return;
      this.go.classList.remove("busy");
      this.go.style.setProperty("--p", "0");
      this.wanted = null;
      this.label.textContent = "Try again";
      this.problem.textContent = (e as Error).message;
    }
  }

  private progress(text: string, p: number): void {
    if (this.gone) return;
    this.go.style.setProperty("--p", String(p));
    this.label.textContent = this.wanted ? `${text}…` : "Play";
  }

  private ask(a: Ask): void {
    void unlock();
    if (!this.loaded) {
      this.wanted = a;
      sfx("pick", 0.4);
      if (this.problem.textContent) void this.fetch(); else this.label.textContent = "Tuning up…";
      return;
    }
    this.hush();
    this.hooks.go(a, this.song, this.loaded);
  }

  /** Let the song play quietly while they decide. */
  private sample(): void {
    if (!this.loaded || document.hidden) return;
    this.preview = new Player(this.loaded.tracks, 0.42);
    this.preview.play(new Mood(this.loaded.map).highlight(), 0.15, 0.9);
    this.timer = window.setTimeout(() => this.hush(2), 26000);
  }
  private hush(seconds = 0.25): void {
    clearTimeout(this.timer);
    const p = this.preview;
    this.preview = null;
    if (!p) return;
    p.fadeOut(seconds);
    setTimeout(() => p.dispose(), seconds * 1000 + 60);
  }

  // --- leaving ---------------------------------------------------------------

  close(): void { this.offBack(); sfx("back", 0.4); this.shut(); }
  private shut(): void { if (this.gone) return; this.destroy(); this.hooks.closed(); }
  /** Stop everything this sheet started. */
  destroy(): void {
    if (this.gone) return;
    this.gone = true;
    this.offBack();
    this.offLib();
    this.stop.abort();
    this.size.disconnect();
    this.hush();
  }
}

export function keyName(code: string): string {
  const m = /^(?:Key|Digit|Numpad)(.+)$/.exec(code);
  if (m) return m[1];
  return ({ ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→", Space: "Space", ShiftLeft: "Shift", ShiftRight: "Right shift", Enter: "Enter", Escape: "Esc", Semicolon: ";", Quote: "'", Comma: ",", Period: ".", Slash: "/", BracketLeft: "[", BracketRight: "]", Backquote: "`", Minus: "-", Equal: "=", Backslash: "\\", ControlLeft: "Ctrl", ControlRight: "Right ctrl", AltLeft: "Alt", AltRight: "Right alt", Tab: "Tab", Backspace: "Backspace" })[code] ?? code;
}
