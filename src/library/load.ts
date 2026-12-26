/** From a line on the setlist to something playable: audio in memory and a map of the song. */
import type { SongMap } from "../chart/types.ts";
import type { Tracks } from "../audio/player.ts";
import { audio } from "../audio/context.ts";
import { ANALYSIS_VERSION } from "../analysis/version.ts";
import { analysisRate, downmix } from "../analysis/features.ts";
import { findScore } from "../songs/lesson.ts";
import { scoreToMap, type SongScore } from "../songs/score.ts";
import { LAYERS, type LayerAudio, type Span, type Stems } from "../songs/band.ts";
import { loudness } from "../songs/levels.ts";
import { run } from "../workers/run.ts";
import type { BandJob } from "../workers/band.worker.ts";
import type { Library } from "./library.ts";
import type { Song } from "./catalog.ts";
import { maps } from "./maps.ts";
import { arrange } from "../chart/arrange.ts";

export interface Loaded { tracks: Tracks; map: SongMap }
export type Step = (label: string, done: number) => void;

const bandWorker = () => new Worker(new URL("../workers/band.worker.ts", import.meta.url), { type: "module" });
const chartWorker = () => new Worker(new URL("../workers/chart.worker.ts", import.meta.url), { type: "module" });

const recent = new Map<string, Loaded & { edit: number }>(); // the last song or two, for an instant replay

export async function load(lib: Library, song: Song, step: Step, signal?: AbortSignal): Promise<Loaded> {
  const kept = recent.get(song.id), edit = lib.edit(song.id); // now: the file may be replaced while we read it
  if (kept?.edit === edit) return kept;
  const got = song.original ? await loadHouse(song.id, step, signal) : await loadFile(lib, song, step, signal);
  recent.delete(song.id);
  recent.set(song.id, { ...got, edit });
  if (recent.size > 1) recent.delete(recent.keys().next().value!); // a song is a hundred megabytes unpacked
  return got;
}

/** A stretch of the song on its own, slowed down if asked, with every stem cut at the same places. */
export async function excerpt(tracks: Tracks, from: number, to: number, speed: number, signal?: AbortSignal): Promise<Tracks> {
  const sr = tracks.band.sampleRate, a = Math.max(0, Math.floor(from * sr)), b = Math.min(tracks.band.length, Math.ceil(to * sr));
  const cut = (x: AudioBuffer) => [0, Math.min(1, x.numberOfChannels - 1)].map((c) => x.getChannelData(c).slice(a, b));
  let chs = [...cut(tracks.band), ...(tracks.guitar ? cut(tracks.guitar) : [])];
  if (speed < 0.995) {
    const w = new Worker(new URL("../workers/stretch.worker.ts", import.meta.url), { type: "module" });
    chs = await run<Float32Array<ArrayBuffer>[]>(w, { chs, speed }, chs.map((c) => c.buffer), undefined, signal);
  }
  const pair = (i: number) => toBuffer([chs[i], chs[i + 1]], sr);
  return { band: pair(0), guitar: tracks.guitar ? pair(2) : undefined };
}

const toBuffer = (s: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>], sr: number): AudioBuffer => {
  const b = audio().createBuffer(2, s[0].length, sr);
  b.copyToChannel(s[0], 0);
  b.copyToChannel(s[1], 1);
  return b;
};

async function loadHouse(id: string, step: Step, signal?: AbortSignal): Promise<Loaded> {
  const score = findScore(id)!;
  const sr = audio().sampleRate;
  const stems = await perform(score, sr, step, signal);
  const map = scoreToMap(score);
  map.levels = loudness([stems.guitar[0], stems.band[0]], sr);
  return { tracks: { guitar: toBuffer(stems.guitar, sr), band: toBuffer(stems.band, sr) }, map };
}

/** The band plays: every layer in its own worker, a few at a time, then the master. */
export async function perform(score: SongScore, sr: number, step: Step, signal?: AbortSignal, span?: Span): Promise<Stems> {
  const crew = Math.max(2, Math.min(LAYERS.length, (navigator.hardwareConcurrency || 4) - 1));
  const layers: LayerAudio[] = [];
  const todo = LAYERS.map((l, i) => [l, i] as const).sort((a, b) => cost(b[0]) - cost(a[0]));
  let done = 0;
  step("The band is warming up", 0.02);
  await Promise.all(Array.from({ length: crew }, async () => {
    for (let j = todo.shift(); j; j = todo.shift()) {
      const job: BandJob = { kind: "layer", song: score.id, layer: j[0], sr, span };
      layers[j[1]] = await run<LayerAudio>(bandWorker(), job, [], undefined, signal);
      step("The band is warming up", 0.02 + 0.88 * (++done / LAYERS.length));
    }
  }));
  const move = layers.flatMap((l) => [...(l.guitar ?? []), ...(l.band ?? [])].map((x) => x.buffer));
  const job: BandJob = { kind: "mix", layers, sr };
  const out = await run<Stems>(bandWorker(), job, move, undefined, signal);
  step("Sound check", 1);
  return out;
}
const cost = (l: string) => ({ left: 5, right: 5, lead: 4, keys: 3, drums: 2, bass: 1 })[l] ?? 0;

async function loadFile(lib: Library, song: Song, step: Step, signal?: AbortSignal): Promise<Loaded> {
  step("Finding the record", 0.02);
  const edit = lib.edit(song.id);
  const blob = await lib.file(song.id, (p) => step("Fetching the record", 0.02 + 0.3 * p), signal);
  signal?.throwIfAborted();
  step("Unpacking the record", 0.34);
  const size = blob.size;
  let band: AudioBuffer;
  try { band = await audio().decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error("This browser cannot read that audio file. MP3, M4A, WAV and FLAC usually work."); }
  signal?.throwIfAborted();

  const kept = await maps.get(song.id).catch(() => undefined);
  if (kept?.v === ANALYSIS_VERSION && kept.size === size) { step("Ready", 1); return { tracks: { band }, map: playable(kept.map) }; }

  // Prepare the audio for analysis in slices, so the loading screen keeps moving.
  const chs = Array.from({ length: Math.min(2, band.numberOfChannels) }, (_, c) => band.getChannelData(c));
  const x = new Float32Array(band.sampleRate < 32000 ? band.length : band.length >> 1);
  for (let i = 0; i < x.length; i += 220500) {
    downmix(chs, band.sampleRate, x, i, Math.min(x.length, i + 220500));
    step("Learning the song", 0.4 + 0.06 * (i / x.length));
    await new Promise((r) => setTimeout(r));
    signal?.throwIfAborted();
  }
  const map = await run<SongMap>(chartWorker(), { x, sr: analysisRate(band.sampleRate), bpm: song.bpm }, [x.buffer], (p) => step("Learning the song", 0.46 + 0.52 * p), signal);
  if (lib.edit(song.id) === edit) void maps.put(song.id, { v: ANALYSIS_VERSION, size, map });
  step("Ready", 1);
  return { tracks: { band }, map: playable(map) };
}

/** Silence, speech or a two-second jingle leaves nothing to play. Say so, rather than open an empty stage. */
function playable(map: SongMap): SongMap {
  if (arrange(map, "expert").notes.length < 4) throw new Error("There is nothing in this file to play along to. Try a song with a clear beat.");
  return map;
}
