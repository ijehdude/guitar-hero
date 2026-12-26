/** Keys, thumbs and guitar controllers, all turned into the same few actions with the time they really happened. */
import type { Bindings } from "../app/settings.ts";
import { LANES } from "../gfx/frets.ts";

export interface Actions {
  press(lane: number, at: number): void;
  release(lane: number, at: number): void;
  strum(at: number): void;
  star(): void;
  whammy(v: number): void;
  pause(): void;
}

const GUITAR = /guitar|xplorer|les paul|strat(?!us)|kramer|harmonix|rock ?band|santroller|1430-4748|12ba-0100|12ba-0200/i;
export function guitarPad(): Gamepad | null {
  for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && GUITAR.test(p.id)) return p;
  return null;
}

/** Which button is which fret, green to orange. */
const FRETS = { guitar: [0, 1, 3, 2, 4], pad: [6, 4, 5, 7, 0] };

export class Input {
  enabled = true;
  private readonly on: Actions;
  private readonly keys = new Map<string, () => void>();
  private readonly ups = new Map<string, () => void>();
  private readonly surface: HTMLElement;
  private readonly lanesAt: () => number[];
  private readonly fingers = new Map<number, { lane: number; y: number; bend: number }>();
  private readonly holds = new Int8Array(LANES);
  private at = 0;
  /** Per controller, so that a second one lying on the sofa does not lift the first one's fingers. */
  private readonly pads = new Map<number, { bits: number; rest: number }>();
  private wobble = 0;
  private whammyKey = false;
  private lastWhammy = 0;
  private readonly off = new AbortController();

