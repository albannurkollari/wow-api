import type { UsualPrice } from "./prices.ts";
import type { WatchedItem } from "./watchlist.ts";

import { findUsualPrice } from "./prices.ts";
import { DEFAULT_IMPORTANCE } from "./watchlist.ts";

export type Auction = {
  id: number;
  item: { id: number };
  quantity: number;
  // Missing on bid-only auctions.
  buyout?: number | undefined;
  unit_price?: number;
  time_left: string;
};

/** The commodity market has no connected realm. */
export type AuctionSource = { connectedRealmId?: number | undefined; realms: readonly string[] };

/** One listing of a watched item, wherever it is up. */
export type Listing = AuctionSource & {
  auctionId: number;
  itemId: number;
  /** In gold, per item. */
  price: number;
  quantity: number;
  timeLeft: string;
};

const COPPER_PER_GOLD = 10_000;
// Auctions last at most 48 hours, so an ID unseen for longer can never come back.
const FORGET_AFTER_MS = 48 * 60 * 60_000;

const pricePerItem = ({ buyout, unit_price, quantity }: Auction) => {
  // Commodities are priced per unit; realm auctions price the whole stack and may be bid-only.
  if (unit_price !== undefined) return unit_price;
  if (buyout !== undefined) return buyout / quantity;
  return undefined;
};

export const findListings = (
  auctions: readonly Auction[],
  itemIds: ReadonlySet<number>,
  // Only where it was listed: a fuller source, such as the watcher's with its path, would be saved with every listing.
  { connectedRealmId, realms }: AuctionSource,
): Listing[] =>
  auctions.flatMap((auction) => {
    const copper = pricePerItem(auction);
    if (!itemIds.has(auction.item.id) || copper === undefined) return [];

    return [
      {
        connectedRealmId,
        realms,
        auctionId: auction.id,
        itemId: auction.item.id,
        price: copper / COPPER_PER_GOLD,
        quantity: auction.quantity,
        timeLeft: auction.time_left,
      },
    ];
  });

/** A watched item across every auction house in one snapshot. */
export type ItemMarket = {
  item: WatchedItem;
  listings: Listing[];
  cheapest?: Listing | undefined;
  usual?: UsualPrice | undefined;
  /** The cheapest of our recorded lows, in gold per item. */
  lowestRecorded?: number | undefined;
};

export const summarizeMarkets = (
  watchlist: readonly WatchedItem[],
  listings: readonly Listing[],
  recordedLowsOf: (itemId: number) => readonly number[],
): ItemMarket[] =>
  watchlist.map((item) => {
    const own = listings.filter(({ itemId }) => itemId === item.id);
    const cheapest = own.reduce<Listing | undefined>(
      (low, listing) => (low && low.price <= listing.price ? low : listing),
      undefined,
    );
    const recordedLows = recordedLowsOf(item.id);
    const usual = findUsualPrice(
      recordedLows,
      own.map(({ price }) => price),
    );
    const lowestRecorded = recordedLows.length ? Math.min(...recordedLows) : undefined;

    return { item, listings: own, cheapest, usual, lowestRecorded };
  });

/**
 * A hunted recipe (medium importance or more) is worth knowing about at any price, so its cheapest
 * listing is reported. A low-importance one, easy to get some other way, only at its discount
 * under its usual price.
 */
export const findReportable = (markets: readonly ItemMarket[]) =>
  markets.flatMap(
    ({ item: { discount, importance = DEFAULT_IMPORTANCE }, listings, cheapest, usual }) => {
      if (importance > 1) return cheapest ? [cheapest] : [];
      if (!usual) return [];

      const buyAt = (usual.price * (100 - discount)) / 100;
      return listings.filter(({ price }) => price <= buyAt);
    },
  );

/** Remembers reported auctions so a listing that survives several snapshots is reported once. */
export const createDealTracker = () => {
  const lastSeenAt = new Map<number, number>();

  return {
    takeFresh: (deals: readonly Listing[]) => {
      const now = Date.now();
      const fresh = deals.filter(({ auctionId }) => !lastSeenAt.has(auctionId));

      deals.forEach(({ auctionId }) => lastSeenAt.set(auctionId, now));
      for (const [auctionId, seenAt] of lastSeenAt) {
        if (now - seenAt > FORGET_AFTER_MS) lastSeenAt.delete(auctionId);
      }

      return fresh;
    },
  };
};
