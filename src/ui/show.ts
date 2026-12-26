/** One performance, from count-in to last chord. Loaded only when somebody plays, because the stage is heavy. */
import type { Song } from "../library/catalog.ts";
import type { Loaded } from "../library/load.ts";
import type { Chart, SongMap } from "../chart/types.ts";
import { beatToTime, timeToBeat } from "../chart/types.ts";
import { settings } from "../app/settings.ts";
import { Player, type Tracks } from "../audio/player.ts";
import { audio, unlock } from "../audio/context.ts";
import { play as sfx, prepare } from "../audio/sfx.ts";
import { Judge, type Style } from "../game/judge.ts";
import { Tally } from "../game/tally.ts";
import { Bot } from "../game/bot.ts";
import { Input, guitarPad } from "../game/input.ts";
import { Mood } from "../game/mood.ts";
import { ASSIST, RUN_UP, WINDOW } from "../game/rules.ts";
import { Stage } from "../gfx/stage.ts";
import { FRETS, LANES, type Frame } from "../gfx/look.ts";
import { framing } from "../gfx/camera.ts";
import { Hud } from "./hud.ts";
import { h, isTouch, toast } from "./dom.ts";
import { goBack, onBack } from "./dialog.ts";
import { keyName } from "./sheet.ts";

export type Mode = "show" | "watch" | "practice" | "lesson";
export interface Caption { t: number; text: string }
export interface Gig {
  song: Song;
  loaded: Loaded;
  chart: Chart;
  mode: Mode;
  /** practice: the stretch to repeat, with audio already slowed to match */
  span?: { from: number; to: number; speed: number; tracks: Tracks; audioFrom: number };
  captions?: Caption[];
}
export interface Outcome { gig: Gig; tally: Tally; end: "finished" | "failed" | "left"; at: number; style: Style }
export interface PauseMenu { (show: Show, resume: () => void): void }

const SCREEN = 0.02; // the picture reaches the eye about a frame after it is drawn
const LATE = 0.02; // judge this far in the past, so an event still in the queue is not a miss

/** The settings that are built into the stage. */
const look = (): string => [settings.lefty, settings.shapes, settings.shake, settings.calm, settings.quality, settings.travel].join();

export class Show {
  readonly el: HTMLElement;
  readonly gig: Gig;
  readonly tally: Tally;
  readonly judge: Judge;
  readonly style: Style;
  private readonly player: Player;
  private readonly hud: Hud;
  private readonly input: Input;
  private readonly mood: Mood;
  private bot: Bot | null;
  private readonly touch = isTouch();
  private readonly map: SongMap;
  private readonly shift: number;
  private readonly from: number;
  private readonly to: number;
  private readonly speed: number;
  private stage: Stage;
  private canvas!: HTMLCanvasElement;
  private lanes: number[] = [];
  private paused = false;
  private pausedAt = 0;
  private quietUntil = -Infinity;
  private replayed = -Infinity; // up to here the player has been before, and playing a note again is no mistake
  private first = 0;
  private sticks: AudioScheduledSourceNode[] = [];
  private last = 0;
  private raf = 0;
  private over = false;
  private silent = 0;
  private bend = 0;
  private caption = -1;
  private lock: WakeLockSentinel | null = null;
  private readonly resolve: (o: Outcome) => void;
  private readonly menu: PauseMenu;
  private readonly off = new AbortController();
  private offBack: (() => void) | null = null;
  private pads: HTMLElement[] = [];
  readonly done: Promise<Outcome>;

