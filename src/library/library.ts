/**
 * Everything playable on this device right now, and where its audio lives:
 *   house   synthesised here
 *   folder  ./private_audio, only while running `npm run dev` on your own machine
 *   saved   kept in this browser after an import or a first stream
 *   host    your computer, paired once, streaming to this device alone
 */
import { CATALOG, GROUPS, HOUSE, HOUSE_PRINTS, MINE, printFor, type Group, type Song } from "./catalog.ts";
import { AUDIO_FILE, importId, matchFiles, norm, parseName } from "./names.ts";
import { Shelf } from "./db.ts";
import { ORIGINALS } from "../songs/originals.ts";
import { change, read, settings, write } from "../app/settings.ts";

export type Where = "house" | "folder" | "saved" | "host" | "none";
export type HostState = "none" | "checking" | "online" | "offline" | "refused";

const audio = new Shelf<Blob>("fretstorm-media", "audio");
const NAMES = "fretstorm.imports.v1"; // titles of imported songs, so they survive a reload

export class Library {
  songs: Song[] = [];
  host: HostState = settings.host ? "checking" : "none";
  private folder = new Map<string, string>();
  private remote = new Map<string, string>();
  private saved = new Set<string>();
  private readonly watchers = new Set<() => void>();
  private readonly house: Song[] = ORIGINALS.map((o) => ({ id: o.id, title: o.title, artist: o.artist, bpm: o.bpm, blurb: o.blurb, group: HOUSE.id, original: true, ...HOUSE_PRINTS[o.id] }));
  private extras = new Map<string, Song>();
  private readonly edits = new Map<string, number>();

  constructor() { this.rebuild(); }

  onChange(f: () => void): () => void { this.watchers.add(f); return () => this.watchers.delete(f); }

  async open(): Promise<void> {
    await Promise.all([this.readSaved(), this.readFolder()]);
    this.rebuild();
    void this.connect();
  }

  get groups(): Group[] { return [HOUSE, MINE, ...GROUPS].filter((g) => this.songs.some((s) => s.group === g.id)); }

  where(id: string): Where {
    if (this.house.some((s) => s.id === id)) return "house";
    if (this.folder.has(id)) return "folder";
    if (this.saved.has(id)) return "saved";
    return this.remote.has(id) ? "host" : "none";
  }

  /** Goes up whenever the file behind a song is replaced or removed, so nobody plays an old copy. */
  edit(id: string): number { return this.edits.get(id) ?? 0; }

  find(id: string): Song | undefined { return this.songs.find((s) => s.id === id); }

  // --- where songs come from -------------------------------------------------

  private async readSaved(): Promise<void> {
    this.saved = new Set(await audio.keys());
    const names = readNames();
    for (const id of this.saved) {
      if (!id.startsWith("imp:")) continue;
      const n = names[id] ?? { title: titleCase(id.slice(4).replace(/ (mp3|m4a|aac|ogg|opus|wav|flac)$/, "")), artist: "From your files" };
      this.extras.set(id, { id, ...n, group: MINE.id, print: printFor(id), heat: 0 });
    }
  }

  private async readFolder(): Promise<void> {
    if (!import.meta.env.DEV) return;
    try {
      const r = await fetch("/__private_audio_manifest", { cache: "no-store" });
      if (!r.ok) return;
      const { found, extra } = matchFiles(((await r.json()) as { files?: string[] }).files ?? [], CATALOG);
      this.folder = found;
      for (const s of extra) this.extras.set(s.id, s);
    } catch { /* not running locally */ }
  }

  /** Reach the paired computer. Safe to call again at any time. */
  async connect(): Promise<HostState> {
    const h = settings.host;
    if (!h) { this.remote.clear(); return this.setHost("none"); }
    this.setHost("checking");
    try {
      const r = await fetch(`${base(h.baseUrl)}/manifest?token=${encodeURIComponent(h.token)}`, { cache: "no-store", signal: AbortSignal.timeout(9000) });
      if (r.status === 401 || r.status === 403) return this.setHost("refused");
      if (!r.ok) return this.setHost("offline");
      const files = (((await r.json()) as { files?: unknown }).files as string[] | undefined) ?? [];
      const { found, extra } = matchFiles(files.filter((f) => typeof f === "string" && AUDIO_FILE.test(f)), CATALOG);
      this.remote = found;
      for (const s of extra) if (!this.extras.has(s.id)) this.extras.set(s.id, s);
      return this.setHost("online");
    } catch {
      return this.setHost("offline");
    }
  }

  forgetHost(): void { change({ host: null }); this.remote.clear(); this.setHost("none"); }

  private setHost(s: HostState): HostState { this.host = s; this.rebuild(); return s; }

