/** After the last chord: the poster comes back stamped with how you did, and points at what to work on. */
import { count, h, icon, starRow, toast } from "./dom.ts";
import { onBack } from "./dialog.ts";
import { dress, palette } from "./tint.ts";
import { FACE, poster } from "../art/poster.ts";
import type { Song } from "../library/catalog.ts";
import type { Outcome } from "./show.ts";
import { DIFFICULTIES, type Difficulty } from "../chart/types.ts";
import { change, settings } from "../app/settings.ts";
import { play as sfx } from "../audio/sfx.ts";
import { NAMES } from "./sheet.ts";

export interface ResultHooks { again(): void; level(d: Difficulty): void; practice(from: number, to: number): void; noFail(): void; wall(): void }

interface Part { name: string; from: number; to: number; hit: number; all: number }

/** How each section went, joining very short ones to their neighbour. */
export function parts(o: Outcome): Part[] {
  const { map } = o.gig.loaded, notes = o.gig.chart.notes, out: Part[] = [];
  map.sections.forEach((s, i) => {
    const to = map.sections[i + 1]?.t ?? map.duration, p: Part = { name: s.name, from: s.t, to, hit: 0, all: 0 };
    notes.forEach((n, k) => { if (n.t >= s.t - 0.03 && n.t < to - 0.03 && n.t <= o.at) { p.all++; if (!Number.isNaN(o.tally.offsets[k])) p.hit++; } });
    out.push(p);
  });
  return out;
}

export class Results {
  readonly el: HTMLElement;
  private readonly canvas = h("canvas", { class: "big-poster", role: "img" });
  private readonly o: Outcome;
  private readonly song: Song;
  private readonly size: ResizeObserver;
  private readonly offBack: () => void;
  private readonly stamped: string[];
  private printed = 0;

  constructor(o: Outcome, record: boolean, hooks: ResultHooks) {
    this.o = o;
    this.song = o.gig.song;
    const t = o.tally, d = NAMES[o.gig.chart.difficulty], failed = o.end === "failed", pct = Math.floor(t.accuracy * 100);
    this.stamped = failed ? [d, `${Math.round((o.at / o.gig.loaded.map.duration) * 100)}% of the way`] : [d, t.fullCombo ? "Full combo" : `${pct}%`];
    const secs = parts(o), worst = secs.filter((p) => p.all >= 8 && p.hit / p.all < 0.9).sort((a, b) => a.hit / a.all - b.hit / b.all)[0];
    const last = secs.filter((p) => p.from <= o.at).at(-1), rank = DIFFICULTIES.indexOf(o.gig.chart.difficulty), up = DIFFICULTIES[rank + 1], down = DIFFICULTIES[rank - 1];
    const offs = [...t.offsets].filter((x) => !Number.isNaN(x)).sort((a, b) => a - b), mid = (offs[offs.length >> 1] ?? 0) * 1000;

    const head = failed ? "The crowd walked out" : t.fullCombo ? "Every single note" : record && t.score > 0 ? "New best" : pct >= 95 ? "They want an encore" : pct >= 80 ? "Good show" : pct >= 60 ? "You got through it" : "Rough night";
    this.el = h("section", { class: "sheet results", "aria-label": `Results for ${this.song.title}`, "data-front": true },
      h("div", { class: "sheet-poster" }, this.canvas),
      h("div", { class: "sheet-side" },
        h("div", { class: "sheet-head" }, h("h2", { class: "shown" }, head), h("p", { class: "who" }, `${this.song.title}, ${d.toLowerCase()}`)),
        h("div", { class: "total" }, h("b", { class: "num" }, count(t.score)), starRow(t.stars, t.fullCombo)),
        h("dl", { class: "stats" }, stat("Notes hit", `${count(t.hits)} of ${count(t.hits + t.misses)}`), stat("On the dot", `${t.hits ? Math.round((t.perfects / t.hits) * 100) : 0}%`), stat("Longest streak", count(t.bestStreak))),
        t.hits > 0 && this.timeline(secs.filter((p) => p.from <= o.at), worst),
        worst && !failed && h("p", { class: "advice" }, h("span", null, h("b", { class: "slip" }, worst.name), ` is where it slipped: ${Math.floor((worst.hit / worst.all) * 100)}%.`), h("button", { type: "button", class: "quiet", onclick: () => hooks.practice(worst.from, worst.to) }, "Practice it")),
        !worst && !failed && up && pct >= 95 && h("p", { class: "advice" }, `Not much left to learn on ${d.toLowerCase()}.`, h("button", { type: "button", class: "quiet", onclick: () => hooks.level(up) }, `Play it on ${up}`)),
        !failed && offs.length > 40 && Math.abs(mid) > 14 && this.timing(mid),
        h("div", { class: "sheet-go" }, h("button", { type: "button", class: "go", "data-first": true, onclick: () => hooks.again() }, h("span", null, failed ? "Try again" : "Play again"))),
        h("div", { class: "row more" },
          failed && down && h("button", { type: "button", class: "quiet", onclick: () => hooks.level(down) }, `Play it on ${down}`),
          failed && h("button", { type: "button", class: "quiet", onclick: () => hooks.noFail() }, "Play without failing"),
          failed && last && h("button", { type: "button", class: "quiet", onclick: () => hooks.practice(last.from, last.to) }, `Practice ${last.name.toLowerCase()}`),
          !failed && h("button", { type: "button", class: "quiet", onclick: () => void this.share() }, icon("share"), "Share poster"),
          h("button", { type: "button", class: "quiet", onclick: () => { this.destroy(); hooks.wall(); } }, "Back to the wall"))));
    dress(this.el, this.song.print);
    this.canvas.setAttribute("aria-label", `Poster for ${this.song.title}, stamped ${this.stamped.join(", ")}`);
    this.size = new ResizeObserver(() => this.print());
    this.offBack = onBack(() => { this.destroy(); hooks.wall(); });
  }

