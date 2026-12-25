/** Finds the camera that puts the neck exactly where the layout wants it, on any screen. Pure, so it can be tested. */
export interface Framing {
  /** width of the neck at the strike line, as a share of the screen's width */
  width: number;
  /** height of the strike line and of the far end of the neck, 0 bottom .. 1 top */
  strike: number;
  horizon: number;
}
export interface Shot { fov: number; y: number; z: number; pitch: number }

export function framing(aspect: number, touch: boolean): Framing {
  if (aspect < 0.8) return { width: 0.94, strike: 0.215, horizon: 0.7 }; // phone, upright
  if (aspect < 1.25) return { width: 0.74, strike: 0.18, horizon: 0.68 };
  if (touch) return { width: 0.52, strike: 0.235, horizon: 0.7 }; // phone on its side: leave room for thumbs
  return { width: Math.min(0.5, 0.82 / aspect), strike: 0.155, horizon: 0.655 };
}

/** `reach` is how far the neck runs, `board` how wide it is, in world units. */
export function solve(aspect: number, f: Framing, reach: number, board: number): Shot {
  const fov = aspect < 0.8 ? 62 : aspect < 1.25 ? 54 : 44;
  const T = Math.tan((fov * Math.PI) / 360);
  // Angles of the two lines above the optical axis.
  const a1 = Math.atan((2 * f.strike - 1) * T), a2 = Math.atan((2 * f.horizon - 1) * T), want = a2 - a1;
  /** height that separates the lines by the right angle when the strike line is d ahead */
  const height = (d: number) => {
    let lo = 0, hi = Math.sqrt(d * (d + reach));
    for (let i = 0; i < 40; i++) { const h = (lo + hi) / 2; if (Math.atan(h / d) - Math.atan(h / (d + reach)) < want) lo = h; else hi = h; }
    return lo;
  };
  const look = (d: number) => {
    const y = height(d), pitch = Math.atan(y / d) + a1; // downwards
    const depth = d * Math.cos(pitch) + y * Math.sin(pitch);
    return { y, pitch, share: board / 2 / (depth * T * aspect) };
  };
  let lo = 0.4, hi = 60;
  for (let i = 0; i < 50; i++) { const d = (lo + hi) / 2; if (look(d).share > f.width) lo = d; else hi = d; }
  const { y, pitch } = look(lo);
  return { fov, y, z: lo, pitch };
}
