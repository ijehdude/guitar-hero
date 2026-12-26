/**
 * Prints a gig poster: art, title and small type all go through the same two inks.
 * Titles are set like wood type, every line squeezed or stretched to the full measure.
 */
import type { Print } from "../library/catalog.ts";
import { hash } from "../library/catalog.ts";
import { plates, print } from "./motifs.ts";

export const FACE = '"Archivo Variable"';
const WIDTHS = ["extra-condensed", "condensed", "semi-condensed", "normal", "semi-expanded", "expanded"] as const;
const CAP = 0.686; // cap height of the face, per em

type Ctx = CanvasRenderingContext2D;
export interface Billing { id: string; title: string; artist: string; print: Print }

/** `rise` is ink above the height of the capitals, as in \u00DC; `drop` is ink below the baseline, as in Q. */
interface Line { text: string; font: string; size: number; cap: number; rise: number; drop: number; left: number; width: number }

const measure = (() => {
  let c: Ctx | null = null;
  const seen = new Map<string, { left: number; width: number; rise: number; drop: number }>();
  return (text: string, wide: string) => {
    const k = wide + text;
    let m = seen.get(k);
    if (!m) {
      c ??= document.createElement("canvas").getContext("2d")!;
      c.font = `900 ${wide} 200px ${FACE}`;
      const t = c.measureText(text);
      m = { left: t.actualBoundingBoxLeft / 200, width: (t.actualBoundingBoxLeft + t.actualBoundingBoxRight) / 200, rise: Math.max(0, t.actualBoundingBoxAscent / 200 - CAP), drop: Math.max(0, t.actualBoundingBoxDescent / 200) };
      if (document.fonts.check(`900 20px ${FACE}`)) seen.set(k, m);
    }
    return m;
  };
})();

/** One line of type filling `measureW`, in whichever width of the face comes closest to the wanted height. */
function set(text: string, measureW: number, cap: number): Line {
  let best: Line | null = null, off = Infinity;
  for (const wide of WIDTHS) {
    const m = measure(text, wide), size = measureW / m.width, e = Math.abs(Math.log((size * CAP) / cap));
    if (e < off) { off = e; best = { text, font: `900 ${wide} `, size, cap: size * CAP, rise: m.rise * size, drop: m.drop * size, left: m.left * size, width: measureW }; }
  }
  return best!;
}

/** Baselines from the top of the block, and how tall it all is. Lines sit a gap apart, or further where their ink would meet. */
function stack(lines: Line[], gap: number): { base: number[]; tall: number } {
  let y = 0;
  const base = lines.map((l, i) => { const over = i ? Math.max(gap, lines[i - 1].drop + l.rise + gap * 0.4) : Math.max(0, l.rise - gap * 0.5); return (y += over + l.cap); });
  return { base, tall: y + Math.max(0, lines.at(-1)!.drop - gap) };
}

/** Break a title into the lines that best fill a block. */
export function setTitle(title: string, w: number, h: number): Line[] {
  const words = title.toUpperCase().split(/\s+/);
  let best: Line[] = [], cost = Infinity;
  const n = words.length;
  for (let cut = 0; cut < 1 << Math.min(n - 1, 9); cut++) {
    const rows: string[] = [words[0]];
    for (let i = 1; i < n; i++) if (cut >> (i - 1) & 1) rows.push(words[i]); else rows[rows.length - 1] += " " + words[i];
    if (rows.length > 5) continue;
    const gap = h * 0.045, lines = rows.map((r) => set(r, w, (h - gap * (rows.length - 1)) / rows.length));
    const { tall } = stack(lines, gap);
    const caps = lines.map((l) => l.cap), spread = Math.max(...caps) / Math.min(...caps);
    const c = Math.abs(Math.log(tall / h)) * (tall > h ? 3 : 1) + 0.16 * Math.log(spread) + 0.03 * rows.length;
    if (c < cost) { cost = c; best = lines; }
  }
  return best;
}