  constructor(gig: Gig, menu: PauseMenu) {
    this.gig = gig;
    this.menu = menu;
    this.map = gig.loaded.map;
    this.mood = new Mood(this.map);
    const { chart, span } = gig, notes = chart.notes;
    this.from = span?.from ?? 0;
    this.to = span?.to ?? this.map.duration;
    this.shift = span?.audioFrom ?? 0;
    this.speed = span?.speed ?? 1;
    this.style = gig.mode === "watch" ? "tap" : guitarPad() ? "strum" : this.touch ? "tap" : settings.keys;
    const autoStar = settings.autoStar || this.touch || gig.mode === "watch";
    this.tally = new Tally(this.map, chart, { autoStar, canFail: gig.mode === "show" && !settings.noFail });
    this.judge = new Judge(notes, this.style, WINDOW[chart.difficulty] * (settings.forgiving || gig.mode === "lesson" ? ASSIST : 1), {
      hit: (i, off) => this.onHit(i, off),
      miss: (i) => this.onMiss(i),
      stray: (t, lane) => this.onStray(t, lane),
      holdEnd: (_i, t) => this.tally.endHold(t),
    });
    this.bot = gig.mode === "watch" ? new Bot(notes, "tap", (i) => ((i * 7919) % 100 - 50) / 100 * 0.036) : null;
    this.player = new Player(span?.tracks ?? gig.loaded.tracks, 1, span?.speed ?? 1);
    this.hud = new Hud({
      title: gig.song.title, artist: gig.song.artist,
      tag: { show: settings.noFail ? "Never fail is on" : "", watch: "Demo", practice: `Practice at ${Math.round((span?.speed ?? 1) * 100)}%`, lesson: "Sound check" }[gig.mode],
      meter: gig.mode === "show" && !settings.noFail,
      starHint: autoStar ? "" : guitarPad() ? "Star power ready" : `Star power ready: press ${keyName(settings.bindings.star).toLowerCase()}`,
      pause: () => this.pause(), star: () => this.fireStar(),
    });
    this.el = h("div", { class: "show" + (this.touch ? " touch" : ""), "data-front": true }, h("div", { class: "stage" }), this.hud.el);
    if (this.touch) {
      this.pads = FRETS.map((c) => h("i", { style: { "--fret": c } }));
      this.hud.el.prepend(h("div", { class: "pads" + (settings.lefty ? " lefty" : "") }, this.pads));
    }
    document.body.append(this.el);
    // Without a stage there is no show: take down what is already up, or it would cover the menus.
    try { this.stage = this.mountStage(); } catch (e) { this.player.dispose(); this.el.remove(); throw e; }
    this.input = new Input(this.el.querySelector<HTMLElement>(".stage")!, settings.bindings, () => this.lanes, {
      press: (l, at) => { this.pads[l]?.classList.add("down"); if (this.live(at)) this.judge.press(l, this.heard(at)); else if (!this.bot) this.judge.held |= 1 << l; }, // fingers may settle during the run-up
      release: (l, at) => { this.pads[l]?.classList.remove("down"); if (!this.bot) this.judge.release(l, this.heard(at)); },
      strum: (at) => { if (this.live(at)) this.judge.strum(this.heard(at)); },
      star: () => this.fireStar(), whammy: (v) => { this.bend = v; },
      pause: () => { if (this.paused) goBack(); else this.pause(); }, // only a controller's Start gets here while paused
    });
    let settle!: (o: Outcome) => void;
    this.done = new Promise((r) => { settle = r; });
    this.resolve = settle;
    const o = { signal: this.off.signal };
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.pause(); else void this.wake(); }, o);
    audio().addEventListener("statechange", () => { if (audio().state !== "running" && !this.paused && !this.over) this.pause(); }, o);
    window.addEventListener("resize", () => this.measure(), o);
    this.catchBack();
    this.begin();
  }

  private catchBack(): void { this.offBack ??= onBack(() => { this.offBack = null; this.pause(); }); }

  // --- time ------------------------------------------------------------------

  /** Song time the player is hearing at a performance.now() moment. */
  private heard(perf: number): number { return this.player.time(perf - settings.audioMs) + this.shift; }
  private live(at: number): boolean { return !this.bot && !this.paused && !this.over && this.heard(at) >= this.quietUntil; }

  private begin(): void {
    prepare(["stick", "star", "charge", ...(settings.hitSound > 0 ? (["tap"] as const) : []), ...(this.style === "strum" ? (["clank"] as const) : [])]);
    void unlock();
    void this.wake();
    // The first note of a part may be played a hair before the beat the part starts on.
    const start = this.from - 0.05, first = (this.first = Math.max(this.from, this.gig.chart.notes.find((n) => n.t >= start)?.t ?? this.from));
    // The opening part has no song before it, so its run-up is silence and the sticks.
    const run = this.gig.span ? this.from - RUN_UP * this.speed : -Math.max(1.2, 3 - (first - this.from));
    this.judge.skipTo(start);
    this.bot?.skipTo(start);
    // Song time inside the player starts at the first sample it was given.
    this.player.play(run - this.shift, 0.25, this.shift > 0 ? 0.4 : 0);
    this.countIn();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Four clicks of the sticks, so that a first note that comes early is never a surprise. */
  private countIn(): void {
    if (this.first - this.from >= 2.6) return;
    const bar = Math.floor(timeToBeat(this.map.beats, this.first) / 4 + 0.001) * 4;
    for (let k = 4; k >= 1; k--) {
      const t = beatToTime(this.map.beats, bar - k), at = this.player.when(t - this.shift);
      const s = at > audio().currentTime + 0.05 ? sfx("stick", k === 4 ? 0.6 : 0.45, at) : null;
      if (s) this.sticks.push(s);
    }
  }
  private dropSticks(): void { for (const s of this.sticks) s.stop(); this.sticks = []; }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.player.update(now);
    this.input.poll(now, dt); // a controller may pause or resume here, so the time is asked for afterwards
    const t = this.paused ? this.pausedAt : this.heard(now);
    if (!this.paused && !this.over) this.step(t, dt);
    this.draw(t + (this.paused ? 0 : (SCREEN + settings.videoMs / 1000) * this.speed), dt);
  };

  private step(t: number, dt: number): void {
    const { judge, tally } = this;
    if (t < this.quietUntil) { this.hud.frame(tally, (t - this.from) / (this.to - this.from), dt); return; } // running up to where we stopped
    if (this.quietUntil > -Infinity) { this.quietUntil = -Infinity; this.hud.say(this.gig.captions?.[this.caption]?.text ?? ""); }
    this.bot?.play(judge, t);
    judge.advance(this.bot ? t : t - LATE);
    if (tally.advance(t, judge.holding)) this.hud.shout("");
    if (tally.wantsStar && judge.holding < 0) this.fireStar();
    const holding = judge.holding;
    this.player.whammy(holding >= 0 ? this.bend : 0);
    if (holding >= 0 && this.bend > 0.3 && this.gig.chart.notes[holding].phrase >= 0) tally.milk((dt * this.map.bpm) / 60 * 0.5);
    // A missed note silences your guitar, but not for the rest of the verse.
    if (this.silent && t - this.silent > 1.1) { this.silent = 0; this.player.setGuitar(true); }
    this.hud.frame(tally, (t - this.from) / (this.to - this.from), dt);

    const caps = this.gig.captions;
    if (caps) { let k = this.caption; while (k + 1 < caps.length && caps[k + 1].t <= t) k++; if (k !== this.caption) { this.caption = k; this.hud.say(caps[k].text); } }

    if (tally.failed) this.finish("failed", t);
    else {
      const last = this.gig.chart.notes.at(-1), tail = last ? last.t + last.len + 2.4 : 0;
      if (t >= this.to || (!this.gig.span && judge.done && t > tail)) this.finish("finished", t);
    }
  }

  private draw(t: number, dt: number): void {
    const { judge, tally } = this, m = this.mood.at(t), holding = judge.holding, beat = timeToBeat(this.map.beats, t);
    const f: Frame = {
      t, beat, kick: settings.calm ? 0 : this.mood.kick(beat), dt: this.paused ? 0 : dt, ...m,
      held: judge.held, starOn: tally.starOn, star: tally.star, streakMult: tally.streakMult,
      rock: this.gig.mode === "show" ? tally.rock : 0.75, whammy: holding >= 0 ? this.bend : 0,
      holding: holding >= 0 ? this.gig.chart.notes[holding].frets : 0, paused: this.paused,
    };
    this.stage.drawNotes(f, holding);
    this.stage.render(f);
  }

  // --- what the player did ---------------------------------------------------

  private onHit(i: number, off: number): void {
    const n = this.gig.chart.notes[i], { perfect, phrase } = this.tally.hit(i, off);
    this.stage.hit(n.frets, perfect, this.tally.starOn);
    this.hud.judge(perfect ? "perfect" : Math.abs(off) < 0.05 ? "good" : off < 0 ? "early" : "late");
    if (this.silent) { this.silent = 0; this.player.setGuitar(true); }
    if (phrase) { sfx("charge", 0.32); this.hud.shout("Star phrase"); }
    if (settings.hitSound > 0) sfx("tap", settings.hitSound);
    if (settings.haptics && !this.bot) navigator.vibrate?.(perfect ? 12 : 8);
  }
  private onMiss(i: number): void {
    this.tally.miss(i);
    this.hud.judge("miss");
    this.stage.miss();
    this.silent = Math.max(0.001, this.gig.chart.notes[i].t);
    this.player.setGuitar(false);
  }
  private onStray(t: number, lane: number): void {
    if (this.gig.mode === "lesson" || t < this.replayed) return;
    if (this.tally.stray(t, lane)) this.stage.miss();
    if (lane < 0) { sfx("clank", 0.3, 0, 0.94 + Math.random() * 0.12); this.silent = Math.max(0.001, t); this.player.setGuitar(false); }
  }
  private fireStar(): void {
    if (this.paused || this.over || !this.tally.fire(this.heard(performance.now()))) return;
    sfx("star", 0.5);
    this.stage.starBurst();
    this.hud.shout("Star power");
    if (settings.haptics && !this.bot) navigator.vibrate?.([30, 40, 60]);
  }

  // --- stopping and starting -------------------------------------------------

  pause(): void {
    if (this.paused || this.over) return;
    this.pausedAt = this.heard(performance.now());
    this.input.letGo();
    this.input.enabled = false;
    this.player.pause();
    this.dropSticks();
    this.paused = true;
    this.el.classList.add("paused");
    this.menu(this, () => this.resume());
  }

  private resume(): void {
    if (!this.paused || this.over) return;
    void unlock();
    void this.wake();
    this.catchBack();
    if (this.look !== look()) {
      try { this.restage(); }
      catch (e) { // the song cannot go on without one, and there must be a way out
        console.error(e);
        cancelAnimationFrame(this.raf);
        toast("The stage did not come back. Start the song again, or reload the page.", 8000);
        this.leave();
        return;
      }
    }
    // Run up to the place you left, with the notes you had not reached yet.
    // Pausing again on the way there does not move the place: the notes before it are already settled.
    // A note just behind it may still be open, though, and then its time comes again.
    this.quietUntil = Math.max(this.quietUntil, Math.min(this.pausedAt - 0.02, this.judge.rewind() - 0.01));
    this.replayed = Math.max(this.replayed, this.pausedAt + this.judge.window); // a note may have been played that much early
    const two = 1.98 * this.speed, back = Math.max(this.shift > 0 ? this.shift : -two, this.quietUntil - two); // not further than there is sound
    this.player.play(back - this.shift, 0.2, back > 0 ? 0.35 : 0);
    this.countIn();
    this.paused = false;
    this.last = performance.now();
    this.input.enabled = true;
    this.el.classList.remove("paused");
    this.hud.say("Get ready");
  }

  leave(): void { this.settle("left", this.pausedAt); }

  private finish(end: "finished" | "failed", t: number): void {
    this.over = true;
    this.input.enabled = false;
    if (end === "failed") { this.player.windDown(1.3); sfx("fail", 0.5); this.hud.say("The crowd walked out"); }
    else { this.player.fadeOut(1.6); if (this.gig.mode === "show" && this.tally.accuracy > 0.5) sfx("cheer", 0.55); if (this.tally.fullCombo && this.gig.mode === "show") this.hud.shout("Full combo"); }
    setTimeout(() => this.settle(end, t), this.gig.mode === "practice" ? 500 : 1700);
  }

  private settled = false;
  private settle(end: Outcome["end"], at: number): void {
    if (this.settled) return;
    this.settled = this.over = true;
    this.resolve({ gig: this.gig, tally: this.tally, end, at, style: this.style });
  }

  // --- the stage -------------------------------------------------------------

  private look = "";
  private mountStage(): Stage {
    this.look = look();
    this.el.classList.toggle("calm", settings.calm);
    this.canvas = h("canvas");
    this.el.querySelector(".stage")!.replaceChildren(this.canvas);
    const st = new Stage(this.canvas, this.gig.song.print, this.gig.song.id, { map: this.map, chart: this.gig.chart, state: this.judge.state, stride: this.mood.stride }, {
      lefty: settings.lefty, shapes: settings.shapes, shake: settings.shake, calm: settings.calm, quality: settings.quality, travel: settings.travel / Math.sqrt(this.gig.span?.speed ?? 1),
    }, this.touch);
    this.stage = st;
    this.measure();
    return st;
  }
  private restage(): void {
    this.stage.dispose();
    this.mountStage();
    this.hud.el.querySelector(".pads")?.classList.toggle("lefty", settings.lefty);
  }

  private measure(): void {
    this.stage.resize(); // it would hear of a turned phone only after the lanes have been read from it
    const box = this.el.getBoundingClientRect(), aspect = box.width / Math.max(1, box.height), f = framing(aspect, this.touch);
    this.el.style.setProperty("--horizon", `${(1 - f.horizon) * 100}%`);
    this.el.style.setProperty("--strike", `${(1 - f.strike) * 100}%`);
    this.el.style.setProperty("--half", `${f.width * 50}%`);
    // Sideways, thumbs live at the edges, so the lanes under them are spread across the whole screen.
    const wide = this.touch && aspect > 1.25;
    this.el.classList.toggle("spread", wide);
    this.lanes = wide ? Array.from({ length: LANES }, (_, i) => ((settings.lefty ? LANES - 1 - i : i) + 0.5) / LANES) : this.stage.spots().map((s) => s.x);
  }

  private async wake(): Promise<void> {
    try { if (!this.lock || this.lock.released) this.lock = await navigator.wakeLock?.request("screen"); } catch { /* not allowed right now */ }
  }

  /** For tests: jump to a moment, and optionally let a robot with the given timing errors take over. */
  seek(t: number, aim?: (i: number) => number): void {
    if (aim) this.bot = new Bot(this.gig.chart.notes, "tap", aim);
    this.judge.skipTo(t);
    this.bot?.skipTo(t);
    this.player.play(t - this.shift - 0.3, 0.1);
  }

  get info(): { t: number; paused: boolean; over: boolean; fps: string } { return { t: this.paused ? this.pausedAt : this.heard(performance.now()), paused: this.paused, over: this.over, fps: this.stage.quality.size }; }

  dispose(): void {
    this.over = true;
    cancelAnimationFrame(this.raf);
    this.off.abort();
    this.offBack?.();
    this.input.dispose();
    this.dropSticks();
    this.player.dispose();
    this.stage.dispose();
    void this.lock?.release().catch(() => {});
    this.el.remove();
  }
}
