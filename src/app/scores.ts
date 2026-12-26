/** Best results. A new key: the first version scored differently, so its records stay put, untouched. */
import type { Difficulty } from "../chart/types.ts";
import { read, write } from "./settings.ts";

export interface Best { score: number; stars: number; accuracy: number; streak: number; full: boolean; at: number }
const KEY = "fretstorm.best.v2";
const all: Record<string, Best> = {};
/** Take in what is stored, which another tab may have added to since. */
function sync(): void {
  try {
    for (const [k, b] of Object.entries((JSON.parse(read(KEY) ?? "{}") as Record<string, Best>) || {})) {
      const mine = all[k], full = b.full || !!mine?.full;
      all[k] = { ...(mine && mine.score >= b.score ? mine : b), full };
    }
  } catch { /* damaged: keep what we have */ }
}
sync();

export const best = (song: string, d: Difficulty): Best | null => all[`${song}:${d}`] ?? null;

/** True when this beats the old record. */
export function submit(song: string, d: Difficulty, b: Best): boolean {
  sync();
  const k = `${song}:${d}`, was = all[k];
  if (was && was.score >= b.score) { if (b.full && !was.full) { was.full = true; write(KEY, all); } return false; }
  all[k] = { ...b, full: b.full || !!was?.full };
  write(KEY, all);
  return true;
}