function drawLines(c: Ctx, lines: Line[], x: number, y: number, h: number, colour: string): void {
  const { base, tall } = stack(lines, h * 0.045);
  const k = Math.min(1, h / tall); // too tall even at its narrowest: set smaller, flush left
  c.fillStyle = colour;
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  const top = y + (h - tall * k) / 2;
  lines.forEach((l, i) => {
    c.font = `${l.font}${l.size * k}px ${FACE}`;
    c.fillText(l.text, x + l.left * k, top + base[i] * k);
  });
}

const small = (c: Ctx, text: string, x: number, y: number, cap: number, maxW: number, align: CanvasTextAlign): number => {
  let size = cap / CAP;
  c.textAlign = align;
  c.textBaseline = "alphabetic";
  for (const wide of ["semi-expanded", "normal", "condensed", "extra-condensed"]) {
    c.font = `800 ${wide} ${size}px ${FACE}`;
    if (c.measureText(text).width <= maxW) break;
  }
  const w = c.measureText(text).width;
  if (w > maxW) { size *= maxW / w; c.font = `800 extra-condensed ${size}px ${FACE}`; }
  c.fillText(text, x, y);
  return Math.min(w, maxW);
};

/** Draw a poster at device pixels. `note` is the small print, such as the tempo. */
export function poster(out: HTMLCanvasElement, song: Billing, w: number, h: number, note = ""): void {
  const seed = hash(song.id), look = seed % 3, m = Math.round(w * 0.06), iw = w - m * 2;
  const block = document.createElement("canvas"), blockB = document.createElement("canvas");
  for (const c of [block, blockB]) { c.width = w; c.height = h; }
  const a = block.getContext("2d", { willReadFrequently: true })!, b = blockB.getContext("2d", { willReadFrequently: true })!;
  a.fillStyle = b.fillStyle = "#000";
  a.fillRect(0, 0, w, h); b.fillRect(0, 0, w, h);

  const strip = h * 0.024, titleH = Math.round(h * (look === 2 ? 0.27 : 0.29));
  const top = m, bottom = h - m;
  const art = (y: number, ah: number, focus = 0.5, reach = 0.47) => {
    const p = plates(song.print.motif, iw, Math.round(ah), seed, focus, reach);
    a.drawImage(p.a, m, y); b.drawImage(p.b, m, y);
  };
  const byline = (y: number, c: Ctx) => {
    c.fillStyle = "#fff";
    const right = note ? small(c, note, w - m, y, strip, iw * 0.4, "right") : 0;
    small(c, song.artist, m, y, strip, iw - right - w * 0.04, "left");
  };

  if (look === 0) { // art above, title below
    const ty = bottom - titleH;
    byline(top + strip, a);
    art(top + strip * 2.3, ty - strip * 1.6 - (top + strip * 2.3));
    drawLines(a, setTitle(song.title, iw, titleH), m, ty, titleH, "#fff");
  } else if (look === 1) { // title above, art below
    drawLines(a, setTitle(song.title, iw, titleH), m, top, titleH, "#fff");
    const y = top + titleH + strip * 1.6;
    art(y, bottom - strip * 2.1 - y);
    byline(bottom, a);
  } else { // art edge to edge, title reversed out of a solid block
    art(top, bottom - top, 0.36, 0.44);
    const pad = w * 0.045, bh = titleH + pad * 2 + strip * 2.2, y = bottom - bh;
    a.fillStyle = "#fff"; a.fillRect(m, y, iw, bh);
    b.fillStyle = "#000"; b.fillRect(m, y, iw, bh);
    drawLines(a, setTitle(song.title, iw - pad * 2, titleH), m + pad, y + pad, titleH, "#000");
    a.fillStyle = "#000";
    const by = bottom - pad;
    const right = note ? small(a, note, w - m - pad, by, strip, iw * 0.4, "right") : 0;
    small(a, song.artist, m + pad, by, strip, iw - pad * 2 - right - w * 0.04, "left");
  }
  print(out, { a: block, b: blockB }, song.print.paper, song.print.inks, seed, Math.max(3.4, w / 130));
}

export const typeReady = (): Promise<unknown> => document.fonts.load(`900 40px ${FACE}`, "FRETSTORM");
