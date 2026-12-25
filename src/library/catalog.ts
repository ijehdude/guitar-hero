/**
 * The setlist: what each song is called, how it is printed, and how fast it goes.
 * Metadata only. Recordings are never part of the app; they come from the player's
 * own files, and the house songs are synthesised on the device.
 */
export type Motif =
  | "crown" | "road" | "beacon" | "lamp" | "arches" | "flames" | "wings" | "rings" | "ridges" | "moon" | "rain"
  | "staves" | "petals" | "sunburst" | "scales" | "bars" | "leaves" | "eye" | "wheel" | "smoke" | "check" | "bolts" | "split" | "stars";

export interface Print { paper: string; inks: [string, string]; motif: Motif }

export interface Song {
  id: string;
  title: string;
  artist: string;
  group: string;
  print: Print;
  /** published tempo, which settles half-time and double-time readings */
  bpm?: number;
  /** 1 to 5: how busy the guitar is, for the dots on the setlist */
  heat: number;
  blurb?: string;
  original?: boolean;
}

export interface Group { id: string; label: string }

export const HOUSE: Group = { id: "house", label: "House songs" };
export const GROUPS: Group[] = [
  { id: "signature", label: "Signature solos" },
  { id: "classic", label: "Classic rock" },
  { id: "crowd", label: "Crowd-pleasers" },
  { id: "linkin-park", label: "Linkin Park" },
  { id: "electronic", label: "Electronic" },
];
export const MINE: Group = { id: "imports", label: "My songs" };

const p = (paper: string, a: string, b: string, motif: Motif): Print => ({ paper, inks: [a, b], motif });

export const HOUSE_PRINTS: Record<string, { print: Print; heat: number }> = {
  "paper-crowns": { print: p("#f2e8d5", "#e2432a", "#1f5f9e", "crown"), heat: 2 },
  "black-ice-driver": { print: p("#dde6e6", "#14384a", "#ee9f1b", "road"), heat: 3 },
  "signal-fires": { print: p("#f5e4c9", "#1d4f57", "#ee5427", "beacon"), heat: 2 },
  "slow-burn-avenue": { print: p("#f0e2cf", "#7d2130", "#dd9238", "lamp"), heat: 1 },
  "cathedral-of-rust": { print: p("#e8dfcd", "#ad3f1d", "#2b5a50", "arches"), heat: 5 },
};

type Row = [id: string, title: string, artist: string, bpm: number, heat: number, paper: string, a: string, b: string, motif: Motif];
const rows = (group: string, list: Row[]): Song[] =>
  list.map(([id, title, artist, bpm, heat, paper, a, b, motif]) => ({ id, title, artist, bpm, heat, group, print: p(paper, a, b, motif) }));

