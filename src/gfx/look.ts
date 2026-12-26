/** Shared shapes and colours of the instrument, and the state each frame is drawn from. */
import * as THREE from "three";
import type { Chart, SongMap } from "../chart/types.ts";
import { FRETS, LANES } from "./frets.ts";

export { FRETS, LANES };

export const LANE_W = 1;
export const BOARD_W = LANES * LANE_W;
/** Units of neck between the horizon and the strings you play. */
export const REACH = 24;
/** The neck runs on a little past the strike line, towards the player. */
export const NEAR = 2.6;

export const ICE = "#7fe8ff";

export const laneX = (lane: number, lefty: boolean): number => ((lefty ? LANES - 1 - lane : lane) - (LANES - 1) / 2) * LANE_W;

/** What the stage needs to know to draw one frame. */
export interface Frame {
  /** song time, seconds */
  t: number;
  /** position on the beat grid */
  beat: number;
  /** the pulse of the lights: 1 on a heavy beat, fading until the next */
  kick: number;
  dt: number;
  /** loudness by register, 0..1 */
  low: number;
  mid: number;
  high: number;
  /** 0 calm verse .. 1 full chorus */
  energy: number;
  held: number;
  starOn: boolean;
  star: number;
  streakMult: number;
  rock: number;
  whammy: number;
  holding: number;
  paused: boolean;
}

export interface StageOptions {
  lefty: boolean;
  shapes: boolean;
  shake: boolean;
  /** nothing pulses or flashes */
  calm: boolean;
  quality: "auto" | "high" | "low";
  travel: number;
}

/** `stride`: beats between two pulses of the lights */
export interface Show { map: SongMap; chart: Chart; state: Uint8Array; stride: number }

export const color = (hex: string): THREE.Color => new THREE.Color(hex);

/** Print inks are made for paper. Pull one up to stage-light strength without losing its hue. */
export function lightInk(hex: string): THREE.Color {
  const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 };
  c.getHSL(h);
  if (h.s < 0.12) return new THREE.Color().setHSL(0.09, 0.35, 0.72); // near-black ink becomes warm tungsten
  return c.setHSL(h.h, Math.min(1, h.s * 1.15 + 0.15), Math.max(0.5, Math.min(0.62, h.l + 0.22)));
}
