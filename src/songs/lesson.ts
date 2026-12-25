/** The sound check: a one-minute tune that teaches the game while you play it. */
import type { Chart, Note, SongMap } from "../chart/types.ts";
import { ORIGINALS } from "./originals.ts";
import type { SongScore } from "./score.ts";
import { barSteps, scoreToMap } from "./score.ts";

const pulse = (roots: string) => roots.split(" ").map((r) => `${r}/2 ${r} ${r} ${r} ${r} ${r} ${r} ${r}`).join(" | ");

export const SOUND_CHECK: SongScore = {
  id: "sound-check", title: "Sound Check", artist: "The House Band", bpm: 100, div: 4,
  blurb: "Three frets, one minute.",
  tone: {
    rhythm: { drive: 13, tight: 100, push: 4, cab: "vintage" }, lead: { drive: 16, tight: 120, push: 4, cab: "lead" },
    kit: { room: 0.45, roomDecay: 0.45, snareTune: 1, kickTune: 1 }, echo: 6, hall: 1.2,
  },
  beats: {
    count: { H: "X...X...X...X..." },
    lay: { K: "x.......x.......", S: "....X.......X...", H: "X...x...X...x..." },
    main: { K: "x.....x.x.......", S: "....X.......X...", H: "X.x.X.x.X.x.X.x." },
    in: { K: "x.....x.x.......", S: "....X.......X...", H: "..x.X.x.X.x.X.x.", C: "x..............." },
    fill: { K: "x.......x.......", S: "....X...X.......", H: "X.x.X...........", T: "..........112233" },
    end: { K: "X...............", C: "x..............." },
  },
  sections: [
    { name: "Count in", bars: 2, play: "gtr", gtr: "-/16", beats: "count lay" },
    { name: "Green", bars: 4, play: "gtr", gtr: "A3/8 A3 | A3 A3 | A3 A3 | A3 A3", bass: pulse("A1 A1 D2 A1"), beats: "in lay lay lay" },
    { name: "Red", bars: 4, play: "gtr", gtr: "A3/4 A3 C#4 C#4 | A3 A3 C#4 C#4 | A3 C#4 A3 C#4 | C#4 C#4 A3/8", bass: pulse("A1 A1 D2 A1"), beats: "in main main fill" },
    { name: "Yellow", bars: 4, play: "gtr", gtr: "A3/4 C#4 E4 C#4 | A3 C#4 E4 E4 | E4 C#4 A3 C#4 | E4 C#4 A3/8", bass: pulse("A1 F#1 D2 E1"), pad: "A F#m D E", beats: "in main main fill" },
    { name: "Long notes", bars: 4, play: "gtr", gtr: "A3/12~ -/4 | C#4/12~ -/4 | E4/12~ -/4 | C#4/6~ -/2 A3/6~ -/2", bass: pulse("A1 F#1 D2 E1"), pad: "A F#m D E", beats: "in main main fill" },
    { name: "Chords", bars: 4, play: "gtr", gtr: "A2p/8 D3p | A2p E3p | A2p/4 A2p D3p D3p | E3p/8 E3p", bass: pulse("A1 A1 D2 E1"), beats: "in main main fill" },
    { name: "Star notes", bars: 4, play: "gtr", gtr: "A3/4 C#4 E4/2 E4 C#4/4 | A3/4 C#4 E4/8 | A3/4 C#4 E4/2 E4 C#4/4 | E4/4 C#4 A3/8", bass: pulse("A1 F#1 D2 E1"), pad: "A F#m D E", beats: "in main main fill" },
    { name: "Victory lap", bars: 4, play: "gtr", gtr: "A2p/4 A2p D3p D3p | E3p E3p A2p A2p | A3/4 C#4 E4 C#4 | A2p/14 -/2", bass: "A1/2 A1 A1 A1 D2 D2 D2 D2 | E1 E1 E1 E1 A1 A1 A1 A1 | A1 A1 A1 A1 E1 E1 E1 E1 | A1/16", pad: "A A D A", beats: "in main main end" },
  ],
};

/** Any score the band knows. */
export const findScore = (id: string): SongScore | undefined => (id === SOUND_CHECK.id ? SOUND_CHECK : ORIGINALS.find((s) => s.id === id));

const G = 1, R = 2, Y = 4;
/** By pitch: single notes climb the first three frets, chords take two. */
const SHAPE: Record<number, number> = { 57: G, 61: R, 64: Y, 45: G | R, 50: R | Y, 52: G | Y };

export function lessonChart(map: SongMap = scoreToMap(SOUND_CHECK)): Chart {
  const at = (name: string) => map.sections.find((s) => s.name === name)!.beat;
  const long = [at("Long notes"), at("Chords")], stars = at("Star notes"), beatsPerBar = barSteps(SOUND_CHECK) / SOUND_CHECK.div;
  const notes: Note[] = map.events.map((e) => {
    const inLong = e.beat >= long[0] - 0.01 && e.beat < long[1] - 0.01, inStars = e.beat >= stars - 0.01 && e.beat < stars + 4 * beatsPerBar - 0.01;
    return { t: e.t, beat: e.beat, frets: SHAPE[Math.round(e.pitch)] ?? G, len: inLong || e.dur > 3 ? e.dur : 0, hopo: false, phrase: inStars ? Math.floor((e.beat - stars + 0.01) / (2 * beatsPerBar)) : -1 };
  });
  const span = (k: number) => { const p = notes.filter((n) => n.phrase === k); return { from: p[0].t, to: p[p.length - 1].t }; };
  return { difficulty: "easy", notes, phrases: [span(0), span(1)] };
}

/** What to say, and when. `how` is how this player plays; `keys` are the names of their first three frets. */
export function lessonWords(map: SongMap, how: "tap" | "strum" | "touch", keys: string[], strum: string): { t: number; text: string }[] {
  const t = (name: string) => map.sections.find((s) => s.name === name)!.t - 1.1;
  const [g, r, y] = keys;
  const say = {
    tap: [`Press ${g} as each green note lands in its ring`, `${r} plays red`, `${y} plays yellow. Stay on the beat`, "Long notes: press and hold until the tail runs out", "Two notes joined by a bar: press both together"],
    touch: ["Tap the green lane as each note lands in its ring", "Red is the next lane along", "Now yellow. Stay on the beat", "Long notes: hold your thumb down until the tail runs out", "Two notes joined by a bar: tap both together"],
    strum: [`Hold ${g} and hit ${strum} as each green note lands`, `Hold ${r} for red, and strum again`, `${y} for yellow. Stay on the beat`, "Long notes: strum once and keep holding the fret", "Two notes joined by a bar: hold both, strum once"],
  }[how];
  return [
    { t: -9, text: "Every fret has a ring at the bottom of the neck" },
    { t: t("Green"), text: say[0] }, { t: t("Red"), text: say[1] }, { t: t("Yellow"), text: say[2] },
    { t: t("Long notes"), text: say[3] }, { t: t("Chords"), text: say[4] },
    { t: t("Star notes"), text: "Star notes: play them all to charge your star power" },
    { t: t("Victory lap"), text: "Star power doubles every point. Play it out" },
  ];
}
