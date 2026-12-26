/** Finished song maps, so that each file is only studied once. */
import type { SongMap } from "../chart/types.ts";
import { Shelf } from "./db.ts";

export const maps = new Shelf<{ v: number; size: number; map: SongMap }>("fretstorm-maps", "maps");
