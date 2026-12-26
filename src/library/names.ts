/** Matching audio files to songs by name. Pure, so the rules can be tested. */
import type { Song } from "./catalog.ts";
import { MINE, hash, printFor } from "./catalog.ts";

export const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|opus|wav|flac)$/i;

export const norm = (s: string): string =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
/** For searching: letters of every script, without accents or case. */
export const fold = (s: string): string => s.toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/**
 * Imported songs were keyed by their Latin letters by the first version; keep it so their cached audio is still found.
 * Names in other scripts have none, and would all share one key, so those get a stamp of the whole name.
 */
export const importId = (file: string): string => {
  const plain = file.toLowerCase().normalize("NFKD"), latin = plain.replace(/[^a-z0-9]+/g, " ").trim();
  const lost = /[^\P{L}\p{Script=Latin}]|[^\P{N}0-9]/u.test(plain) || !norm(plain.replace(/\.[^.]+$/, ""));
  return `imp:${lost ? `${hash(plain).toString(36)} ` : ""}${latin}`;
};

const words = (s: string): Set<string> => new Set(norm(s).split(" ").filter(Boolean));

export function parseName(file: string): { artist: string; title: string } {
  const base = file.replace(/\.[^.]+$/, "");
  const sep = /\s-\s|_\s/.exec(base); // "Artist - Title", or "Artist_ Title" where a colon was not allowed
  if (!sep) return { artist: "", title: base.trim() };
  return { artist: base.slice(0, sep.index).trim(), title: base.slice(sep.index + sep[0].length).trim() };
}

/** A song of the player's own, named after its file. */
export function ownSong(file: string): Song {
  const id = importId(file), { artist, title } = parseName(file);
  return { id, title: title || file, artist: artist || "From your files", group: MINE.id, print: printFor(id), heat: 0 };
}

/** Give each file at most one song and each song at most one file, best match first. */
export function matchFiles(files: string[], songs: readonly Song[]): { found: Map<string, string>; extra: Song[] } {
  const wanted = songs.map((s) => ({ id: s.id, words: words(`${s.artist} ${s.title}`) }));
  const pairs: { file: string; id: string; cover: number; spare: number }[] = [];
  for (const file of files) {
    const have = words(file.replace(/\.[^.]+$/, ""));
    for (const w of wanted) {
      let hit = 0;
      for (const x of w.words) if (have.has(x)) hit++;
      const cover = hit / Math.max(1, w.words.size);
      if (cover >= 0.7) pairs.push({ file, id: w.id, cover, spare: have.size - hit });
    }
  }
  pairs.sort((a, b) => b.cover - a.cover || a.spare - b.spare);
  const found = new Map<string, string>(); // song id -> file
  const used = new Set<string>();
  for (const { file, id } of pairs) if (!found.has(id) && !used.has(file)) { found.set(id, file); used.add(file); }
  const extra: Song[] = [];
  for (const file of files) {
    if (used.has(file)) continue;
    const own = ownSong(file);
    if (found.has(own.id)) continue; // the same name again, give or take a comma
    extra.push(own);
    found.set(own.id, file);
  }
  return { found, extra };
}
