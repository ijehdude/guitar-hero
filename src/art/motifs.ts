/**
 * Poster art. Each motif draws two printing plates, one per ink: white is solid ink,
 * grey becomes halftone. The same plates feed the posters, the thumbnails and the
 * LED wall behind the band.
 */
import type { Motif } from "../library/catalog.ts";
import { rng } from "../dsp/util.ts";

type Ctx = CanvasRenderingContext2D;
export interface Plates { a: HTMLCanvasElement; b: HTMLCanvasElement }

interface Pen {
  a: Ctx; b: Ctx;
  w: number; h: number;
  x: number; y: number; // the focus
  r: number; // a comfortable radius around it
  rand: () => number;
}

const TAU = Math.PI * 2;
const ink = (c: Ctx, k: number) => { const v = Math.round(255 * k); c.fillStyle = c.strokeStyle = `rgb(${v},${v},${v})`; };
const disc = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU); c.fill(); };
const poly = (c: Ctx, pts: [number, number][]) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
const wedge = (c: Ctx, x: number, y: number, r: number, a0: number, a1: number) => poly(c, [[x, y], [x + r * Math.cos(a0), y + r * Math.sin(a0)], [x + r * Math.cos(a1), y + r * Math.sin(a1)]]);
const rays = (c: Ctx, x: number, y: number, r: number, n: number, duty = 0.5, turn = 0) => { for (let i = 0; i < n; i++) wedge(c, x, y, r, ((i + turn) / n) * TAU, ((i + turn + duty) / n) * TAU); };
const fade = (c: Ctx, x0: number, y0: number, x1: number, y1: number, k0: number, k1: number) => { const g = c.createLinearGradient(x0, y0, x1, y1); const v = (k: number) => `rgb(${k * 255},${k * 255},${k * 255})`; g.addColorStop(0, v(k0)); g.addColorStop(1, v(k1)); c.fillStyle = g; };
const glow = (c: Ctx, x: number, y: number, r0: number, r1: number, k0: number, k1: number) => { const g = c.createRadialGradient(x, y, r0, x, y, r1); const v = (k: number) => `rgb(${k * 255},${k * 255},${k * 255})`; g.addColorStop(0, v(k0)); g.addColorStop(1, v(k1)); c.fillStyle = g; };
const petal = (c: Ctx, x: number, y: number, len: number, wide: number, a: number) => { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(len * 0.25, -wide, len * 0.8, -wide * 0.9, len, 0); c.bezierCurveTo(len * 0.8, wide * 0.9, len * 0.25, wide, 0, 0); c.fill(); c.restore(); };
const star = (c: Ctx, x: number, y: number, r: number, n = 5, inner = 0.42, turn = -Math.PI / 2) => poly(c, Array.from({ length: n * 2 }, (_, i) => { const q = i % 2 ? r * inner : r, a = turn + (i / (n * 2)) * TAU; return [x + q * Math.cos(a), y + q * Math.sin(a)] as [number, number]; }));
const flame = (c: Ctx, x: number, y: number, h: number, lean = 0) => { const w = h * 0.36; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x - w * 1.5, y - h * 0.18, x - w * 0.9, y - h * 0.55, x - w * 0.25 + lean * 0.3, y - h * 0.62); c.bezierCurveTo(x - w * 0.1, y - h * 0.78, x + lean * 0.7, y - h * 0.86, x + lean, y - h); c.bezierCurveTo(x + w * 0.5 + lean * 0.5, y - h * 0.72, x + w * 1.55, y - h * 0.45, x + w * 0.95, y - h * 0.14); c.bezierCurveTo(x + w * 0.7, y, x + w * 0.3, y, x, y); c.fill(); };
/** a hill or mountain line filled down to the bottom edge */
const land = (c: Ctx, w: number, h: number, f: (u: number) => number) => { c.beginPath(); c.moveTo(0, h); for (let i = 0; i <= 80; i++) c.lineTo((i / 80) * w, f(i / 80)); c.lineTo(w, h); c.closePath(); c.fill(); };

