import type { Realm } from "../blizzard/realms.ts";
import type { Listing } from "./deals.ts";
import type { ItemName } from "./item-names.ts";

import { readJsonIfExists, writeJson } from "../files.ts";

/** The watched items' listings from the latest snapshot, with the names to tell them by offline. */
export type LastSweep = {
  sweptAt: string;
  lastModified?: string | undefined;
  listings: Listing[];
  names: { items: [number, ItemName][]; realms: [string, Realm][] };
  /** How many auctions each connected realm's house had, by its ID; missing from older sweeps. */
  auctionCounts?: [number, number][];
};

export const saveLastSweep = (filePath: string, sweep: LastSweep) => writeJson(filePath, sweep);

export const loadLastSweep = async (filePath: string) => {
  const sweep = (await readJsonIfExists(filePath)) as LastSweep | undefined;
  if (!sweep) {
    throw new Error(`No sweep saved in ${filePath} yet: let pnpm ah-watch sweep a snapshot first`);
  }

  return sweep;
};
