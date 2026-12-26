/** A few lines in place of a framework. */
type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: (Child | Child[])[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "style") for (const [p, x] of Object.entries(v as Record<string, string>)) e.style.setProperty(p, x);
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") e.className = v as string;
    else if (k in e && !k.includes("-") && k !== "list" && k !== "form") (e as unknown as Props)[k] = v;
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  add(e, ...kids);
  return e;
}
export function add(e: Element, ...kids: (Child | Child[])[]): void {
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k instanceof Node ? k : String(k));
}

const PATHS = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  laptop: '<path d="M5 5h14v10H5zM2.5 19h19"/>',
  sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  back: '<path d="M14.5 5 7.5 12l7 7"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  share: '<path d="M12 15V4M8 7.5 12 3.5l4 4M5 12v8h14v-8"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
} as const;
export type Icon = keyof typeof PATHS;
export function icon(name: Icon): SVGSVGElement {
  const t = document.createElement("template");
  t.innerHTML = `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

const STAR = "M12 2.6l2.9 6.2 6.7.9-4.9 4.7 1.2 6.8L12 17.9l-5.9 3.3 1.2-6.8L2.4 9.7l6.7-.9z";
/** Five stars, filled up to `n` (fractions show progress). */
export function starRow(n: number, full = false, label = true): HTMLElement {
  const e = h("span", { class: "stars" + (full ? " full" : "") });
  if (label) { e.setAttribute("role", "img"); e.setAttribute("aria-label", `${Math.floor(n)} of 5 stars${full ? ", full combo" : ""}`); }
  e.innerHTML = Array.from({ length: 5 }, (_, i) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="off" d="${STAR}"/><path class="on" d="${STAR}" style="clip-path:inset(0 ${100 - Math.max(0, Math.min(1, n - i)) * 100}% 0 0)"/></svg>`).join("");
  return e;
}

export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const count = (n: number): string => Math.round(n).toLocaleString("en-US");
export const isTouch = (): boolean => matchMedia("(hover: none) and (pointer: coarse)").matches;
export const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Swap parts of the page with a shared-element transition where the browser has one. */
export function morph(change: () => void): void {
  const d = document as Document & { startViewTransition?: (f: () => void) => { finished: Promise<void>; ready: Promise<void> } };
  if (!d.startViewTransition || calm() || document.hidden) { change(); return; }
  const t = d.startViewTransition(change);
  t.ready.catch(() => {}); t.finished.catch(() => {});
}

let toastBox: HTMLElement | null = null;
/** Passing remarks belong to the screen they were made on. Those with a button stay, so that Undo is still there. */
export function hush(): void { for (const t of [...(toastBox?.children ?? [])]) if (!t.querySelector("button")) t.remove(); }
/** `act` adds a button, such as Undo. */
export function toast(text: string, ms = 4200, act?: [label: string, f: () => void]): void {
  toastBox ??= h("div", { class: "toasts", role: "status" });
  // An open panel covers everything that is not inside it.
  const front = [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
  if (toastBox.parentElement !== front) front.append(toastBox);
  const go = () => { t.classList.add("gone"); setTimeout(() => t.remove(), 300); };
  const t: HTMLElement = h("div", { class: "toast" }, h("span", null, text), act && h("button", { type: "button", onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; act[1](); go(); } }, act[0])); // once is enough
  toastBox.append(t);
  setTimeout(go, ms);
}
