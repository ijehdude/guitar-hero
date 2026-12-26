/** Every number that decides how the game feels, in one place. */
import type { Difficulty } from "../chart/types.ts";

/** Half-width of the hit window, in seconds. */
export const WINDOW: Record<Difficulty, number> = { easy: 0.11, medium: 0.095, hard: 0.085, expert: 0.075 };
export const PERFECT = 0.03;
/** "Forgiving timing" in settings widens the window by this much. */
export const ASSIST = 1.3;

/** A strum may land this long before the fingers do. */
export const STRUM_GRACE = 0.065;
/** After a hammer-on, a strum this soon was meant for the same note. */
export const HOPO_GRACE = 0.08;
/** Practice: seconds from the start until the part begins, with the song before it to lead you in. */
export const RUN_UP = 2.4;
/** Let go this close to the end of a hold and it still counts as finished. */
export const HOLD_GRACE = 0.14;

export const GEM = 50;
export const GEM_PERFECT = 10;
export const HOLD_PER_BEAT = 25;
export const STREAK_STEP = 10; // notes per multiplier step
export const MAX_MULT = 4;

export const STAR_PER_PHRASE = 0.25;
export const STAR_READY = 0.5;
export const STAR_BEATS = 32; // a full tank lasts eight bars

/** Score needed for each star, as a multiple of the score with no multiplier at all. */
export const STARS = [0.3, 0.75, 1.3, 2, 2.75];

/** The crowd gives you this many seconds from the first note to find your feet. Until then the meter stops just short of empty. */
export const PATIENCE = 12;
export const LAST_NERVE = 0.1;

export interface Meter { hit: number; miss: number; stray: number }
export const METER: Record<Difficulty, Meter> = {
  easy: { hit: 0.03, miss: 0.02, stray: 0 },
  medium: { hit: 0.02, miss: 0.028, stray: 0.008 },
  hard: { hit: 0.014, miss: 0.032, stray: 0.012 },
  expert: { hit: 0.011, miss: 0.034, stray: 0.014 },
};
