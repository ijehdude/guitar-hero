/** The setlist: a wall of gig posters. */
import { add, h, icon, morph, starRow, toast, type Icon } from "./dom.ts";
import { poster } from "../art/poster.ts";
import type { Song } from "../library/catalog.ts";
import { HOUSE, MINE } from "../library/catalog.ts";
import { matches, type Library } from "../library/library.ts";
import { settings } from "../app/settings.ts";
import { best } from "../app/scores.ts";
import { play } from "../audio/sfx.ts";
import { wordmark } from "./wordmark.ts";

export interface WallHooks { open(song: Song, from: HTMLElement): void; settings(): void; connect(): void; lesson(): void }

interface Tile { song: Song; el: HTMLElement; canvas: HTMLCanvasElement; rating: HTMLElement; drawn: number }

export class Wall {
  readonly el: HTMLElement;
  private readonly lib: Library;
  private readonly hooks: WallHooks;
  private readonly list = h("div", { class: "groups" });
  private readonly search: HTMLInputElement;
  private readonly link: HTMLButtonElement;
  private readonly picker: HTMLInputElement;
  private readonly tiles = new Map<string, Tile>();
  private readonly mark = wordmark();
  private readonly seen: IntersectionObserver;
  private queue: Tile[] = [];
  private printing = false;
  private shown = "";

