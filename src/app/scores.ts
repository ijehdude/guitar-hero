/** Best results. A new key: the first version scored differently, so its records stay put, untouched. */
import type { Difficulty } from "../chart/types.ts";
import { read, write } from "./settings.ts";

export interface Best { score: number; stars: number; accuracy: number; streak: number; full: boolean; at: number }
const KEY = "fretstorm.best.v2";
let all: Record<string, Best> = {};
try { all = (JSON.parse(read(KEY) ?? "{}") as Record<string, Best>) || {}; } catch { all = {}; }

export const best = (song: string, d: Difficulty): Best | null => all[`${song}:${d}`] ?? null;

/** True when this beats the old record. */
export function submit(song: string, d: Difficulty, b: Best): boolean {
  const k = `${song}:${d}`, was = all[k];
  if (was && was.score >= b.score) { if (b.full && !was.full) { was.full = true; write(KEY, all); } return false; }
  all[k] = { ...b, full: b.full || !!was?.full };
  write(KEY, all);
  return true;
}
