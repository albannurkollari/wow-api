import type { BlizzardClient } from "../blizzard/client.ts";
import type { Report } from "../notify/types.ts";
import type { Auction, AuctionSource, Listing } from "./deals.ts";
import type { PriceHistory } from "./price-history.ts";
import type { Reporter } from "./reporter.ts";
import type { WatchedItem } from "./watchlist.ts";

import { createDealTracker, findReportable, findListings, summarizeMarkets } from "./deals.ts";

type ConnectedRealm = { id: number; realms: readonly string[] };
type Source = AuctionSource & { path: string; itemIds: ReadonlySet<number> };

type WatcherOptions = {
  client: BlizzardClient;
  watchlist: WatchedItem[];
  connectedRealms: readonly ConnectedRealm[];
  reporter: Pick<Reporter, "prices">;
  notify: (report: Report) => Promise<void>;
  history: Pick<PriceHistory, "recordedLowsOf" | "record">;
  /** Called with each new snapshot's Last-Modified time, before the sweep. */
  onSnapshot?: (lastModified: string | undefined) => Promise<void>;
  /** Called with every listing of the watched items once a snapshot is swept. */
  onSweep?: (listings: readonly Listing[], lastModified: string | undefined) => Promise<void>;
  log?: (message: string) => void;
};

// Snapshots come about once an hour; this floor caps the cost if that ever changes.
export const MIN_SWEEP_INTERVAL_MS = 10 * 60_000;

export const createAuctionWatcher = ({
  client,
  watchlist,
  connectedRealms,
  reporter,
  notify,
  history,
  onSnapshot,
  onSweep,
  log = console.log,
}: WatcherOptions) => {
  const idsOf = (items: WatchedItem[]) => new Set(items.map(({ id }) => id));
  const realmItems = idsOf(watchlist.filter(({ commodity }) => !commodity));
  const commodityItems = idsOf(watchlist.filter(({ commodity }) => commodity));
  const sources: Source[] = [
    ...(realmItems.size
      ? connectedRealms.map(({ id, realms }) => ({
          path: `/connected-realm/${id}/auctions`,
          connectedRealmId: id,
          realms,
          itemIds: realmItems,
        }))
      : []),
    ...(commodityItems.size
      ? [{ path: "/auctions/commodities", realms: [], itemIds: commodityItems }]
      : []),
  ];
  // Every connected realm gets a new snapshot at the same moment, so one of them is enough to watch.
  const [sentinel, ...others] = sources;
  if (!sentinel) throw new Error("The watchlist has nothing to watch");
  const tracker = createDealTracker();
  let lastSnapshot: string | undefined;
  let lastSweepAt = Number.NEGATIVE_INFINITY;

  const fetchAuctions = (source: Source, ifModifiedSince?: string) =>
    client.get<{ auctions?: Auction[] }>(source.path, { namespace: "dynamic", ifModifiedSince });

  const listingsIn = (source: Source, auctions: Auction[] = []) =>
    findListings(auctions, source.itemIds, source);

  const sweepOthers = async (): Promise<Listing[]> => {
    const results = await Promise.all(
      others.map(async (source) => {
        try {
          const response = await fetchAuctions(source);
          return response.status === 200 ? listingsIn(source, response.data.auctions) : [];
        } catch (error) {
          log(`⚠️ Skipped ${source.path}: ${String(error)}`);
          return [];
        }
      }),
    );

    return results.flat();
  };

  return {
    /** Returns whether a new snapshot was found and swept. */
    check: async () => {
      if (Date.now() - lastSweepAt < MIN_SWEEP_INTERVAL_MS) return false;

      const response = await fetchAuctions(sentinel, lastSnapshot);
      if (response.status === 304) return false;

      lastSweepAt = Date.now();
      lastSnapshot = response.lastModified;
      await onSnapshot?.(lastSnapshot);

      const listings = [...listingsIn(sentinel, response.data.auctions), ...(await sweepOthers())];
      // Judged by the lows recorded before this snapshot, so a new low can't soften its own verdict.
      const markets = summarizeMarkets(watchlist, listings, history.recordedLowsOf);
      const deals = findReportable(markets);
      const fresh = tracker.takeFresh(deals);
      await history
        .record(markets)
        .catch((error: unknown) => log(`⚠️ Could not record the lowest prices: ${String(error)}`));
      await onSweep?.(listings, lastSnapshot).catch((error: unknown) =>
        log(`⚠️ Could not save the sweep: ${String(error)}`),
      );

      log(
        `📦 Snapshot ${lastSnapshot ?? "(undated)"}: ${listings.length} listing(s) of watched items, ${deals.length} worth reporting, ${fresh.length} new`,
      );
      // Only something new sends a report, but the report always tells every price.
      const report = fresh.length ? reporter.prices(listings, markets, fresh) : undefined;
      if (report) await notify(report);

      return true;
    },
  };
};
