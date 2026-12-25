/** FRETSTORM, with six strings running through it that you can actually strum. */
import { calm, h } from "./dom.ts";
import { FACE } from "../art/poster.ts";
import { pluck } from "../audio/sfx.ts";

const TUNING = [64, 59, 55, 50, 45, 40]; // high E at the top, as when you look down at your own guitar
const MODES = 6;

export function wordmark(): { el: HTMLElement; redraw(): void } {
  const canvas = h("canvas", { "aria-hidden": "true" });
  const el = h("h1", { class: "wordmark" }, h("span", { class: "sr" }, "Fretstorm"), canvas);
  const g = canvas.getContext("2d")!;
  const amp = TUNING.map(() => new Float32Array(MODES)), born = TUNING.map(() => -9);
  let w = 0, hgt = 0, dpr = 1, left = 0, running = false, lastY = NaN;
  /** one line of lettering on wide screens, two on narrow ones, each filling the measure */
  let rows: { text: string; font: string; size: number; cap: number; y: number }[] = [];

  const layout = () => {
    const box = el.getBoundingClientRect();
    if (!box.width) return;
    dpr = Math.min(2.5, devicePixelRatio || 1);
    w = box.width; hgt = box.height;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr);
    left = parseFloat(getComputedStyle(el).paddingLeft) || 16;
    const words = w < 620 ? ["FRET", "STORM"] : ["FRETSTORM"], gap = hgt * 0.05, room = (hgt * (words.length > 1 ? 0.8 : 0.62) - gap * (words.length - 1)) / words.length;
    rows = words.map((text) => {
      let best = { text, font: "", size: 0, cap: 0, y: 0 }, off = Infinity;
      for (const wide of ["semi-condensed", "normal", "semi-expanded", "expanded"]) {
        g.font = `900 ${wide} 100px ${FACE}`;
        const size = ((w - left * 2) / g.measureText(text).width) * 100, e = Math.abs(Math.log((size * 0.686) / room));
        if (e < off) { off = e; best = { text, font: `900 ${wide}`, size, cap: size * 0.686, y: 0 }; }
      }
      return best;
    });
    if (rows.length === 1 && rows[0].cap > room) { const k = room / rows[0].cap; rows[0].size *= k; rows[0].cap = room; }
    let y = (hgt - rows.reduce((s, r) => s + r.cap, 0) - gap * (rows.length - 1)) / 2;
    for (const r of rows) { y += r.cap; r.y = y; y += gap; }
    draw(performance.now() / 1000);
  };
  /** Strings are shared out evenly between the lines. */
  const lineY = (i: number) => { const per = 6 / rows.length, r = rows[Math.floor(i / per)]; return r ? r.y - r.cap + (((i % per) + 0.5) / per) * r.cap : -99; };

  const shape = (i: number, x: number, t: number): number => {
    const a = amp[i], age = t - born[i];
    if (age > 2.2) return 0;
    let y = 0;
    for (let n = 1; n <= MODES; n++) y += a[n - 1] * Math.sin((n * Math.PI * x) / w) * Math.cos(n * (52 + i * 5) * age) * Math.exp(-age * (1.7 + 0.9 * n));
    return y;
  };

  const draw = (t: number) => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    g.fillStyle = "#f3e9d7";
    g.textBaseline = "alphabetic";
    for (const r of rows) { g.font = `${r.font} ${r.size}px ${FACE}`; g.fillText(r.text, left, r.y); }
    const cap = rows[0]?.cap ?? 50;
    for (let i = 0; i < 6; i++) {
      const y0 = lineY(i), gauge = Math.max(0.8, cap * (0.0085 + i * 0.0028)), still = t - born[i] > 2.2, step = still ? w : 6;
      const path = () => { g.beginPath(); for (let x = 0; x <= w + step; x += step) { const y = y0 + (still ? 0 : shape(i, Math.min(x, w), t)); if (x === 0) g.moveTo(0, y); else g.lineTo(x, y); } g.stroke(); };
      g.globalCompositeOperation = "destination-out";
      g.lineWidth = gauge + cap * 0.042;
      path();
      g.globalCompositeOperation = "source-over";
      g.lineWidth = gauge;
      g.strokeStyle = i > 2 ? "#b98d55" : "#b9b2a6"; // wound strings are bronze, plain ones steel
      path();
    }
  };

  const tick = () => {
    const t = performance.now() / 1000;
    draw(t);
    if (born.some((b) => t - b < 2.3)) requestAnimationFrame(tick); else running = false;
  };
  const twang = (i: number, at: number, force: number) => {
    const p = Math.max(0.04, Math.min(0.96, at / w));
    for (let n = 1; n <= MODES; n++) amp[i][n - 1] = ((force * 9) / (n * n)) * Math.sin(n * Math.PI * p) * (n % 2 ? 1 : 0.8);
    born[i] = performance.now() / 1000;
    if (!running && !calm()) { running = true; requestAnimationFrame(tick); }
  };

  el.addEventListener("pointermove", (e) => {
    const box = el.getBoundingClientRect(), y = e.clientY - box.top;
    if (!Number.isNaN(lastY)) for (let i = 0; i < 6; i++) {
      const s = lineY(i);
      if ((lastY < s) !== (y < s)) { const v = Math.min(1, 0.35 + Math.abs(y - lastY) / 40); twang(i, e.clientX - box.left, v); pluck(TUNING[i], 0.28 * v); }
    }
    lastY = y;
  });
  el.addEventListener("pointerleave", () => { lastY = NaN; });
  new ResizeObserver(layout).observe(el);
  return { el, redraw: () => { layout(); TUNING.forEach((_, i) => setTimeout(() => twang(5 - i, w * 0.3, 0.7), 250 + i * 55)); } };
}
