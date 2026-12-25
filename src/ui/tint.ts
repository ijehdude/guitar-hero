/** Turning print inks into screen colours with enough contrast to read. */
import type { Print } from "../library/catalog.ts";

type RGB = [number, number, number];
const parse = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hexOf = (c: RGB): string => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const lum = (c: RGB): number => { const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string): number => { const x = lum(parse(a)), y = lum(parse(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i] - v) * k) as RGB;

/** `c`, darkened just enough to carry text in `on`. */
export function deepen(c: string, on: string, want: number): string {
  for (let k = 0; k <= 1; k += 0.04) { const m = hexOf(mix(parse(c), [14, 10, 8], k)); if (contrast(m, on) >= want) return m; }
  return "#0e0a08";
}

/** The page a song lives on: its darker ink as the wall, its paper as the light. */
export function palette(p: Print): { deep: string; paper: string; accent: string; ink: string } {
  const [a, b] = p.inks, first = contrast(a, p.paper) >= contrast(b, p.paper) - 1.2 ? a : b, other = first === a ? b : a;
  const deep = deepen(first, p.paper, 7);
  let accent = other;
  for (let k = 0; k <= 1 && contrast(accent, deep) < 3.2; k += 0.08) accent = hexOf(mix(parse(other), parse(p.paper), k));
  return { deep, paper: p.paper, accent, ink: deepen(first, p.paper, 4.6) };
}
export function dress(e: HTMLElement, p: Print): void {
  const c = palette(p);
  for (const [k, v] of Object.entries(c)) e.style.setProperty(`--${k}`, v);
}
