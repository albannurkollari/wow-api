import type { Detail, Report } from "../notify/types.ts";
import type { Listing } from "./deals.ts";
import type { PriceHistory } from "./price-history.ts";
import type { WatchedItem } from "./watchlist.ts";

import { describe, expect, it, vi } from "vitest";

import { SNAPSHOT_TIMES, createFakeClient } from "../blizzard/api.fixture.ts";
import { useFakeClock } from "../clock.fixture.ts";
import { firstCallOrder, nthCall } from "../mock.fixture.ts";
import {
  CONNECTED_REALMS,
  COPPER,
  ITEMS,
  NAMES,
  WATCHED,
  buildAuction,
  buildAuctionSnapshot,
} from "./auctions.fixture.ts";
import { MIN_RECORDED_LOWS } from "./prices.ts";
import { createReporter } from "./reporter.ts";
import { MIN_SWEEP_INTERVAL_MS, createAuctionWatcher } from "./watcher.ts";

const BLACKROCK = "/connected-realm/581/auctions";
const DENTARG = "/connected-realm/1084/auctions";
const CREDIT = "Data from Blizzard Entertainment";

// Enough recorded lows that the usual price is 30,000g, so the default 30% discount buys at 21,000g.
const USUAL_PRICES = new Map<number, number>([
  [ITEMS.spellthread, 30_000],
  [ITEMS.mycobloom, 20],
]);
const SPELLTHREAD_URL = "https://www.wowhead.com/item=258123";

const listing = (id: number, buyout: number) => buildAuction({ id, buyout });

const setup = (watchlist: WatchedItem[] = [WATCHED.spellthread]) => {
  const { client, get, queue } = createFakeClient();
  const notify = vi.fn<(report: Report) => Promise<void>>(async () => {});
  /** The nth report sent, told at the given detail. */
  const sent = (index: number, detail: Detail = "verbose") => nthCall(notify, index)[0](detail);
  const log = vi.fn<(message: string) => void>();
  const onSnapshot = vi.fn<(lastModified: string | undefined) => Promise<void>>(async () => {});
  const onSweep = vi.fn<
    (
      listings: readonly Listing[],
      lastModified: string | undefined,
      auctionCounts: ReadonlyMap<number, number>,
    ) => Promise<void>
  >(async () => {});
  const history = {
    // An item with no usual price here has no recorded lows, so its listings set its usual price.
    recordedLowsOf: vi.fn<PriceHistory["recordedLowsOf"]>((itemId) => {
      const usual = USUAL_PRICES.get(itemId);
      return usual === undefined ? [] : Array(MIN_RECORDED_LOWS).fill(usual);
    }),
    record: vi.fn<PriceHistory["record"]>(async () => {}),
  };
  const watcher = createAuctionWatcher({
    client,
    watchlist,
    connectedRealms: CONNECTED_REALMS,
    reporter: createReporter(NAMES),
    notify,
    history,
    onSnapshot,
    onSweep,
    log,
  });

  return { watcher, get, notify, sent, log, onSnapshot, onSweep, history, queue };
};