  /** `lanesAt` gives the x of each lane's centre across the surface, 0..1, in fret order */
  constructor(surface: HTMLElement, b: Bindings, lanesAt: () => number[], on: Actions) {
    this.on = on;
    this.surface = surface;
    this.lanesAt = lanesAt;
    const bind = (code: string, down: () => void, up?: () => void) => { this.keys.set(code, down); if (up) this.ups.set(code, up); else this.ups.delete(code); };
    // The spare keys go first, so that a key the player has chosen always wins.
    for (let i = 0; i < LANES; i++) bind(`Digit${i + 1}`, () => this.down(i), () => this.up(i));
    bind("Enter", () => on.strum(this.at));
    for (let i = 0; i < LANES; i++) bind(b.frets[i], () => this.down(i), () => this.up(i));
    bind(b.strumDown, () => on.strum(this.at));
    bind(b.strumUp, () => on.strum(this.at));
    bind(b.star, () => on.star());
    bind(b.whammy, () => { this.whammyKey = true; }, () => { this.whammyKey = false; });
    bind("Escape", () => on.pause());
    bind(b.pause, () => on.pause());

    const o = { signal: this.off.signal };
    // Shortcuts belong to the browser, unless the player gave that very key a job.
    const ours = (k: string) => this.keys.has(k + "Left") || this.keys.has(k + "Right");
    const shortcut = (e: KeyboardEvent) => e.metaKey || (e.ctrlKey && !ours("Control")) || (e.altKey && !ours("Alt"));
    window.addEventListener("keydown", (e) => {
      if (!this.enabled || shortcut(e)) return;
      const f = this.keys.get(e.code);
      if (!f) return;
      e.preventDefault();
      if (e.repeat) return;
      this.at = e.timeStamp;
      f();
    }, o);
    window.addEventListener("keyup", (e) => {
      if (this.enabled && this.keys.has(e.code)) e.preventDefault(); // or a lone Alt opens the browser's menu
      const f = this.ups.get(e.code);
      if (f) { this.at = e.timeStamp; f(); }
    }, o);
    window.addEventListener("blur", () => this.letGo(), o);

    surface.addEventListener("pointerdown", (e) => {
      if (!this.enabled || e.pointerType === "mouse") return;
      e.preventDefault();
      const lane = this.laneOf(e, -1);
      this.fingers.set(e.pointerId, { lane, y: e.clientY, bend: 0 });
      this.at = e.timeStamp;
      this.down(lane);
    }, { ...o, passive: false });
    surface.addEventListener("pointermove", (e) => {
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      // Wiggling a held finger up and down bends the note.
      f.bend = Math.min(1, f.bend + Math.abs(e.clientY - f.y) / 90);
      f.y = e.clientY;
      const lane = this.laneOf(e, f.lane);
      if (lane === f.lane || !this.enabled) return;
      this.at = e.timeStamp;
      this.up(f.lane);
      f.lane = lane;
      this.down(lane, false);
    }, o);
    const lift = (e: PointerEvent) => { const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); this.at = e.timeStamp; this.up(f.lane); };
    window.addEventListener("pointerup", lift, o);
    window.addEventListener("pointercancel", lift, o);
    surface.addEventListener("contextmenu", (e) => e.preventDefault(), o);
    surface.addEventListener("touchstart", (e) => { if (e.target === surface || (e.target as HTMLElement).tagName === "CANVAS") e.preventDefault(); }, { ...o, passive: false });
  }

  private laneOf(e: PointerEvent, current: number): number {
    const box = this.surface.getBoundingClientRect(), x = (e.clientX - box.left) / box.width, xs = this.lanesAt();
    let best = 0, d = Infinity;
    for (let i = 0; i < LANES; i++) { const k = Math.abs(xs[i] - x); if (k < d) { d = k; best = i; } }
    if (current < 0 || best === current) return best;
    // A sliding finger must be clearly in the next lane before it counts.
    return Math.abs(xs[current] - x) - d > Math.abs(xs[1] - xs[0]) * 0.3 ? best : current;
  }

  /** Every finger that lands is a press, also where one still rests: that is how two thumbs play fast notes. The lane is let go with the last of them. */
  private down(lane: number, lands = true): void { if (this.holds[lane]++ === 0 || lands) this.on.press(lane, this.at); }
  private up(lane: number): void { if (this.holds[lane] > 0 && --this.holds[lane] === 0) this.on.release(lane, this.at); }

  /** Let every fret go, for pauses and when the window loses the keyboard. */
  letGo(): void {
    this.at = performance.now();
    this.fingers.clear();
    this.whammyKey = false;
    for (let i = 0; i < LANES; i++) if (this.holds[i]) { this.holds[i] = 0; this.on.release(i, this.at); }
  }

  /** Once a frame: controllers have no events, and bends ease back by themselves. */
  poll(now: number, dt: number): void {
    let bend = this.whammyKey ? 1 : 0;
    for (const f of this.fingers.values()) { bend = Math.max(bend, f.bend); f.bend *= Math.exp(-dt * 5); }
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected) bend = Math.max(bend, this.pad(p, now));
    this.wobble += (bend - this.wobble) * (1 - Math.exp(-dt * 18));
    if (this.wobble < 0.01) this.wobble = 0;
    if (this.wobble !== this.lastWhammy) { this.lastWhammy = this.wobble; this.on.whammy(this.wobble); }
  }

  private pad(p: Gamepad, now: number): number {
    const guitar = GUITAR.test(p.id), map = guitar ? FRETS.guitar : FRETS.pad;
    let bits = 0;
    const b = (i: number) => (p.buttons[i]?.pressed || (p.buttons[i]?.value ?? 0) > 0.4 ? 1 : 0);
    for (let i = 0; i < LANES; i++) bits |= b(map[i]) << i;
    const hat = p.axes[9] ?? 0; // some adapters report the strum bar as a hat
    if (b(12) || (guitar && Math.abs(hat + 1) < 0.1)) bits |= 32;
    if (b(13) || (guitar && Math.abs(hat - 0.14) < 0.1)) bits |= 64;
    if (b(9)) bits |= 128;
    if (b(8) || (!guitar && b(3)) || (guitar && (p.axes[3] ?? 0) > 0.75)) bits |= 256;
    const w = p.axes[guitar ? 2 : 3] ?? 0, mem = this.pads.get(p.index) ?? { bits: 0, rest: w }, was = mem.bits;
    mem.bits = this.enabled ? bits : bits & ~31; // frets still held when play resumes count as pressed then
    mem.rest = Math.min(mem.rest, w); // a whammy bar rests at its lowest, wherever this model puts that
    this.pads.set(p.index, mem);
    if (this.enabled) {
      this.at = p.timestamp > now - 60 && p.timestamp <= now + 20 ? p.timestamp : now;
      for (let i = 0; i < LANES; i++) { const k = 1 << i; if (bits & k && !(was & k)) this.down(i); else if (!(bits & k) && was & k) this.up(i); }
      if (bits & 32 && !(was & 32) || bits & 64 && !(was & 64)) this.on.strum(this.at);
      if (bits & 256 && !(was & 256)) this.on.star();
    }
    if (bits & 128 && !(was & 128)) this.on.pause();
    return guitar ? Math.max(0, Math.min(1, (w - mem.rest) / 2 - 0.08)) : Math.abs(w) > 0.2 ? Math.abs(w) : 0;
  }

  dispose(): void { this.off.abort(); }
}