  open(): void {
    this.size.observe(this.canvas.parentElement!);
    this.print();
    this.el.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
    setTimeout(() => { sfx("stamp", 0.7); this.canvas.classList.add("thump"); }, 520);
  }

  private timing(ms: number): HTMLElement {
    const late = ms > 0, fix = h("button", { type: "button", class: "quiet", onclick: () => { change({ audioMs: Math.round(settings.audioMs + ms) }); fix.replaceWith("Adjusted."); } }, "Adjust for me");
    return h("p", { class: "advice" }, `You play about ${Math.abs(Math.round(ms))} ms ${late ? "late" : "early"}. That is often the speakers, not you.`, fix);
  }

  /** The song from left to right; the higher the block, the more of it you hit. */
  private timeline(secs: Part[], worst?: Part): HTMLElement | false {
    if (secs.length < 3) return false;
    const total = secs.at(-1)!.to - secs[0].from;
    return h("div", { class: "timeline", role: "img", "aria-label": secs.filter((p) => p.all).map((p) => `${p.name} ${Math.floor((p.hit / p.all) * 100)}%`).join(", ") },
      secs.map((p) => h("div", { class: "part" + (p === worst ? " worst" : ""), style: { flex: String((p.to - p.from) / total), "--h": p.all ? String(p.hit / p.all) : "0" }, title: p.all ? `${p.name}: ${p.hit} of ${p.all}` : p.name }, h("i"))));
  }

  // --- the stamp -------------------------------------------------------------

  private print(): void {
    const box = this.canvas.parentElement!.getBoundingClientRect();
    if (box.width < 20) return;
    const hgt = Math.min(box.height, (box.width * 4) / 3), w = Math.round((hgt * 3) / 4), k = Math.min(2, Math.max(1.7, devicePixelRatio || 1), 1200 / w);
    if (Math.abs(this.printed - w * k) < 4) return;
    this.printed = w * k;
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${Math.round(hgt)}px`;
    this.render(this.canvas, Math.round(w * k), Math.round(hgt * k));
  }

  private render(c: HTMLCanvasElement, w: number, hgt: number): void {
    poster(c, this.song, w, hgt, count(this.o.tally.score));
    const g = c.getContext("2d")!, s = document.createElement("canvas"), q = (s.width = Math.round(w * 0.62)), r = (s.height = Math.round(w * 0.27)), p = s.getContext("2d")!;
    const { ink } = palette(this.song.print);
    p.strokeStyle = p.fillStyle = ink;
    p.lineWidth = w * 0.011;
    p.beginPath(); p.roundRect(w * 0.012, w * 0.012, q - w * 0.024, r - w * 0.024, w * 0.022); p.stroke();
    p.textAlign = "center"; p.textBaseline = "alphabetic";
    const fit = (text: string, y: number, size: number) => { p.font = `900 semi-condensed ${size}px ${FACE}`; const m = p.measureText(text).width, k = Math.min(1, (q * 0.84) / m); p.font = `900 semi-condensed ${size * k}px ${FACE}`; p.fillText(text, q / 2, y); };
    fit(this.stamped[1].toUpperCase(), r * 0.56, w * 0.135);
    fit(this.stamped[0].toUpperCase(), r * 0.84, w * 0.062);
    // Rubber stamps never print evenly.
    p.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 5200; i++) { p.globalAlpha = 0.25 + Math.random() * 0.6; const e = w * (0.0007 + 0.0022 * Math.random() ** 4); p.beginPath(); p.arc(Math.random() * q, Math.random() * r, e, 0, 7); p.fill(); }
    // and lift a little where the hand pressed lightest
    p.globalAlpha = 1; const soft = p.createLinearGradient(0, 0, q, r * 0.6); soft.addColorStop(0, "#0004"); soft.addColorStop(0.45, "#0000"); soft.addColorStop(1, "#0003"); p.fillStyle = soft; p.fillRect(0, 0, q, r);
    g.save();
    g.translate(w * 0.6, hgt * 0.4);
    g.rotate(-0.16);
    g.fillStyle = this.song.print.paper;
    g.beginPath(); g.roundRect(-q / 2, -r / 2, q, r, w * 0.03); g.fill();
    g.globalCompositeOperation = "multiply";
    g.drawImage(s, -q / 2, -r / 2);
    g.restore();
  }

  private async share(): Promise<void> {
    const c = document.createElement("canvas");
    this.render(c, 1080, 1440);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) return;
    const file = new File([blob], `${this.song.title.replace(/[^\p{L}\p{M}\p{N} ]+/gu, "").trim() || "Poster"} - Fretstorm.png`, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: `${this.song.title} on Fretstorm` }); return; } catch (e) { if ((e as Error).name === "AbortError") return; } }
    const a = h("a", { href: URL.createObjectURL(blob), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Poster saved to your downloads.");
  }

  destroy(): void { this.offBack(); this.size.disconnect(); }
}

const stat = (k: string, v: string) => h("div", null, h("dt", null, k), h("dd", { class: "num" }, v));