describe("createAuctionWatcher", () => {
  useFakeClock();

  it("sweeps every connected realm on a new snapshot and sends what is worth knowing", async () => {
    const { watcher, notify, sent, queue } = setup();
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, COPPER.bargain)]));
    queue(DENTARG, buildAuctionSnapshot([listing(2, 250_000_000), listing(3, COPPER.market)]));

    expect(await watcher.check()).toBe(true);

    expect(notify).toHaveBeenCalledTimes(1);
    expect(sent(0)).toEqual({
      title: "🔔 1 new · 1 item",
      sections: [
        {
          heading: "Other",
          divider: "─".repeat(24),
          lines: [
            {
              text: "Sunfire Silk Spellthread",
              url: SPELLTHREAD_URL,
              prefix: "🆕 🔥🔥",
              suffix: " (M: 30k, L: 30k)",
              details: [
                "**where:** Blackrock | Dentarg",
                "**price:** 2,001g | 25k",
                "**cheaper by:** −93% | −16%",
              ],
            },
          ],
        },
      ],
      footer: CREDIT,
    });
  });

  it("records each item's cheapest listing after judging the snapshot by the lows before it", async () => {
    const { watcher, history, queue } = setup();
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, COPPER.bargain)]));
    queue(DENTARG, buildAuctionSnapshot([listing(2, COPPER.market)]));

    await watcher.check();

    expect(history.record).toHaveBeenCalledWith([
      expect.objectContaining({
        item: WATCHED.spellthread,
        cheapest: expect.objectContaining({ auctionId: 1 }),
      }),
    ]);
    expect(firstCallOrder(history.recordedLowsOf)).toBeLessThan(firstCallOrder(history.record));
  });

  it("still alerts when the lows can't be recorded", async () => {
    const { watcher, notify, log, history, queue } = setup();
    history.record.mockRejectedValueOnce(new Error("disk full"));
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, COPPER.bargain)]));
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();

    expect(log).toHaveBeenCalledWith("⚠️ Could not record the lowest prices: Error: disk full");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("hands over every listing of the snapshot once it is swept, and alerts if that fails", async () => {
    const { watcher, notify, log, onSweep, queue } = setup();
    onSweep.mockRejectedValueOnce(new Error("disk full"));
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, COPPER.bargain)]));
    queue(DENTARG, buildAuctionSnapshot([listing(2, COPPER.market)]));

    await watcher.check();

    expect(onSweep).toHaveBeenCalledWith(
      [expect.objectContaining({ auctionId: 1 }), expect.objectContaining({ auctionId: 2 })],
      SNAPSHOT_TIMES.current,
      new Map([
        [581, 1],
        [1084, 1],
      ]),
    );
    expect(log).toHaveBeenCalledWith("⚠️ Could not save the sweep: Error: disk full");
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("only asks the sentinel realm whether anything changed until a new snapshot appears", async () => {
    const { watcher, get, queue } = setup();
    queue(BLACKROCK, buildAuctionSnapshot([]), { status: 304 });
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();
    vi.advanceTimersByTime(MIN_SWEEP_INTERVAL_MS);
    get.mockClear();

    expect(await watcher.check()).toBe(false);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(BLACKROCK, {
      namespace: "dynamic",
      ifModifiedSince: SNAPSHOT_TIMES.current,
    });
  });

  it("reports each new snapshot once, before sweeping it", async () => {
    const { watcher, get, onSnapshot, queue } = setup();
    queue(BLACKROCK, buildAuctionSnapshot([]), { status: 304 });
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();
    vi.advanceTimersByTime(MIN_SWEEP_INTERVAL_MS);
    await watcher.check();

    expect(onSnapshot).toHaveBeenCalledTimes(1);
    expect(onSnapshot).toHaveBeenCalledWith(SNAPSHOT_TIMES.current);
    expect(firstCallOrder(onSnapshot)).toBeLessThan(get.mock.invocationCallOrder[1] ?? 0);
  });

  /** Two snapshots on Blackrock, the second holding `next`; Dentarg stays empty. */
  const sweepTwice = async (
    { watcher, queue }: ReturnType<typeof setup>,
    first: ReturnType<typeof listing>[],
    next: ReturnType<typeof listing>[],
  ) => {
    queue(BLACKROCK, buildAuctionSnapshot(first), buildAuctionSnapshot(next, SNAPSHOT_TIMES.next));
    queue(DENTARG, buildAuctionSnapshot([]), buildAuctionSnapshot([], SNAPSHOT_TIMES.next));

    await watcher.check();
    vi.advanceTimersByTime(MIN_SWEEP_INTERVAL_MS);
    await watcher.check();
  };

  it("does not report the same listing twice", async () => {
    const watch = setup();

    await sweepTwice(
      watch,
      [listing(1, COPPER.bargain)],
      [listing(1, COPPER.bargain), listing(4, 100_000_000)],
    );

    expect(watch.notify).toHaveBeenCalledTimes(1);
  });

  it("reports a hunted recipe's new cheapest listing", async () => {
    const watch = setup();

    await sweepTwice(
      watch,
      [listing(1, COPPER.bargain)],
      [listing(1, COPPER.bargain), listing(4, 15_000_000)],
    );

    expect(watch.notify).toHaveBeenCalledTimes(2);
    expect(watch.sent(1).sections[0]?.lines).toEqual([
      {
        text: "Sunfire Silk Spellthread",
        url: SPELLTHREAD_URL,
        prefix: "🆕 🔥🔥",
        suffix: " (M: 30k, L: 30k)",
        details: ["**where:** Blackrock", "**price:** 1,500g", "**cheaper by:** −95%"],
      },
    ]);
  });

  it("reports a hunted recipe even over its usual price, the way a high-priority one is hunted", async () => {
    const { watcher, sent, queue } = setup([{ ...WATCHED.spellthread, importance: 3 }]);
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, 330_000_000), listing(2, 400_000_000)]));
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();

    expect(sent(0, "thin").sections[0]?.lines).toEqual([
      {
        bullet: "⭐",
        prefix: "🆕",
        text: "Sunfire Silk Spellthread",
        url: SPELLTHREAD_URL,
        suffix: " (M: 30k)",
        details: ["**where:** Blackrock", "**price:** 33k", "**cheaper by:** +10%"],
      },
    ]);
  });

  it("lists every watched item's price once something new sends a report, low priority last", async () => {
    const pvp = {
      id: 5,
      note: "Pattern: Thalassian Competitor's Cloth Hood",
      discount: 30,
      commodity: false,
      importance: 1 as const,
    };
    const { watcher, sent, queue } = setup([pvp, { ...WATCHED.spellthread, importance: 3 }]);
    // The PvP recipe sits at its usual price, so only the Spellthread sets the report off.
    queue(
      BLACKROCK,
      buildAuctionSnapshot([
        buildAuction({ id: 1, item: { id: pvp.id }, buyout: 3_000_000 }),
        listing(2, 330_000_000),
      ]),
    );
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();

    expect(sent(0, "thin")).toEqual(
      expect.objectContaining({
        title: "🔔 1 new · 2 items",
        sections: [
          {
            heading: "Other",
            divider: "─".repeat(24),
            lines: [
              expect.objectContaining({
                bullet: "⭐",
                prefix: "🆕",
                text: "Sunfire Silk Spellthread",
              }),
              {
                bullet: "◦",
                text: "Item 5",
                url: "https://www.wowhead.com/item=5",
                // Its only listing is its usual price.
                suffix: " (M: 300g)",
                details: ["**where:** Blackrock", "**price:** 300g", "**cheaper by:** ±0%"],
              },
            ],
          },
        ],
      }),
    );
  });

  it("sends nothing when a low-importance recipe isn't under its discount", async () => {
    const { watcher, notify, queue } = setup([{ ...WATCHED.spellthread, importance: 1 }]);
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, 210_010_000)]));
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();

    expect(notify).not.toHaveBeenCalled();
  });

  it("skips a realm that fails and still reports the rest", async () => {
    const { watcher, notify, log, queue } = setup();
    queue(BLACKROCK, buildAuctionSnapshot([listing(1, COPPER.bargain)]));

    await watcher.check();

    expect(log).toHaveBeenCalledWith(
      `⚠️ Skipped ${DENTARG}: Error: No response queued for ${DENTARG}`,
    );
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it("never sweeps twice within the minimum interval", async () => {
    const { watcher, get, queue } = setup();
    queue(BLACKROCK, buildAuctionSnapshot([]));
    queue(DENTARG, buildAuctionSnapshot([]));

    await watcher.check();
    get.mockClear();
    vi.advanceTimersByTime(MIN_SWEEP_INTERVAL_MS - 1);

    expect(await watcher.check()).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it("watches only the commodity market when every item is a commodity", async () => {
    const { watcher, get, sent, queue } = setup([WATCHED.mycobloom]);
    queue(
      "/auctions/commodities",
      buildAuctionSnapshot([
        buildAuction({ item: { id: ITEMS.mycobloom }, quantity: 200, unit_price: 120_000 }),
      ]),
    );

    await watcher.check();

    expect(get).toHaveBeenCalledTimes(1);
    expect(sent(0).sections[0]).toEqual(
      expect.objectContaining({
        lines: [
          {
            prefix: "🆕",
            text: "Mycobloom",
            url: "https://www.wowhead.com/item=210796",
            suffix: " (M: 20g, L: 20g)",
            details: ["**where:** the commodity market", "**price:** 12g", "**cheaper by:** −40%"],
          },
        ],
      }),
    );
  });
});
