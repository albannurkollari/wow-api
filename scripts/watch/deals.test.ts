import type { WatchedItem } from "./watchlist.ts";

import { describe, expect, it, vi } from "vitest";

import { useFakeClock } from "../clock.fixture.ts";
import { COPPER, ITEMS, PLACES, WATCHED, buildAuction, buildListing } from "./auctions.fixture.ts";
import { createDealTracker, findListings, findReportable, summarizeMarkets } from "./deals.ts";
import { MIN_RECORDED_LOWS } from "./prices.ts";

const watchedIds = new Set([ITEMS.spellthread, ITEMS.mycobloom]);
const noRecordedLows = () => [];

describe("findListings", () => {
  it("returns every listing of a watched item, converted to gold", () => {
    const auctions = [
      buildAuction({ id: 1, buyout: COPPER.bargain }),
      buildAuction({ id: 2, buyout: COPPER.market }),
    ];

    expect(findListings(auctions, watchedIds, PLACES.blackrock)).toEqual([
      buildListing({ auctionId: 1, price: 2000.88 }),
      buildListing({ auctionId: 2, price: 69998.91 }),
    ]);
  });

  it("prices a single item in a stack", () => {
    const auctions = [buildAuction({ buyout: 400_000_000, quantity: 2 })];

    expect(findListings(auctions, watchedIds, PLACES.blackrock)).toMatchObject([{ price: 20000 }]);
  });

  it("uses the unit price for commodities", () => {
    const auctions = [
      buildAuction({ item: { id: ITEMS.mycobloom }, unit_price: 120_000, quantity: 200 }),
    ];

    expect(findListings(auctions, watchedIds, PLACES.commodityMarket)).toMatchObject([
      { itemId: ITEMS.mycobloom, price: 12, quantity: 200 },
    ]);
  });

  it("skips bid-only auctions and items that aren't watched", () => {
    const auctions = [
      buildAuction({ buyout: undefined }),
      buildAuction({ item: { id: 1 }, buyout: 1 }),
    ];

    expect(findListings(auctions, watchedIds, PLACES.blackrock)).toEqual([]);
  });
});

describe("summarizeMarkets", () => {
  const listings = [7000, 2000, 6000].map((price, index) =>
    buildListing({ auctionId: index, price }),
  );

  it("gives each watched item its listings, the cheapest one and its usual price", () => {
    const markets = summarizeMarkets(
      [WATCHED.spellthread, WATCHED.mycobloom],
      listings,
      noRecordedLows,
    );

    expect(markets).toEqual([
      {
        item: WATCHED.spellthread,
        listings,
        cheapest: listings[1],
        usual: { price: 6000, basis: "listed", count: 3 },
      },
      { item: WATCHED.mycobloom, listings: [], cheapest: undefined, usual: undefined },
    ]);
  });

  it("takes the usual price from the item's own recorded lows", () => {
    const recordedLowsOf = vi.fn<(itemId: number) => number[]>(() =>
      Array(MIN_RECORDED_LOWS).fill(9000),
    );

    const [market] = summarizeMarkets([WATCHED.spellthread], listings, recordedLowsOf);

    expect(recordedLowsOf).toHaveBeenCalledWith(ITEMS.spellthread);
    expect(market?.usual).toEqual({ price: 9000, basis: "recorded", count: MIN_RECORDED_LOWS });
  });

  it("keeps the item's lowest recorded price, even before there are enough for the usual price", () => {
    const [spellthread, mycobloom] = summarizeMarkets(
      [WATCHED.spellthread, WATCHED.mycobloom],
      listings,
      (itemId) => (itemId === ITEMS.spellthread ? [3000, 1500, 4000] : []),
    );

    expect(spellthread?.lowestRecorded).toBe(1500);
    expect(mycobloom?.lowestRecorded).toBeUndefined();
  });
});

describe("findReportable", () => {
  // The median is 10,000g, so the default 30% discount buys at 7,000g or less.
  const listings = [7000, 2000, 10000, 12000, 13000].map((price, index) =>
    buildListing({ auctionId: index, price }),
  );
  const LOW = { ...WATCHED.spellthread, importance: 1 as const };
  const reportable = (item: WatchedItem, itemListings = listings) =>
    findReportable(summarizeMarkets([item], itemListings, noRecordedLows));

  it.each([2, 3] as const)(
    "reports a hunted recipe's cheapest listing at importance %i, however close to its usual price",
    (importance) => {
      const pricey = [12000, 10000, 13000].map((price, index) =>
        buildListing({ auctionId: index, price }),
      );

      expect(reportable({ ...WATCHED.spellthread, importance }, pricey)).toEqual([pricey[1]]);
    },
  );

  it("hunts at medium importance when none is set", () => {
    expect(reportable(WATCHED.spellthread)).toEqual([listings[1]]);
  });

  it("reports a low-importance recipe only at the item's discount under its usual price", () => {
    expect(reportable(LOW)).toEqual(listings.slice(0, 2));
    expect(reportable({ ...LOW, discount: 85 })).toEqual([]);
  });

  it("reports nothing for an item with no listings", () => {
    expect(reportable(WATCHED.spellthread, [])).toEqual([]);
  });
});

describe("createDealTracker", () => {
  useFakeClock();

  const deal = (auctionId: number) => buildListing({ auctionId });

  it("reports a listing only the first time it is seen", () => {
    const tracker = createDealTracker();

    expect(tracker.takeFresh([deal(1), deal(2)])).toEqual([deal(1), deal(2)]);
    expect(tracker.takeFresh([deal(2), deal(3)])).toEqual([deal(3)]);
  });

  it("keeps remembering a listing that skips a snapshot", () => {
    const tracker = createDealTracker();

    tracker.takeFresh([deal(1)]);
    tracker.takeFresh([]);

    expect(tracker.takeFresh([deal(1)])).toEqual([]);
  });

  it("forgets listings after the longest possible auction duration", () => {
    const tracker = createDealTracker();

    tracker.takeFresh([deal(1)]);
    vi.advanceTimersByTime(49 * 60 * 60_000);
    tracker.takeFresh([]);

    expect(tracker.takeFresh([deal(1)])).toEqual([deal(1)]);
  });
});
