/** Renders one layer of a house song, or masters the finished layers. */
import { findScore } from "../songs/lesson.ts";
import { mixdown, renderLayer, type Layer, type LayerAudio, type Span } from "../songs/band.ts";

export type BandJob =
  | { kind: "layer"; song: string; layer: Layer; sr: number; span?: Span }
  | { kind: "mix"; layers: LayerAudio[]; sr: number };

self.onmessage = (e: MessageEvent<BandJob>) => {
  const j = e.data;
  const out: LayerAudio = j.kind === "mix" ? mixdown(j.layers, j.sr) : renderLayer(findScore(j.song)!, j.layer, j.sr, j.span);
  const move = [...(out.guitar ?? []), ...(out.band ?? [])].map((x) => x.buffer);
  self.postMessage({ done: out }, { transfer: move });
};
