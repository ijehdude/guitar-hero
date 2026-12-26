/** Arrow keys and controllers move between things on screen by where they are, not by their order in the page. */
import { goBack } from "./dialog.ts";

const FOCUS = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex="0"]';

export function move(dx: number, dy: number): boolean {
  if (document.querySelector(".curtain")) return false;
  const root = [...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1) ?? document.querySelector<HTMLElement>("[data-front]") ?? document.body;
  const from = document.activeElement instanceof HTMLElement && root.contains(document.activeElement) && document.activeElement !== root ? document.activeElement : null;
  const all = [...root.querySelectorAll<HTMLElement>(FOCUS)].filter((e) => e !== from && e.offsetParent !== null && !e.closest("[inert]"));
  if (!all.length) return false;
  if (!from) { (root.querySelector<HTMLElement>("[data-first]") ?? all.find((e) => e.closest(".panel-body")) ?? all[0]).focus(); return true; }
  const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null, cost = Infinity;
  for (const e of all) {
    const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const along = dx ? (dx > 0 ? b.left - a.right : a.left - b.right) : dy > 0 ? b.top - a.bottom : a.top - b.bottom;
    if (along < -Math.min(12, (dx ? b.width : b.height) / 2)) continue;
    const overlap = dx ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const off = overlap > 0 ? 0 : -overlap;
    const c = Math.max(0, along) + off * 3 + Math.abs(dx ? by - ay : bx - ax) * 0.25;
    if (c < cost) { cost = c; best = e; }
  }
  best?.focus();
  best?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  return best !== null;
}

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Menus only: `active` is false while a song is being played instead. */
export function steer(active: () => boolean): void {
  window.addEventListener("keydown", (e) => {
    if (!active() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    // An open panel deals with Escape itself.
    if (e.key === "Escape") { if (!e.repeat && !document.querySelector("dialog[open]") && goBack()) e.preventDefault(); return; }
    const t = e.target as HTMLElement;
    if (t instanceof HTMLInputElement && (t.type === "range" ? e.key === "ArrowLeft" || e.key === "ArrowRight" : e.key !== "ArrowDown")) return;
    if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === "radio")) return;
    const d = ARROWS[e.key];
    if (d && move(...d)) e.preventDefault();
  });
  let was = 0, again = 0;
  const poll = (now: number) => {
    requestAnimationFrame(poll);
    if (document.hidden) return;
    let bits = 0;
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const b = (i: number) => p.buttons[i]?.pressed, x = p.axes[0] ?? 0, y = p.axes[1] ?? 0;
      if (b(12) || y < -0.6) bits |= 1; if (b(13) || y > 0.6) bits |= 2; if (b(14) || x < -0.6) bits |= 4; if (b(15) || x > 0.6) bits |= 8;
      if (b(0)) bits |= 16; if (b(1)) bits |= 32;
    }
    if (!active()) { was = bits; return; } // a fret held as the song stops is not a choice
    const fresh = bits & ~was, held = bits & 15 && now > again;
    if (fresh & 15 || held) {
      const m = fresh & 15 || bits & 15;
      move(m & 8 ? 1 : m & 4 ? -1 : 0, m & 12 ? 0 : m & 2 ? 1 : -1);
      again = now + (fresh ? 380 : 120);
    }
    if (fresh & 16) (document.activeElement as HTMLElement | null)?.click();
    if (fresh & 32) goBack();
    was = bits;
  };
  if ("getGamepads" in navigator) requestAnimationFrame(poll);
}