const DRAW: Record<Motif, (p: Pen) => void> = {
  crown({ a, b, w, h, x, y, r }) {
    ink(b, 1); rays(b, x, y + r * 0.25, w + h, 22, 0.5, 0.25);
    ink(b, 0); disc(b, x, y + r * 0.1, r * 1.12);
    const W = r * 1.72, top = y - r * 0.78, base = y + r * 0.62, n = 5;
    // Folded paper: every other facet catches the light.
    for (let i = 0; i < n; i++) {
      const x0 = x - W / 2 + (i / n) * W, x1 = x0 + W / n, tip = top + Math.abs(i - 2) * r * 0.16, mid = (x0 + x1) / 2, spread = (mid - x) * 0.22;
      const v0 = y + r * 0.02;
      ink(a, 1); poly(a, [[x0, v0], [mid + spread, tip], [mid, base], [x0, base]]);
      ink(a, 0.55); poly(a, [[mid + spread, tip], [x1, v0], [x1, base], [mid, base]]);
      ink(b, 1); disc(b, mid + spread, tip - r * 0.07, r * 0.085);
      ink(a, 1);
    }
    ink(a, 1); a.fillRect(x - W / 2 - r * 0.04, base - r * 0.02, W + r * 0.08, r * 0.24);
    ink(a, 0); for (let i = 0; i < 9; i++) star(a, x - W / 2 + ((i + 0.5) / 9) * W, base + r * 0.1, r * 0.062, 4, 0.5);
  },
  road({ a, b, w, h, x, y, r }) {
    const hz = y + r * 0.18;
    fade(b, 0, 0, 0, hz, 0.05, 0.75); b.fillRect(0, 0, w, hz);
    ink(b, 0); disc(b, x + r * 0.72, y - r * 0.55, r * 0.27);
    ink(a, 0.55); land(a, w, h, (u) => hz - r * (0.3 + 0.3 * Math.abs(Math.sin(u * 5.1 + 0.6)) + 0.1 * Math.abs(Math.sin(u * 17))));
    ink(a, 1); land(a, w, h, (u) => hz - r * (0.06 + 0.22 * Math.abs(Math.sin(u * 7.3 + 2)) + 0.05 * Math.abs(Math.sin(u * 31))));
    // The headlights cut a wedge out of the dark.
    ink(a, 0); poly(a, [[x - r * 0.03, hz], [x + r * 0.03, hz], [x + r * 1.15, h], [x - r * 1.15, h]]);
    fade(b, 0, hz, 0, h, 1, 0.45); poly(b, [[x - r * 0.03, hz], [x + r * 0.03, hz], [x + r * 1.15, h], [x - r * 1.15, h]]);
    ink(a, 1);
    for (let i = 0; i < 9; i++) { const u0 = (i / 9) ** 2.1, u1 = ((i + 0.55) / 9) ** 2.1, H = h - hz; poly(a, [[x - r * 0.06 * u0 - 1, hz + H * u0], [x + r * 0.06 * u0 + 1, hz + H * u0], [x + r * 0.06 * u1 + 1, hz + H * u1], [x - r * 0.06 * u1 - 1, hz + H * u1]]); }
    for (const s of [-1, 1]) poly(a, [[x + s * r * 0.03, hz], [x + s * r * 0.05, hz], [x + s * r * 1.24, h], [x + s * r * 1.12, h]]);
    for (let i = 0; i < 16; i++) { const s = i % 2 ? 1 : -1, u = ((i + 1) / 16) ** 1.7, tx = x + s * (r * 0.2 + r * 1.75 * u), ty = hz + (h - hz) * u * 0.55, H = r * (0.12 + 0.75 * u); poly(a, [[tx, ty - H], [tx + H * 0.2, ty], [tx - H * 0.2, ty]]); }
  },
  beacon({ a, b, w, h, x, y, r }) {
    glow(b, x, y - r * 0.1, r * 0.1, r * 1.9, 0.85, 0.05); b.fillRect(0, 0, w, h);
    ink(b, 0); rays(b, x, y - r * 0.05, w + h, 26, 0.32, 0.34);
    ink(a, 0.35); land(a, w, h, (u) => y + r * (0.52 - 0.28 * Math.exp(-(((u - 0.18) / 0.16) ** 2)) - 0.34 * Math.exp(-(((u - 0.83) / 0.15) ** 2))));
    ink(a, 1); land(a, w, h, (u) => y + r * (0.95 - 0.5 * Math.exp(-(((u - 0.5) / 0.23) ** 2))));
    for (const [fx, fy, s] of [[w * 0.18, y + r * 0.26, 0.36], [w * 0.83, y + r * 0.2, 0.36], [x, y + r * 0.48, 1.12]] as const) {
      ink(a, 0); flame(a, fx, fy, r * s * 1.06, r * 0.05 * s);
      ink(b, 1); flame(b, fx, fy, r * s, r * 0.06 * s);
      ink(b, 0); flame(b, fx + r * 0.02 * s, fy - r * 0.01, r * s * 0.5, r * 0.03 * s);
      ink(a, 1); a.fillRect(fx - r * 0.24 * s, fy - r * 0.02 * s, r * 0.48 * s, r * 0.07 * s);
    }
  },
  lamp({ a, b, w, h, x, y, r, rand }) {
    fade(a, 0, 0, 0, h, 0.72, 0.3); a.fillRect(0, 0, w, h);
    const lx = x + r * 0.34, ly = y - r * 0.62;
    ink(a, 0); poly(a, [[lx - r * 0.12, ly], [lx + r * 0.12, ly], [lx + r * 0.95, h], [lx - r * 1.15, h]]);
    fade(b, 0, ly, 0, h, 1, 0.25); poly(b, [[lx - r * 0.12, ly], [lx + r * 0.12, ly], [lx + r * 0.95, h], [lx - r * 1.15, h]]);
    for (let i = 0; i < 13; i++) { // rooftops with a few lights on
      const bw = w / 13, bh = r * (0.45 + 0.75 * rand()), bx = i * bw;
      ink(a, 1); a.fillRect(bx, h - bh, bw + 1, bh); ink(b, 0); b.fillRect(bx, h - bh, bw + 1, bh);
      for (let k = 0; k < 9; k++) if (rand() < 0.42) { const wx = bx + bw * (0.2 + 0.4 * (k % 2)), wy = h - bh + r * (0.08 + 0.13 * (k >> 1)); ink(a, 0); a.fillRect(wx, wy, bw * 0.2, r * 0.065); ink(b, 1); b.fillRect(wx, wy, bw * 0.2, r * 0.065); }
    }
    ink(a, 1); a.lineWidth = r * 0.05; a.lineCap = "round";
    a.beginPath(); a.moveTo(x - r * 0.52, h); a.lineTo(x - r * 0.52, ly + r * 0.12); a.quadraticCurveTo(x - r * 0.52, ly - r * 0.24, x - r * 0.1, ly - r * 0.24); a.quadraticCurveTo(lx, ly - r * 0.24, lx, ly - r * 0.08); a.stroke();
    poly(a, [[lx - r * 0.05, ly - r * 0.13], [lx + r * 0.05, ly - r * 0.13], [lx + r * 0.2, ly + r * 0.02], [lx - r * 0.2, ly + r * 0.02]]);
    ink(a, 0); ink(b, 1); disc(b, lx, ly + r * 0.04, r * 0.09); disc(a, lx, ly + r * 0.06, r * 0.075);
    for (let i = 0; i < 26; i++) disc(a, rand() * w, rand() * h * 0.45, r * 0.008 * (1 + rand()));
  },
  arches({ a, b, w, h, x, y, r }) {
    const arch = (c: Ctx, s: number) => { const W = r * s, base = h + 4, sp = y + r * 0.1; c.beginPath(); c.moveTo(x - W, base); c.lineTo(x - W, sp); c.quadraticCurveTo(x - W, sp - W * 0.95, x, sp - W * 1.42); c.quadraticCurveTo(x + W, sp - W * 0.95, x + W, sp); c.lineTo(x + W, base); c.closePath(); c.fill(); };
    ink(b, 0.75); b.fillRect(0, 0, w, h);
    ink(b, 0); rays(b, x, y - r * 0.05, w + h, 36, 0.5);
    const S = [1.9, 1.62, 1.36, 1.12, 0.9, 0.7, 0.52, 0.36];
    S.forEach((s, i) => { ink(a, i % 2 ? 0 : 1); arch(a, s); ink(b, i % 2 ? (i % 4 === 1 ? 1 : 0.4) : 0); arch(b, s); });
    ink(a, 0); ink(b, 0); arch(a, 0.24); glow(b, x, y, 0, r * 0.6, 0, 0.9); arch(b, 0.24);
    // a rose window over the door
    const ry = y - r * 0.63; ink(a, 1); disc(a, x, ry, r * 0.2); ink(b, 0); disc(b, x, ry, r * 0.2);
    ink(a, 0); ink(b, 1); for (let i = 0; i < 10; i++) { petal(a, x, ry, r * 0.17, r * 0.035, (i / 10) * TAU); petal(b, x, ry, r * 0.17, r * 0.035, (i / 10) * TAU); }
  },
  flames({ a, b, w, h, x, y, r, rand }) {
    const base = y + r * 1.32;
    fade(b, 0, y - r * 1.4, 0, base, 1, 0.55); b.fillRect(0, 0, w, h);
    ink(b, 0); for (let i = 0; i < 46; i++) disc(b, rand() * w, rand() * (y + r * 0.2), r * (0.008 + 0.018 * rand()));
    // a wall of fire: back row in halftone, front row solid with a bright heart
    const row = (list: [number, number, number][], k: number, heart: number) => { for (const [fx, fh, lean] of list) { ink(b, 0); flame(b, x + fx * r, base, r * fh * 1.05, r * lean); ink(a, k); flame(a, x + fx * r, base, r * fh * 1.05, r * lean); if (heart) { ink(a, 0); flame(a, x + fx * r + r * lean * 0.12, base, r * fh * heart, r * lean * 0.5); ink(a, 0.4); flame(a, x + fx * r + r * lean * 0.12, base, r * fh * heart * 0.55, r * lean * 0.3); } } };
    row([[-1.25, 1.75, 0.16], [-0.62, 2.1, -0.14], [0.66, 2.05, 0.18], [1.3, 1.7, -0.12]], 0.62, 0);
    row([[-1.02, 1.35, -0.1], [1.04, 1.4, 0.1], [0, 2.55, 0.1], [-0.52, 1.5, 0.12], [0.55, 1.42, -0.12]], 1, 0.62);
  },
  wings({ a, b, w, x, y, r }) {
    ink(b, 1); disc(b, x, y - r * 0.08, r * 0.78);
    ink(b, 0); for (let i = 0; i < 6; i++) b.fillRect(0, y + r * (0.12 + i * 0.11), w, r * (0.022 + i * 0.012));
    for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let i = 0; i < 9 - row; i++) {
      const ang = -Math.PI / 2 + s * (0.42 + i * 0.158 + row * 0.05), len = r * (1.42 - row * 0.36 - i * 0.052), ox = x + s * r * 0.08, oy = y + r * 0.42 - i * r * 0.012;
      ink(a, 0); petal(a, ox, oy, len + r * 0.03, r * 0.1, ang);
      ink(a, row === 1 ? 0.55 : 1); petal(a, ox, oy, len, r * 0.078, ang);
    }
    ink(a, 1); petal(a, x, y - r * 0.32, r * 1.12, r * 0.13, Math.PI / 2);
    disc(a, x, y - r * 0.34, r * 0.1); poly(a, [[x + r * 0.05, y - r * 0.41], [x + r * 0.24, y - r * 0.33], [x + r * 0.05, y - r * 0.29]]);
    for (const s of [-1, 0, 1]) petal(a, x, y + r * 0.6, r * 0.52, r * 0.07, Math.PI / 2 + s * 0.26);
  },
  rings({ a, b, w, h, x, y, r }) {
    for (let i = 13; i >= 0; i--) { ink(a, i % 2 ? 0 : 1); disc(a, x, y, r * (0.09 + i * 0.13)); }
    for (let i = 13; i >= 0; i--) { ink(b, i % 2 ? 1 : 0); disc(b, x + r * 0.2, y + r * 0.12, r * (0.09 + i * 0.13)); }
    ink(b, 0); disc(b, x, y, r * 0.38); ink(a, 0); disc(a, x, y, r * 0.38); ink(a, 1); disc(a, x, y, r * 0.3); ink(a, 0); disc(a, x, y, r * 0.16); ink(b, 1); disc(b, x, y, r * 0.16);
    void w; void h;
  },
  ridges({ a, b, w, h, x, y, r, rand }) {
    ink(b, 1); disc(b, x + r * 0.32, y - r * 0.42, r * 0.5);
    const ph = Array.from({ length: 8 }, () => rand() * TAU), n = 21;
    for (let i = 0; i < n; i++) {
      const base = y - r * 0.42 + (i / (n - 1)) * (h - y + r * 0.42), amp = r * (0.34 + 0.12 * Math.sin(i * 1.3));
      const f = (u: number) => { const e = Math.exp(-(((u - 0.5) / 0.23) ** 2)); let s = 0; for (let k = 0; k < 5; k++) s += Math.abs(Math.sin(u * (7 + k * 6.3) + ph[k] + i * (0.35 + k * 0.17))) / (k + 1.4); return base - amp * e * s * 0.8 - r * 0.012 * Math.sin(u * 60 + i); };
      ink(a, 0); land(a, w, h, f); ink(b, 0); land(b, w, h, f);
      ink(a, 1); a.lineWidth = r * 0.02; a.beginPath(); for (let k = 0; k <= 160; k++) { const u = k / 160; if (k) a.lineTo(u * w, f(u)); else a.moveTo(0, f(0)); } a.stroke();
      if (i % 5 === 2) { ink(b, 0.5); land(b, w, Math.min(h, base + r * 0.2), f); }
    }
  },
  moon({ a, b, w, h, x, y, r, rand }) {
    fade(a, 0, 0, 0, h, 1, 0.45); a.fillRect(0, 0, w, h);
    ink(a, 0); disc(a, x, y - r * 0.05, r * 0.86);
    glow(b, x - r * 0.3, y - r * 0.35, r * 0.1, r * 1.35, 0.25, 1); disc(b, x, y - r * 0.05, r * 0.86);
    ink(b, 1); for (const [cx, cy, cr] of [[-0.3, -0.3, 0.16], [0.22, -0.42, 0.09], [0.32, 0.04, 0.2], [-0.12, 0.16, 0.1], [-0.46, 0.08, 0.07], [0.05, -0.12, 0.06]]) disc(b, x + cx * r, y + cy * r, cr * r);
    for (let i = 0; i < 5; i++) { const cy = y + r * (0.18 + i * 0.19), cw = r * (1.0 + 0.5 * rand()), cx = x + r * (rand() - 0.5) * 1.5; ink(a, 1); for (const [dx, s] of [[0, 1], [-0.42, 0.62], [0.46, 0.55]] as const) { a.beginPath(); a.ellipse(cx + dx * cw, cy, cw * 0.62 * s, r * 0.052 * (1 + i * 0.3), 0, 0, TAU); a.fill(); } }
    ink(a, 0); for (let i = 0; i < 30; i++) { const sx = rand() * w, sy = rand() * h * 0.6; if (Math.hypot(sx - x, sy - y) > r) star(a, sx, sy, r * (0.018 + 0.03 * rand()), 4, 0.25); }
  },
  rain({ a, b, w, h, x, y, r, rand }) {
    glow(b, x, y - r * 0.2, r * 0.1, r * 1.5, 0.5, 0); b.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { const dx = ((i + 0.5) / 46) * w, len = r * (0.35 + 1.5 * rand() ** 1.5), top = -r * 0.2, wd = (w / 46) * 0.33; const end = Math.min(h - r * 0.32, top + len + r * 0.5 * rand()); ink(a, 1); a.fillRect(dx - wd / 2, top, wd, end - top); disc(a, dx, end, wd * 1.15); ink(b, 0); disc(b, dx, end, wd * 1.6); }
    for (let i = 0; i < 5; i++) { const px = w * (0.12 + 0.19 * i), py = h - r * (0.2 - 0.05 * (i % 2)); for (let k = 3; k > 0; k--) { ink(a, k % 2); a.beginPath(); a.ellipse(px, py, r * 0.115 * k, r * 0.032 * k, 0, 0, TAU); a.fill(); } }
  },
  staves({ a, b, w, h, x, y, r, rand }) {
    ink(b, 1); disc(b, x, y, r * 0.8);
    const f = (u: number, k: number) => y + r * (0.62 * Math.sin(u * 5.6 - 0.6) * (1 - 0.35 * u) + (k - 2) * (0.1 + 0.11 * Math.sin(u * 3.1 + 0.4) ** 2));
    ink(a, 1);
    for (let k = 0; k < 5; k++) { a.lineWidth = r * 0.022; a.beginPath(); for (let i = 0; i <= 120; i++) { const u = i / 120; if (i) a.lineTo(u * w, f(u, k)); else a.moveTo(0, f(0, k)); } a.stroke(); }
    for (let i = 0; i < 13; i++) { const u = 0.05 + i * 0.075, k = Math.floor(rand() * 5), nx = u * w, ny = f(u, k); a.save(); a.translate(nx, ny); a.rotate(-0.35); ink(b, 0); a.beginPath(); a.ellipse(0, 0, r * 0.085, r * 0.06, 0, 0, TAU); ink(a, 1); a.fill(); a.restore(); const up = k > 2 ? -1 : 1; a.fillRect(nx + (up < 0 ? r * 0.06 : -r * 0.078), up < 0 ? ny - r * 0.42 : ny, r * 0.018, r * 0.42); }
    void h;
  },
  petals({ a, b, x, y, r }) {
    ink(b, 1); for (let i = 0; i < 7; i++) petal(b, x, y, r * 1.34, r * 0.24, (i / 7) * TAU + 0.35);
    ink(b, 0); a.lineWidth = r * 0.02;
    for (let ring = 6; ring >= 0; ring--) {
      const n = 5 + ring, R = r * (0.12 + ring * 0.115), pr = r * (0.16 + ring * 0.05);
      for (let i = 0; i < n; i++) { const t = (i / n) * TAU + ring * 0.62, px = x + R * Math.cos(t), py = y + R * Math.sin(t); ink(b, 0); disc(b, px, py, pr); ink(a, 0); disc(a, px, py, pr + r * 0.014); ink(a, ring % 2 ? 0.6 : 1); disc(a, px, py, pr); }
    }
    ink(a, 0); disc(a, x, y, r * 0.09); ink(a, 1); disc(a, x, y, r * 0.05);
  },
  sunburst({ a, b, w, h, x, y, r }) {
    const cy = y + r * 0.35;
    ink(a, 1); rays(a, x, cy, w + h, 24, 0.5, 0.25);
    ink(a, 0); disc(a, x, cy, r * 0.72); ink(b, 1); disc(b, x, cy, r * 0.62);
    ink(b, 0); for (let i = 0; i < 6; i++) b.fillRect(0, cy - r * 0.02 + i * r * 0.1, w, r * (0.018 + 0.011 * i));
    ink(a, 0); a.fillRect(0, cy + r * 0.62, w, h); ink(b, 0); b.fillRect(0, cy + r * 0.62, w, h);
    ink(a, 1); land(a, w, h, (u) => cy + r * (0.64 - 0.05 * Math.sin(u * 9) - 0.12 * Math.exp(-(((u - 0.2) / 0.12) ** 2))));
    ink(b, 1); land(b, w, h, (u) => cy + r * (0.86 - 0.05 * Math.sin(u * 7 + 2)));
  },
  scales({ a, b, w, h, x, y, r }) {
    const s = r * 0.27;
    for (let row = -2; row * s * 0.5 < h + s * 2; row++) for (let i = -1; i * s < w + s; i++) {
      const cx = i * s + (row % 2 ? s / 2 : 0), cy = row * s * 0.5, d = Math.min(1, Math.hypot(cx - x, cy - y) / (r * 1.6)), hot = d < 0.45;
      ink(a, 0); ink(b, 0); disc(a, cx, cy, s * 0.52); disc(b, cx, cy, s * 0.52);
      const c = hot ? b : a; ink(c, 1); disc(c, cx, cy, s * 0.49); ink(c, 0); disc(c, cx, cy, s * 0.36); ink(c, hot ? 1 : 0.9 - 0.4 * d); disc(c, cx, cy, s * 0.25); ink(c, 0); disc(c, cx, cy, s * 0.1);
    }
  },
  bars({ a, b, w, h, x, y, r }) {
    ink(b, 1); disc(b, x, y - r * 0.12, r * 0.72);
    const n = 17;
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, k = Math.exp(-(((u - 0.5) / 0.26) ** 2)) * (0.72 + 0.28 * Math.sin(i * 2.7)) + 0.12 * Math.abs(Math.sin(i * 1.9)) + 0.08, H = (h - y + r * 0.9) * k, bw = (w / n) * 0.66, seg = r * 0.085; for (let q = 0; q * seg < H; q++) { const yy = h - q * seg - seg * 0.8; ink(a, q * seg > H * 0.72 ? 0.5 : 1); a.fillRect(u * w - bw / 2, yy, bw, seg * 0.72); } }
  },
  leaves({ a, b, w, h, x, y, r }) {
    ink(b, 1); disc(b, x, y - r * 0.05, r * 0.5); ink(b, 0.45); rays(b, x, y - r * 0.05, w + h, 18, 0.35);
    ink(b, 0); disc(b, x, y - r * 0.05, r * 0.62); ink(b, 1); disc(b, x, y - r * 0.05, r * 0.5);
    for (const [cx, cy, a0] of [[0, h, -0.85], [w, h, -Math.PI + 0.85], [0, 0, 0.75], [w, 0, Math.PI - 0.75], [x, h + r * 0.4, -Math.PI / 2]] as const)
      for (let i = 0; i < 9; i++) { const t = a0 + (i - 4) * 0.2, L = r * (1.42 - Math.abs(i - 4) * 0.12) * (cx === x ? 0.85 : 1); ink(a, 0); petal(a, cx, cy, L + r * 0.03, r * 0.115, t); ink(b, 0); petal(b, cx, cy, L, r * 0.1, t); ink(a, i % 2 ? 0.62 : 1); petal(a, cx, cy, L, r * 0.095, t); ink(a, 0); petal(a, cx, cy, L * 0.86, r * 0.008, t); }
  },
  eye({ a, b, w, h, x, y, r }) {
    ink(b, 1); rays(b, x, y, w + h, 32, 0.42);
    const lid = (c: Ctx, s: number) => { c.beginPath(); c.moveTo(x - r * 1.2 * s, y); c.quadraticCurveTo(x, y - r * 1.22 * s, x + r * 1.2 * s, y); c.quadraticCurveTo(x, y + r * 1.22 * s, x - r * 1.2 * s, y); c.fill(); };
    ink(b, 0); lid(b, 1.12); ink(a, 1); lid(a, 1.04); ink(a, 0); lid(a, 0.9);
    ink(a, 1); disc(a, x, y, r * 0.5); ink(a, 0); rays(a, x, y, r * 0.47, 28, 0.36); ink(b, 1); disc(b, x, y, r * 0.47); ink(a, 1); disc(a, x, y, r * 0.24); ink(b, 0); disc(b, x, y, r * 0.24); ink(a, 0); disc(a, x - r * 0.09, y - r * 0.1, r * 0.07);
    ink(a, 1); for (let i = 0; i < 11; i++) { const t = -Math.PI / 2 + (i - 5) * 0.19; petal(a, x + Math.cos(t) * r * 0.86, y + Math.sin(t) * r * 0.62, r * 0.3, r * 0.03, t); }
  },
  wheel({ a, b, w, h, x, y, r }) {
    const cy = y - r * 0.02;
    ink(b, 1); disc(b, x, cy, r * 1.02); ink(b, 0); disc(b, x, cy, r * 0.86);
    ink(a, 1); for (let i = 0; i < 12; i++) { const t = (i / 12) * TAU; a.save(); a.translate(x, cy); a.rotate(t); a.fillRect(0, -r * 0.022, r * 0.94, r * 0.044); a.fillRect(r * 0.72, -r * 0.13, r * 0.3, r * 0.26); a.restore(); }
    ink(a, 1); disc(a, x, cy, r * 0.62); ink(a, 0); disc(a, x, cy, r * 0.54); ink(a, 1); for (let i = 0; i < 12; i++) { const t = (i / 12) * TAU; a.save(); a.translate(x, cy); a.rotate(t); a.fillRect(0, -r * 0.022, r * 0.6, r * 0.044); a.restore(); }
    disc(a, x, cy, r * 0.17); ink(b, 0); disc(b, x, cy, r * 0.1); ink(a, 0); disc(a, x, cy, r * 0.08);
    for (let i = 0; i < 4; i++) { const top = y + r * (0.62 + i * 0.17); const f = (u: number) => top + r * 0.05 * Math.sin(u * 26 + i * 1.7); ink(a, 0); land(a, w, h, (u) => f(u) - r * 0.02); ink(b, 0); land(b, w, h, (u) => f(u) - r * 0.02); const c = i % 2 ? b : a; ink(c, 1); land(c, w, h, f); }
  },
  smoke({ a, b, w, h, x, y, r }) {
    fade(b, 0, h, 0, y - r * 0.4, 1, 0); b.fillRect(0, 0, w, h);
    const n = 15;
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * r * 0.115;
      const f = (v: number) => x + o * (0.35 + 1.15 * (1 - v)) + r * 0.52 * Math.sin(v * 5.2 + 0.5) * (1 - v) ** 0.7 + r * 0.12 * Math.sin(v * 12 + i * 0.3) * (1 - v);
      ink(a, 1); a.lineWidth = r * (0.03 + 0.032 * Math.sin((i / (n - 1)) * Math.PI)); a.lineCap = "round"; a.beginPath();
      for (let k = 0; k <= 90; k++) { const v = k / 90, yy = -r * 0.1 + v * (h - r * 0.12); if (k) a.lineTo(f(v), yy); else a.moveTo(f(v), yy); } a.stroke();
    }
    for (let i = 0; i < 3; i++) { const top = h - r * (0.32 - i * 0.12); ink(a, 0); land(a, w, h, (u) => top + r * 0.028 * Math.sin(u * 30 + i * 2) - r * 0.02); ink(a, i === 1 ? 0.5 : 1); land(a, w, h, (u) => top + r * 0.028 * Math.sin(u * 30 + i * 2)); }
  },
  check({ a, b, w, h, x, y, r }) {
    ink(b, 1); disc(b, x, y, r * 0.98);
    const N = 13, s = Math.max(w, h) / 8, warp = (px: number, py: number): [number, number] => { const dx = px - x, dy = py - y, d = Math.hypot(dx, dy) / r, k = d < 1 ? 1 - 0.55 * Math.cos((d * Math.PI) / 2) ** 2 : 1; return [x + dx * k * (d < 1 ? 1.0 : 1), y + dy * k]; };
    ink(a, 1);
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) { if ((i + j) & 1) continue; const q = 6, pts: [number, number][] = []; const X = x + i * s * 0.5, Y = y + j * s * 0.5, S = s * 0.5; for (let k = 0; k < q; k++) pts.push(warp(X + (k / q) * S, Y)); for (let k = 0; k < q; k++) pts.push(warp(X + S, Y + (k / q) * S)); for (let k = 0; k < q; k++) pts.push(warp(X + S - (k / q) * S, Y + S)); for (let k = 0; k < q; k++) pts.push(warp(X, Y + S - (k / q) * S)); poly(a, pts); }
  },
  bolts({ a, b, w, h, x, y, r }) {
    const bolt = (c: Ctx, ox: number, oy: number, s: number) => poly(c, ([[0.18, -1.15], [-0.42, 0.08], [-0.06, 0.08], [-0.3, 1.1], [0.46, -0.2], [0.06, -0.2], [0.44, -1.15]] as [number, number][]).map(([px, py]) => [ox + px * r * s, oy + py * r * s]));
    ink(b, 1); for (let i = 0; i < 30; i++) b.fillRect(0, (i / 30) * h, w, (h / 30) * (0.15 + 0.6 * Math.abs(i / 30 - 0.5) * 2));
    for (const [dx, s] of [[-0.92, 0.72], [0.92, 0.72], [0, 1.02]] as const) { ink(b, 0); bolt(b, x + dx * r, y, s * 1.12); ink(a, 0); bolt(a, x + dx * r, y, s * 1.12); ink(b, 1); bolt(b, x + dx * r + r * 0.09, y + r * 0.07, s); ink(a, 1); bolt(a, x + dx * r, y, s); }
  },
  split({ a, b, w, h, x, y, r }) {
    const edge: [number, number][] = Array.from({ length: 15 }, (_, i) => { const v = i / 14; return [x + r * (0.42 - 0.84 * v) + (i % 2 ? r * 0.1 : -r * 0.07), v * h]; });
    a.save(); a.beginPath(); a.moveTo(0, 0); edge.forEach(([px, py]) => a.lineTo(px - r * 0.045, py)); a.lineTo(0, h); a.closePath(); a.clip();
    ink(a, 1); for (let i = 0; i < 34; i++) { a.lineWidth = r * (0.012 + 0.05 * Math.abs(Math.sin(i * 0.19))); a.beginPath(); for (let k = 0; k <= 50; k++) { const u = k / 50, yy = (i / 33) * h + r * 0.14 * Math.sin(u * 6 + i * 0.16); if (k) a.lineTo(u * w, yy); else a.moveTo(0, yy); } a.stroke(); }
    disc(a, x - r * 0.25, y, r * 0.52); a.restore();
    b.save(); b.beginPath(); b.moveTo(w, 0); edge.forEach(([px, py]) => b.lineTo(px + r * 0.045, py)); b.lineTo(w, h); b.closePath(); b.clip();
    ink(b, 1); b.fillRect(0, 0, w, h); ink(b, 0); disc(b, x + r * 0.25, y, r * 0.52); ink(b, 1); disc(b, x + r * 0.25, y, r * 0.34); b.restore();
  },
  stars({ a, b, w, h, x, y, r, rand }) {
    ink(a, 1); a.fillRect(0, 0, w, h);
    for (let i = 8; i >= 0; i--) { const s = r * (0.16 + i * 0.2); ink(a, i % 2 ? 1 : 0); star(a, x, y + r * 0.04, s, 5, 0.52); ink(b, i % 4 === 0 ? 1 : i % 4 === 2 ? 0.45 : 0); star(b, x, y + r * 0.04, s, 5, 0.52); }
    ink(a, 0); for (let i = 0; i < 44; i++) { const sx = rand() * w, sy = rand() * h; if (Math.hypot(sx - x, sy - y) > r * 1.25) disc(a, sx, sy, r * (0.008 + 0.016 * rand())); }
  },
};

