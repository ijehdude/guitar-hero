/** Player preferences. Keeps the storage key and shape of the first version, so paired phones stay paired. */
import type { Difficulty } from "../chart/types.ts";
import { DIFFICULTIES } from "../chart/types.ts";
import type { Style } from "../game/judge.ts";

export interface Bindings {
  frets: [string, string, string, string, string];
  strumDown: string;
  strumUp: string;
  star: string;
  whammy: string;
  pause: string;
}

export interface Settings {
  /** what comes out of the keys: press to play, or hold and strum */
  keys: Style;
  difficulty: Difficulty;
  volume: number; // 0..1
  /** seconds a note takes from the horizon to the strings */
  travel: number;
  /** ms the player hears the music later than the browser believes */
  audioMs: number;
  /** ms the picture trails the sound */
  videoMs: number;
  forgiving: boolean;
  autoStar: boolean;
  noFail: boolean;
  shapes: boolean; // a different mark on every fret, for colour-blind players
  lefty: boolean;
  shake: boolean;
  calm: boolean; // lights that glow steadily, for anyone who cannot have them flash
  haptics: boolean;
  hitSound: number; // 0..1
  quality: "auto" | "high" | "low";
  bindings: Bindings;
  welcomed: boolean;
  host: { baseUrl: string; token: string } | null;
}

const KEY = "fretstorm.settings.v1";
export const BINDINGS: Bindings = {
  frets: ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"],
  strumDown: "ArrowDown", strumUp: "ArrowUp", star: "Space", whammy: "ShiftLeft", pause: "Escape",
};
/** The device asks for less movement. That is where the stage starts too, until the player says otherwise. */
const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const DEFAULTS: Settings = {
  keys: "tap", difficulty: "medium", volume: 0.85, travel: 1.15, audioMs: 0, videoMs: 0, forgiving: false, autoStar: true, noFail: false,
  shapes: false, lefty: false, shake: !still, calm: still, haptics: true, hitSound: 0, quality: "auto", bindings: BINDINGS, welcomed: false, host: null,
};

const clamp = (x: unknown, lo: number, hi: number, or: number) => (typeof x === "number" && Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : or);
const bool = (x: unknown, or: boolean) => (typeof x === "boolean" ? x : or);
const code = (x: unknown, or: string) => (typeof x === "string" && x ? x : or);

/** Reads either version's settings and never trusts what it finds. */
export function parseSettings(raw: string | null): Settings {
  let o: Record<string, unknown> = {};
  try { o = (JSON.parse(raw ?? "{}") as Record<string, unknown>) ?? {}; } catch { /* start fresh */ }
  if (typeof o !== "object") o = {};
  const d = DEFAULTS;
  const b = (o.bindings ?? {}) as Record<string, unknown>;
  const frets = Array.isArray(b.frets) && b.frets.length === 5 && b.frets.every((f) => typeof f === "string") ? (b.frets as Bindings["frets"]) : BINDINGS.frets;
  const taken = [...frets, code(b.strumDown, BINDINGS.strumDown), code(b.strumUp, BINDINGS.strumUp), code(b.star ?? b.overdrive, BINDINGS.star)];
  const pause = taken.includes(code(b.pause, BINDINGS.pause)) ? BINDINGS.pause : code(b.pause, BINDINGS.pause);
  taken.push(pause);
  // The first version had no key for bending, and may have given ours to a fret.
  const whammy = [code(b.whammy, BINDINGS.whammy), "ShiftRight", ..."ZXCVBNMP".split("").map((k) => `Key${k}`)].find((k) => !taken.includes(k))!;
  const h = (o.host ?? o.libraryHost) as { baseUrl?: unknown; token?: unknown } | undefined;
  return {
    keys: o.keys === "strum" ? "strum" : "tap",
    difficulty: DIFFICULTIES.includes(o.difficulty as Difficulty) ? (o.difficulty as Difficulty) : d.difficulty,
    volume: clamp(o.volume ?? o.masterVolume, 0, 1, d.volume),
    travel: clamp(o.travel ?? o.noteTravelSec, 0.55, 2.2, d.travel),
    // The first version's offsets also covered speaker delay, which is now measured, so they start over.
    audioMs: clamp(o.audioMs, -150, 400, 0),
    videoMs: clamp(o.videoMs, -100, 200, 0),
    forgiving: bool(o.forgiving ?? o.hitAssist, d.forgiving),
    autoStar: bool(o.autoStar, d.autoStar),
    noFail: bool(o.noFail, d.noFail),
    shapes: bool(o.shapes ?? o.colorblind, d.shapes),
    lefty: bool(o.lefty, d.lefty),
    shake: bool(o.shake ?? o.screenShake, d.shake),
    calm: bool(o.calm, d.calm),
    haptics: bool(o.haptics, d.haptics),
    hitSound: clamp(o.hitSound ?? (o.hitSfx === true ? 0.5 : 0), 0, 1, 0),
    quality: o.quality === "high" || o.quality === "low" ? o.quality : "auto",
    bindings: {
      frets, strumDown: code(b.strumDown, BINDINGS.strumDown), strumUp: code(b.strumUp, BINDINGS.strumUp),
      star: code(b.star ?? b.overdrive, BINDINGS.star), whammy, pause,
    },
    welcomed: bool(o.welcomed, false),
    host: h && typeof h.baseUrl === "string" && typeof h.token === "string" && h.baseUrl && h.token ? { baseUrl: h.baseUrl, token: h.token } : null,
  };
}

export const settings: Settings = parseSettings(typeof localStorage === "undefined" ? null : read(KEY));
const watchers = new Set<() => void>();

export function change(patch: Partial<Settings>): void {
  Object.assign(settings, patch);
  write(KEY, settings);
  for (const w of watchers) w();
}
export function onChange(f: () => void): () => void { watchers.add(f); return () => watchers.delete(f); }

/** Two tabs, one set of settings. Take over what the other one changed, or this one would write its old copy back. */
if (typeof window !== "undefined") window.addEventListener("storage", (e) => { if (e.key === KEY) { Object.assign(settings, parseSettings(e.newValue)); for (const w of watchers) w(); } });

export function read(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } }
export function write(key: string, v: unknown): void { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or blocked */ } }
