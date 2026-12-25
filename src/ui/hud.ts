/** Everything written over the stage while you play. Touches the page only when a value changes. */
import type { Tally } from "../game/tally.ts";
import { STREAK_STEP } from "../game/rules.ts";
import { h, icon, starRow } from "./dom.ts";

export type Verdict = "perfect" | "good" | "early" | "late" | "miss";
const WORDS: Record<Verdict, string> = { perfect: "Perfect", good: "Good", early: "Early", late: "Late", miss: "Miss" };

export interface HudOptions { title: string; artist: string; tag: string; meter: boolean; starHint: string; pause(): void; star(): void }

export class Hud {
  readonly el: HTMLElement;
  private readonly score = h("b", { class: "num" }, "0");
  private readonly stars = h("span", { class: "star-box" }, starRow(0, false, false));
  private readonly mult = h("b", null, "1×");
  private readonly pips = Array.from({ length: STREAK_STEP }, () => h("i"));
  private readonly streak = h("span", { class: "num" }, "");
  private readonly multBox: HTMLElement;
  private readonly needle: SVGElement;
  private readonly crowd: HTMLElement;
  private readonly cells = Array.from({ length: 4 }, () => h("i"));
  private readonly tank: HTMLButtonElement;
  private readonly bar = h("i");
  private readonly verdict = h("div", { class: "verdict", "aria-hidden": "true" });
  private readonly call = h("div", { class: "call", role: "status" });
  private readonly note = h("div", { class: "note", role: "status" });
  private readonly intro: HTMLElement;
  private shown = 0;
  private was = { score: -1, stars: -1, mult: 0, streak: -1, star: -1, on: false, ready: false, bar: -1, rock: -1 };
  private rock = 0.5;
  private readonly hint: string;

  constructor(o: HudOptions) {
    this.hint = o.starHint;
    this.multBox = h("div", { class: "mult" }, this.mult, h("div", { class: "pips" }, this.pips), this.streak);
    this.crowd = h("div", { class: "crowd", hidden: !o.meter });
    this.crowd.innerHTML = VU;
    this.needle = this.crowd.querySelector(".needle")!;
    this.tank = h("button", { type: "button", class: "tank", tabIndex: -1, "aria-label": "Star power", onpointerdown: (e: Event) => { e.stopPropagation(); o.star(); } }, h("span", { class: "cells" }, this.cells), h("span", { class: "tank-label" }, "Star power"));
    this.intro = h("div", { class: "intro" }, h("b", null, o.title), h("span", null, o.artist), o.tag && h("em", null, o.tag));
    this.el = h("div", { class: "hud" },
      h("div", { class: "progress" }, this.bar),
      h("button", { type: "button", class: "round pause", tabIndex: -1, "aria-label": "Pause", onpointerdown: (e: Event) => { e.stopPropagation(); e.preventDefault(); o.pause(); } }, icon("pause")),
      h("div", { class: "score" }, this.score, this.stars),
      this.multBox, h("div", { class: "gauges" }, this.crowd, this.tank),
      this.verdict, this.call, this.note, this.intro);
    setTimeout(() => this.intro.classList.add("gone"), 3400);
  }