export function plates(motif: Motif, w: number, h: number, seed: number, focusY = 0.5, reach = 0.47): Plates {
  const make = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", { willReadFrequently: true })!; g.fillStyle = "#000"; g.fillRect(0, 0, w, h); return [c, g] as const; };
  const [ca, a] = make(), [cb, b] = make();
  DRAW[motif]({ a, b, w, h, x: w / 2, y: h * focusY, r: Math.min(w, h) * reach, rand: rng(seed) });
  return { a: ca, b: cb };
}

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];

/** Print two plates on tinted paper: halftone screens, slightly off register, ink a little uneven. */
export function print(out: HTMLCanvasElement, pl: Plates, paper: string, inks: [string, string], seed: number, pitch: number): void {
  const w = (out.width = pl.a.width), h = (out.height = pl.a.height);
  const g = out.getContext("2d")!, img = g.createImageData(w, h), d = img.data;
  const A = pl.a.getContext("2d")!.getImageData(0, 0, w, h).data, B = pl.b.getContext("2d")!.getImageData(0, 0, w, h).data;
  const P = rgb(paper), I = inks.map(rgb), r = rng(seed ^ 0x5bd1e995);
  const grain = new Float32Array(4096); for (let i = 0; i < 4096; i++) grain[i] = r();
  const off = Math.max(1, Math.round(w / 230)), k = (Math.PI * 2) / pitch;
  const ca = Math.cos(0.26) * k, sa = Math.sin(0.26) * k, cb = Math.cos(1.31) * k, sb = Math.sin(1.31) * k;
  const soft = Math.max(0.06, 0.9 / pitch);
  const cover = (v: number, u1: number, u2: number) => { // solid stays solid, greys become dots
    if (v <= 0.02) return 0;
    if (v >= 0.98) return 1;
    const dot = 0.5 + 0.25 * (Math.cos(u1) + Math.cos(u2));
    const e = (v - (1 - dot)) / soft + 0.5;
    return e <= 0 ? 0 : e >= 1 ? 1 : e;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const bx = Math.min(w - 1, x + off), by = Math.max(0, y - off), j = (by * w + bx) * 4;
    const n = grain[(x * 7 + y * 131 + ((x * y) >> 5)) & 4095];
    const wear = n > 0.985 ? 0.55 : 0.93 + 0.07 * n;
    const ka = cover(A[i] / 255, x * ca + y * sa, y * ca - x * sa) * wear;
    const kb = cover(B[j] / 255, x * cb + y * sb, y * cb - x * sb) * wear;
    const tooth = 0.975 + 0.035 * grain[(x * 13 + y * 57) & 4095];
    for (let c = 0; c < 3; c++) d[i + c] = 255 * P[c] * tooth * (1 - ka * (1 - I[0][c])) * (1 - kb * (1 - I[1][c]));
    d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
