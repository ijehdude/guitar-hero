/** Listens to a recording and writes down what there is to play. */
import { analyze } from "../analysis/analyze.ts";

export interface ChartJob { x: Float32Array<ArrayBuffer>; sr: number; bpm?: number }

self.onmessage = (e: MessageEvent<ChartJob>) => {
  const { x, sr, bpm } = e.data;
  const done = analyze(x, sr, { bpm }, (progress) => self.postMessage({ progress }));
  self.postMessage({ done });
};
