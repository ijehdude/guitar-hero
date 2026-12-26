/** Modal panels, and one place that decides what "back" means: Escape, the browser's back gesture, or a controller's B. */
import { h, icon } from "./dom.ts";
import { play } from "../audio/sfx.ts";

const stack: (() => void)[] = [];
let guarded = false;
/** One spare history entry is enough: the browser's back uses it up, and we put it back while there is somewhere to return to. */
function guard(): void { if (!guarded) { history.pushState({ fretstorm: true }, ""); guarded = true; } }

/** Register a way back. Returns a function to call when that place is left some other way. */
export function onBack(f: () => void): () => void {
  stack.push(f);
  guard();
  return () => { const i = stack.lastIndexOf(f); if (i >= 0) stack.splice(i, 1); };
}
export function goBack(): boolean { const f = stack.pop(); f?.(); return !!f; }
window.addEventListener("popstate", () => {
  if (/[#&]connect=/.test(location.hash)) return; // a pairing link opened in this tab, not a way back
  guarded = false;
  if (!stack.length) { history.back(); return; } // nothing open: let them leave
  goBack();
  if (stack.length) guard();
});

export interface Panel { close(): void; readonly body: HTMLElement; readonly el: HTMLDialogElement }

export function panel(title: string, body: (Node | string)[], opts: { wide?: boolean; onClose?: () => void; className?: string; foot?: Node } = {}): Panel {
  let open = true;
  const inner = h("div", { class: "panel-body" }, body);
  const x = h("button", { class: "round", type: "button", "aria-label": "Close", onclick: () => close() }, icon("close"));
  const el = h("dialog", { tabIndex: -1, class: `panel ${opts.wide ? "wide" : ""} ${opts.className ?? ""}`, "aria-label": title }, h("header", null, h("h2", null, title), x), inner, opts.foot && h("footer", null, opts.foot));
  const shut = () => {
    if (!open) return;
    open = false;
    const words = el.querySelector(".toasts"); // these outlive the panel
    if (words) document.body.append(words);
    el.close();
    el.remove();
    opts.onClose?.();
  };
  const left = onBack(shut);
  const close = () => { if (!open) return; play("back", 0.4); shut(); left(); };
  el.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  // Only a press that began outside: selecting text or dragging a slider may well end there.
  let outside = false;
  el.addEventListener("pointerdown", (e) => { outside = e.target === el; });
  el.addEventListener("click", (e) => { if (e.target === el && outside) close(); });
  document.body.append(el);
  el.showModal();
  (el.querySelector<HTMLElement>("[data-first]") ?? el).focus(); // not Close, which the browser would pick and draw a ring around
  return { close, body: inner, el };
}