  /** Rebuild the visible list: house songs always, the rest only if they can be played. */
  private rebuild(): void {
    const known = CATALOG.filter((s) => this.folder.has(s.id) || this.saved.has(s.id) || this.remote.has(s.id));
    const mine = [...this.extras.values()].filter((s) => this.folder.has(s.id) || this.saved.has(s.id) || this.remote.has(s.id));
    mine.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
    this.songs = [...this.house, ...mine, ...known];
    for (const w of this.watchers) w();
  }

  // --- files -----------------------------------------------------------------

  /** Add the player's own files. They are copied into this browser and go nowhere else. */
  async import(files: File[]): Promise<{ added: Song[]; refused: string[] }> {
    const ok = files.filter((f) => AUDIO_FILE.test(f.name) || f.type.startsWith("audio/"));
    const refused = files.filter((f) => !ok.includes(f)).map((f) => f.name);
    const { found, extra } = matchFiles(ok.map((f) => f.name), CATALOG);
    const names = readNames();
    const ids: string[] = [];
    for (const [id, name] of found) {
      const file = ok.find((f) => f.name === name)!;
      if (!(await audio.put(id, file))) { refused.push(name); continue; }
      this.saved.add(id);
      this.edits.set(id, this.edit(id) + 1);
      ids.push(id);
      const s = extra.find((x) => x.id === id);
      if (s) { this.extras.set(id, s); names[id] = { title: s.title, artist: s.artist }; }
    }
    write(NAMES, names);
    this.rebuild();
    return { added: ids.map((id) => this.find(id)!).filter(Boolean), refused };
  }

  async removeSaved(id: string): Promise<void> {
    await audio.remove(id);
    this.saved.delete(id);
    this.edits.set(id, this.edit(id) + 1);
    this.rebuild();
  }

  isSaved(id: string): boolean { return this.saved.has(id); }

  /** The song's audio file, wherever it is. Streams from the paired computer are kept for next time. */
  async file(id: string, progress: (p: number) => void, signal?: AbortSignal): Promise<Blob> {
    const where = this.where(id);
    if (where === "saved") {
      const b = await audio.get(id);
      if (b) return b;
      this.saved.delete(id);
    }
    if (where === "folder") return download(`/__private_audio/${encodeURIComponent(this.folder.get(id)!)}`, progress, signal);
    const h = settings.host, name = this.remote.get(id);
    if (!h || !name) throw new Error("This song is not on this device. Reconnect your computer or import the file again.");
    const b = await download(`${base(h.baseUrl)}/audio/${encodeURIComponent(name)}?token=${encodeURIComponent(h.token)}`, progress, signal)
      .catch((e: unknown) => { if (signal?.aborted) throw e; void this.connect(); throw new Error("Your computer stopped answering. Check that it is awake and online, then try again."); });
    if (await audio.put(id, b)) { this.saved.add(id); this.rebuild(); }
    return b;
  }
}

type Names = Record<string, { title: string; artist: string }>;
function readNames(): Names { try { return (JSON.parse(read(NAMES) ?? "{}") as Names | null) ?? {}; } catch { return {}; } }

const base = (u: string) => u.replace(/\/+$/, "");
const titleCase = (s: string) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

async function download(url: string, progress: (p: number) => void, signal?: AbortSignal): Promise<Blob> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`The song could not be fetched (${r.status}).`);
  const total = Number(r.headers.get("Content-Length")) || 0, type = r.headers.get("Content-Type") ?? "audio/mpeg";
  if (!r.body || !total) return r.blob();
  const reader = r.body.getReader(), parts: Uint8Array<ArrayBuffer>[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value as Uint8Array<ArrayBuffer>);
    got += value.length;
    progress(got / total);
  }
  if (got < total) throw new Error("The download was cut short.");
  return new Blob(parts, { type });
}

/** Pairing arrives as #connect=<address>~<token>. Take it out of the address bar at once: it is a key. */
export function takePairing(): boolean {
  const m = /[#&]connect=([^&]+)/.exec(location.hash);
  if (!m) return false;
  history.replaceState(null, "", location.pathname + location.search);
  return pair(m[1]);
}

/** Accepts a whole pairing link or just its code. */
export function pair(text: string): boolean {
  const m = /(?:connect=)?([^#&=\s]+)~([^#&=\s]+)\s*$/.exec(text.trim());
  if (!m) return false;
  try {
    const baseUrl = decodeURIComponent(m[1]), token = decodeURIComponent(m[2]);
    const u = new URL(baseUrl);
    if (!/^https?:$/.test(u.protocol) || !token) return false;
    change({ host: { baseUrl: base(baseUrl), token } });
    return true;
  } catch { return false; }
}

export function matches(s: Song, query: string): boolean {
  const hay = norm(`${s.artist} ${s.title}`);
  return norm(query).split(" ").every((w) => hay.includes(w));
}
export { importId, parseName };