export const CATALOG: Song[] = [
  ...rows("signature", [
    ["ttfaf", "Through the Fire and Flames", "DragonForce", 200, 5, "#f6e0b4", "#d32a1c", "#243650", "flames"],
    ["free-bird", "Free Bird", "Lynyrd Skynyrd", 118, 4, "#f3ead8", "#2c6e8e", "#da7f29", "wings"],
    ["one", "One", "Metallica", 108, 4, "#e9e4d8", "#1d1d20", "#b5291f", "rings"],
    ["cliffs-of-dover", "Cliffs of Dover", "Eric Johnson", 95, 5, "#edf0e5", "#25766f", "#df9c2c", "ridges"],
    ["bark-at-the-moon", "Bark at the Moon", "Ozzy Osbourne", 148, 4, "#dfe4ea", "#1c2c50", "#e2b02c", "moon"],
    ["raining-blood", "Raining Blood", "Slayer", 172, 5, "#eadfce", "#a5121b", "#1b1717", "rain"],
    ["canon-rock", "Canon Rock", "Sungha Jung", 100, 4, "#f2ead9", "#8c5626", "#1d4c5c", "staves"],
  ]),
  ...rows("classic", [
    ["sweet-child-o-mine", "Sweet Child O' Mine", "Guns N' Roses", 125, 3, "#f7e6d4", "#d33a49", "#2c7a4c", "petals"],
    ["slow-ride", "Slow Ride", "Foghat", 115, 2, "#f6e3bf", "#c8561c", "#3a2a1f", "road"],
    ["paint-it-black", "Paint It Black", "The Rolling Stones", 159, 3, "#efe9dd", "#151313", "#c1263a", "check"],
    ["carry-on-wayward-son", "Carry On Wayward Son", "Kansas", 127, 3, "#f4e6c8", "#b4522a", "#294a3d", "sunburst"],
    ["more-than-a-feeling", "More Than a Feeling", "Boston", 109, 2, "#e8eef0", "#1d6ca1", "#ee8623", "stars"],
    ["barracuda", "Barracuda", "Heart", 137, 4, "#e3ece6", "#0f6868", "#e64f2f", "scales"],
    ["schools-out", "School's Out", "Alice Cooper", 134, 2, "#f7e9b8", "#1f3d30", "#d64329", "bars"],
  ]),
  ...rows("crowd", [
    ["welcome-to-the-jungle", "Welcome to the Jungle", "Guns N' Roses", 124, 3, "#eee9cf", "#1f6939", "#de522a", "leaves"],
    ["cult-of-personality", "Cult of Personality", "Living Colour", 90, 3, "#f1e7d6", "#c1311f", "#1d3d5b", "eye"],
    ["mississippi-queen", "Mississippi Queen", "Mountain", 137, 2, "#f0e2c6", "#6d401e", "#2c6d73", "wheel"],
    ["smoke-on-the-water", "Smoke on the Water", "Deep Purple", 114, 1, "#e7ecee", "#364a5d", "#e06038", "smoke"],
    ["killer-queen", "Killer Queen", "Queen", 117, 2, "#f6e8ea", "#a51f4b", "#b4862c", "crown"],
    ["reptilia", "Reptilia", "The Strokes", 158, 3, "#e9eedb", "#3b772d", "#1d1d1b", "scales"],
    ["when-you-were-young", "When You Were Young", "The Killers", 130, 2, "#f5e1c4", "#d2612a", "#384f6a", "sunburst"],
    ["even-flow", "Even Flow", "Pearl Jam", 105, 3, "#ece8da", "#395d7b", "#c7562b", "smoke"],
    ["hit-me-with-your-best-shot", "Hit Me with Your Best Shot", "Pat Benatar", 127, 1, "#f7ead8", "#d42a3a", "#1d3657", "rings"],
  ]),
  ...rows("linkin-park", [
    ["lp-faint", "Faint", "Linkin Park", 135, 3, "#e8e8e4", "#c3221f", "#232b31", "bolts"],
    ["lp-in-the-end", "In the End", "Linkin Park", 105, 2, "#e6e2d6", "#7d2c21", "#384a50", "wheel"],
    ["lp-new-divide", "New Divide", "Linkin Park", 118, 2, "#dfe6e8", "#22597f", "#d3692a", "split"],
    ["lp-numb", "Numb", "Linkin Park", 110, 2, "#e2e7ea", "#2b496d", "#c84f3c", "rain"],
    ["lp-somewhere-i-belong", "Somewhere I Belong", "Linkin Park", 81, 2, "#ebe5d8", "#4a5d39", "#b6472a", "ridges"],
    ["lp-what-ive-done", "What I've Done", "Linkin Park", 120, 2, "#f0e3cc", "#a14b22", "#264653", "split"],
  ]),
  ...rows("electronic", [
    ["avicii-levels", "Levels", "Avicii", 126, 3, "#f3efe4", "#12909f", "#ed5a39", "bars"],
    ["avicii-the-nights", "The Nights", "Avicii", 126, 2, "#e4e8f0", "#1f315e", "#f0a139", "moon"],
    ["avicii-waiting-for-love", "Waiting for Love", "Avicii", 128, 2, "#f8e7dd", "#de475a", "#274b6b", "petals"],
    ["avicii-wake-me-up", "Wake Me Up", "Avicii", 124, 3, "#fcefcf", "#ee812a", "#2b5d79", "sunburst"],
  ]),
];

const MOTIFS: Motif[] = ["sunburst", "rings", "ridges", "bolts", "check", "eye", "petals", "wheel", "smoke", "bars", "scales", "stars", "split", "moon"];
const STOCK: [string, string, string][] = [
  ["#f3ead8", "#c8402b", "#23495c"], ["#e8eee6", "#1f6e5d", "#e2762c"], ["#f6e3c3", "#b93a2a", "#2f3b2f"], ["#e6ebf0", "#28527a", "#e39a2d"],
  ["#f5e6dc", "#a32c4a", "#2a5a63"], ["#eee8d4", "#6b7a1f", "#b8432a"], ["#e9e4da", "#26262a", "#d25a26"], ["#f7ecc9", "#d87a1d", "#274b5e"],
];

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** An imported song gets its own print, always the same one. */
export function printFor(id: string): Print {
  const h = hash(id), [paper, a, b] = STOCK[h % STOCK.length];
  return p(paper, a, b, MOTIFS[(h >>> 8) % MOTIFS.length]);
}
