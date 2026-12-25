import { stretch } from "../dsp/stretch.ts";
export interface StretchJob { chs: Float32Array<ArrayBuffer>[]; speed: number }
self.onmessage = (e: MessageEvent<StretchJob>) => {
  const out = stretch(e.data.chs, e.data.speed);
  (self as unknown as Worker).postMessage({ done: out }, out.map((c) => c.buffer));
};