  frame(t: Tally, at: number, dt: number): void {
    const w = this.was;
    this.shown += (t.score - this.shown) * Math.min(1, dt * 14);
    if (t.score - this.shown < 1) this.shown = t.score;
    const s = Math.floor(this.shown);
    if (s !== w.score) { w.score = s; this.score.textContent = group(s); }
    const st = Math.floor(t.stars * 50) / 50;
    if (st !== w.stars) {
      if (Math.floor(st) > Math.floor(w.stars) && w.stars >= 0) { this.stars.classList.remove("won"); void this.stars.offsetWidth; this.stars.classList.add("won"); }
      w.stars = st;
      this.stars.querySelectorAll<SVGElement>(".on").forEach((p, i) => { p.style.clipPath = `inset(0 ${100 - Math.max(0, Math.min(1, st - i)) * 100}% 0 0)`; });
    }
    if (t.mult !== w.mult) {
      this.mult.textContent = `${t.mult}×`;
      this.multBox.dataset.step = String(t.streakMult);
      if (t.mult > w.mult && w.mult) pop(this.mult);
      w.mult = t.mult;
    }
    if (t.streak !== w.streak) {
      const lit = t.streakMult >= 4 ? STREAK_STEP : t.streak % STREAK_STEP;
      this.pips.forEach((p, i) => p.classList.toggle("lit", i < lit));
      this.streak.textContent = t.streak >= 5 ? `${t.streak} in a row` : "";
      if ([50, 100, 200, 300, 500, 750, 1000].includes(t.streak)) this.shout(`${t.streak} in a row`);
      w.streak = t.streak;
    }
    const star = Math.round(t.star * 200) / 200;
    if (star !== w.star) { this.cells.forEach((c, i) => c.style.setProperty("--fill", String(Math.max(0, Math.min(1, star * 4 - i))))); w.star = star; }
    if (t.starOn !== w.on) { this.el.classList.toggle("star-on", t.starOn); w.on = t.starOn; }
    if (t.starReady !== w.ready) { this.tank.classList.toggle("ready", t.starReady); w.ready = t.starReady; if (t.starReady && this.hint) this.shout(this.hint); }
    // The needle has weight: it swings to where the crowd is.
    this.rock += (t.rock - this.rock) * Math.min(1, dt * 6);
    const r = Math.round(this.rock * 200) / 200;
    if (r !== w.rock) { this.needle.style.transform = `rotate(${(r - 0.5) * 92}deg)`; this.crowd.classList.toggle("low", r < 0.24); w.rock = r; }
    const b = Math.round(Math.max(0, Math.min(1, at)) * 1000) / 1000;
    if (b !== w.bar) { this.bar.style.transform = `scaleX(${b})`; w.bar = b; }
  }

  judge(v: Verdict): void { this.verdict.textContent = WORDS[v]; this.verdict.dataset.v = v; pop(this.verdict); }
  shout(text: string): void { this.call.textContent = text; pop(this.call); }
  /** Words that stay until replaced, for lessons and run-ups. */
  say(text: string): void { if (this.note.textContent !== text) { this.note.textContent = text; if (text) pop(this.note); } }
}

function pop(e: HTMLElement): void { e.classList.remove("pop"); void e.offsetWidth; e.classList.add("pop"); }
const group = (n: number): string => { let s = String(n), o = ""; while (s.length > 3) { o = "," + s.slice(-3) + o; s = s.slice(0, -3); } return s + o; };

/** A VU meter off the front of an old amplifier, wired to the audience. */
const tick = (k: number, r0: number, r1: number) => { const a = ((k - 0.5) * 92 - 90) * Math.PI / 180, f = (r: number) => `${(60 + r * Math.cos(a)).toFixed(1)} ${(70 + r * Math.sin(a)).toFixed(1)}`; return `M${f(r0)}L${f(r1)}`; };
const arc = (k0: number, k1: number, r: number) => { const p = (k: number) => { const a = ((k - 0.5) * 92 - 90) * Math.PI / 180; return `${(60 + r * Math.cos(a)).toFixed(1)} ${(70 + r * Math.sin(a)).toFixed(1)}`; }; return `M${p(k0)}A${r} ${r} 0 0 1 ${p(k1)}`; };
const VU = `<svg viewBox="0 0 120 72" role="img" aria-label="Crowd meter"><rect x="1" y="1" width="118" height="70" rx="7" class="vu-case"/><rect x="5" y="5" width="110" height="62" rx="4" class="vu-face"/>
<path d="${arc(0, 0.26, 47)}" class="vu-red"/><path d="${arc(0.26, 1, 47)}" class="vu-arc"/><path d="${Array.from({ length: 11 }, (_, i) => tick(i / 10, 47, i % 5 ? 51 : 54)).join("")}" class="vu-ticks"/>
<text x="60" y="47" class="vu-word">CROWD</text><g class="needle"><path d="M60 70V22" /></g><path d="M5 62h110v1a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z" class="vu-lip"/></svg>`;
