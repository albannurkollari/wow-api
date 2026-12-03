import type { ItemMarket } from "./deals.ts";

import { appendFile } from "node:fs/promises";

import { readIfExists } from "../files.ts";

const HEADER = "seen_at,item_id,auction_id,price,realm,listings\n";

/**
 * Each item's cheapest listing across the region, one row per auction: a low that stays up for
 * two days counts once, not once per snapshot, or it would drag the median toward itself.
 */
export const loadPriceHistory = async (filePath: string) => {
  const content = await readIfExists(filePath);
  const lows = new Map<number, number[]>();
  const recorded = new Set<string>();
  let needsHeader = content === undefined;

  const remember = (itemId: number, auctionId: number, price: number) => {
    recorded.add(`${itemId}:${auctionId}`);
    lows.set(itemId, [...(lows.get(itemId) ?? []), price]);
  };

  for (const row of content?.split("\n").slice(1) ?? []) {
    const [, itemId = NaN, auctionId = NaN, price = NaN] = row.split(",").map(Number);
    if ([itemId, auctionId, price].every(Number.isFinite)) remember(itemId, auctionId, price);
  }

  return {
    recordedLowsOf: (itemId: number): readonly number[] => lows.get(itemId) ?? [],
    record: async (markets: readonly ItemMarket[]) => {
      const seenAt = new Date().toISOString();
      const fresh = markets.flatMap(({ cheapest, listings }) =>
        cheapest && !recorded.has(`${cheapest.itemId}:${cheapest.auctionId}`)
          ? [{ cheapest, count: listings.length }]
          : [],
      );
      if (!fresh.length) return;

      const rows = fresh.map(
        ({ cheapest: { itemId, auctionId, price, realms }, count }) =>
          `${seenAt},${itemId},${auctionId},${price},${realms.join("/") || "commodities"},${count}\n`,
      );
      await appendFile(filePath, `${needsHeader ? HEADER : ""}${rows.join("")}`);

      needsHeader = false;
      fresh.forEach(({ cheapest: { itemId, auctionId, price } }) =>
        remember(itemId, auctionId, price),
      );
    },
  };
};

export type PriceHistory = Awaited<ReturnType<typeof loadPriceHistory>>;