  constructor(lib: Library, hooks: WallHooks) {
    this.lib = lib;
    this.hooks = hooks;
    this.search = h("input", { type: "search", placeholder: "Find a song", "aria-label": "Find a song or artist", autocomplete: "off", enterkeyhint: "search", oninput: () => this.render() });
    this.search.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); this.list.querySelector<HTMLElement>(".tile")?.click(); } });
    this.picker = h("input", { type: "file", accept: "audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac", multiple: true, class: "sr", tabIndex: -1, "aria-hidden": "true", onchange: () => { void this.take([...(this.picker.files ?? [])]); this.picker.value = ""; } });
    this.link = this.tool("laptop", "Connect your computer", () => hooks.connect());
    const bar = h("div", { class: "bar" },
      h("label", { class: "find" }, icon("search"), this.search),
      h("div", { class: "tools" }, this.tool("plus", "Add your songs", () => this.picker.click()), this.link, this.tool("sliders", "Settings", () => hooks.settings())));
    this.el = h("main", { class: "wall" }, this.mark.el, bar, this.picker, this.list);
    this.seen = new IntersectionObserver((es) => {
      for (const e of es) { const t = this.tiles.get((e.target as HTMLElement).dataset.id!); if (!t) continue; if (e.isIntersecting) { if (!this.queue.includes(t)) this.queue.push(t); } else this.queue = this.queue.filter((q) => q !== t); }
      this.pump();
    }, { rootMargin: "500px 0px" });
    lib.onChange(() => { this.render(); this.status(); });
    this.status();
    this.render();
    this.drops();
    let wide = innerWidth;
    window.addEventListener("resize", () => { if (Math.abs(innerWidth - wide) > 40) { wide = innerWidth; for (const t of this.tiles.values()) { this.seen.unobserve(t.el); this.seen.observe(t.el); } } });
  }

  /** Call once the typeface is in. */
  start(): void { this.mark.redraw(); for (const t of this.tiles.values()) t.drawn = 0; this.refresh(); }

  private tool(i: Icon, label: string, f: () => void): HTMLButtonElement {
    return h("button", { type: "button", class: "tool", onclick: () => { play("tick", 0.6); f(); } }, icon(i), h("span", null, label));
  }

  private status(): void {
    const s = this.lib.host, text = { none: "Connect your computer", checking: "Finding your computer", online: "Computer connected", offline: "Computer offline", refused: "Pair again" }[s];
    this.link.querySelector("span")!.textContent = text;
    this.link.dataset.host = s;
  }

  // --- the posters -----------------------------------------------------------

  private tile(song: Song): Tile {
    let t = this.tiles.get(song.id);
    if (t && t.song.title === song.title && t.song.artist === song.artist) { t.song = song; return t; }
    if (t) this.seen.unobserve(t.el);
    const canvas = h("canvas", { "aria-hidden": "true" }), rating = h("span", { class: "rating" });
    const el = h("button", { type: "button", class: "tile", "data-id": song.id, onclick: () => { play("pick", 0.5); this.hooks.open(this.tiles.get(song.id)!.song, el); } },
      h("span", { class: "sheet-of-paper", style: { "--stock": song.print.paper } }, canvas),
      h("span", { class: "caption" }, h("span", { class: "sr" }, `${song.title} by `), h("span", { class: "by" }, song.artist), rating));
    t = { song, el, canvas, rating, drawn: 0 };
    this.tiles.set(song.id, t);
    this.seen.observe(el);
    return t;
  }

  private rate(t: Tile): void {
    const b = best(t.song.id, settings.difficulty);
    t.rating.replaceChildren(b ? starRow(b.stars, b.full) : "");
  }

  /** Print a few posters per frame so scrolling never waits for ink. */
  private pump(): void {
    if (this.printing) return;
    this.printing = true;
    const go = () => {
      const t0 = performance.now();
      while (this.queue.length && performance.now() - t0 < 9) {
        const t = this.queue.shift()!, box = t.el.clientWidth;
        const w = Math.min(600, Math.round(box * 2)); // always twice the size: halftone dots need the pixels
        if (!w || Math.abs(t.drawn - w) < 24) continue;
        poster(t.canvas, t.song, w, Math.round(w * 4 / 3), t.song.bpm ? `${t.song.bpm} bpm` : "");
        t.drawn = w;
        t.canvas.classList.add("dry");
      }
      if (this.queue.length) requestAnimationFrame(go); else this.printing = false;
    };
    requestAnimationFrame(go);
  }

  /** Ratings change with the difficulty and after every song. */
  refresh(): void {
    for (const t of this.tiles.values()) { this.rate(t); if (!t.drawn) { this.seen.unobserve(t.el); this.seen.observe(t.el); } }
  }

  /** Draw the list again even if the songs are the same, after something else about it changed. */
  rebuild(): void { this.shown = ""; this.render(); }

  private render(): void {
    const q = this.search.value.trim();
    const songs = q ? this.lib.songs.filter((s) => matches(s, q)) : this.lib.songs;
    const key = q + "|" + songs.map((s) => [s.id, s.artist, s.title].join("/")).join();
    if (key === this.shown) return;
    this.shown = key;
    const kids: Node[] = [];
    if (q) {
      kids.push(songs.length ? this.group(`${songs.length} ${songs.length === 1 ? "match" : "matches"}`, "", songs) : h("p", { class: "nothing" }, `Nothing called “${q}” on this wall.`));
    } else {
      for (const g of this.lib.groups) {
        const own = songs.filter((s) => s.group === g.id);
        if (!own.length) continue;
        const note = g.id === HOUSE.id ? "Written for this game. The band plays them live on your device." : "";
        kids.push(this.group(g.label, note, own));
        if (g.id === HOUSE.id && !this.lib.songs.some((s) => !s.original)) kids.push(this.invite());
      }
    }
    const on = document.activeElement as HTMLElement | null, mine = this.list.contains(on);
    this.list.replaceChildren(...kids);
    if (mine && on!.isConnected) on!.focus({ preventScroll: true }); // songs may arrive while somebody is walking along the wall
    this.refresh();
  }

  private group(label: string, note: string, songs: Song[]): HTMLElement {
    const id = "g-" + label.replace(/\W+/g, "-").toLowerCase();
    const lesson = label === HOUSE.label && !settings.welcomed;
    return h("section", { "aria-labelledby": id }, h("header", null, h("h2", { id }, label), note && h("p", null, note), lesson && h("button", { type: "button", class: "quiet", onclick: () => this.hooks.lesson() }, "New here? Take the sound check")),
      h("div", { class: "tiles" }, songs.map((s) => this.tile(s).el)));
  }

  private invite(): HTMLElement {
    return h("section", { class: "invite" }, h("h2", null, "Bring your own records"),
      h("p", null, "Add music files you own and the game writes a guitar part for each one. They stay on this device."),
      h("div", { class: "row" }, h("button", { type: "button", class: "solid", onclick: () => this.picker.click() }, "Choose files"), h("button", { type: "button", class: "quiet", onclick: () => this.hooks.connect() }, "Stream from my computer")));
  }

  // --- files -----------------------------------------------------------------

  private async take(files: File[]): Promise<void> {
    if (!files.length) return;
    const { added, refused, homeless } = await this.lib.import(files);
    if (added.length) {
      this.search.value = "";
      this.render();
      const t = this.tiles.get(added[0].id);
      if (!this.el.inert) { morph(() => t?.el.scrollIntoView({ block: "center" })); t?.el.focus(); }
      toast(added.length === 1 ? `${added[0].title} is on the wall.` : `${added.length} songs are on the wall.`);
    }
    if (refused.length) toast(refused.length === 1 ? `${refused[0]} is not a music file.` : `${refused.length} of those are not music files.`);
    if (homeless.length) toast(`${homeless.length === 1 ? homeless[0] : `${homeless.length} songs`} could not be kept on this device. Its storage may be full.`, 8000);
  }

  private drops(): void {
    const veil = h("div", { class: "drop" }, h("p", null, "Drop to add to ", h("b", null, MINE.label)));
    let depth = 0;
    const files = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const busy = () => document.querySelector(".show, .curtain, dialog[open]") !== null;
    const done = () => { depth = 0; veil.remove(); };
    window.addEventListener("dragenter", (e) => { if (files(e) && !busy()) { depth++; if (!veil.isConnected) add(document.body, veil); } });
    window.addEventListener("dragleave", (e) => { if (files(e) && --depth <= 0) done(); });
    // Even when there is no place for it now: left to itself, the browser would open the file in place of the game.
    window.addEventListener("dragover", (e) => { if (!files(e)) return; e.preventDefault(); if (busy()) e.dataTransfer!.dropEffect = "none"; });
    window.addEventListener("drop", (e) => { if (!files(e)) return; e.preventDefault(); done(); if (!busy()) void this.take([...(e.dataTransfer?.files ?? [])]); });
  }
}
