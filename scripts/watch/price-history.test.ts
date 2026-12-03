import type { ItemMarket } from "./deals.ts";

import { readFile, writeFile } from "node:fs/promises";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useFakeClock } from "../clock.fixture.ts";
import { useTempDir } from "../temp-dir.fixture.ts";
import { ITEMS, PLACES, WATCHED, buildListing } from "./auctions.fixture.ts";
import { loadPriceHistory } from "./price-history.ts";

const SEEN_AT = new Date("2026-11-15T10:22:40.000Z");
const HEADER = "seen_at,item_id,auction_id,price,realm,listings";

const spellthreadAt = (auctionId: number, price: number): ItemMarket => {
  const cheapest = buildListing({ ...PLACES.dentargTarrenMill, auctionId, price });
  return { item: WATCHED.spellthread, listings: [cheapest, buildListing()], cheapest };
};
const noMycobloom: ItemMarket = { item: WATCHED.mycobloom, listings: [] };

describe("loadPriceHistory", () => {
  useFakeClock();
  const pathTo = useTempDir("price-history-");

  let filePath: string;
  const readRows = async () => (await readFile(filePath, "utf-8")).trimEnd().split("\n");

  beforeEach(() => {
    vi.setSystemTime(SEEN_AT);
    filePath = pathTo("lowest-prices.csv");
  });

  it("starts empty without a file", async () => {
    const history = await loadPriceHistory(filePath);

    expect(history.recordedLowsOf(ITEMS.spellthread)).toEqual([]);
  });

  it("records each item's cheapest listing with when, where and among how many", async () => {
    const history = await loadPriceHistory(filePath);

    await history.record([spellthreadAt(7, 2000.88), noMycobloom]);

    expect(await readRows()).toEqual([
      HEADER,
      "2026-11-15T10:22:40.000Z,258123,7,2000.88,dentarg/tarren-mill,2",
    ]);
    expect(history.recordedLowsOf(ITEMS.spellthread)).toEqual([2000.88]);
  });

  it("records a cheapest listing once, however many snapshots it stays up for", async () => {
    const history = await loadPriceHistory(filePath);

    await history.record([spellthreadAt(7, 2000.88)]);
    await history.record([spellthreadAt(7, 2000.88)]);
    await history.record([spellthreadAt(8, 3000)]);

    expect(await readRows()).toHaveLength(3);
    expect(history.recordedLowsOf(ITEMS.spellthread)).toEqual([2000.88, 3000]);
  });

  it("picks up where it left off after a restart", async () => {
    await (await loadPriceHistory(filePath)).record([spellthreadAt(7, 2000.88)]);

    const history = await loadPriceHistory(filePath);
    await history.record([spellthreadAt(7, 2000.88)]);

    expect(await readRows()).toHaveLength(2);
    expect(history.recordedLowsOf(ITEMS.spellthread)).toEqual([2000.88]);
  });

  it("records the commodity market by name", async () => {
    const cheapest = buildListing({
      ...PLACES.commodityMarket,
      itemId: ITEMS.mycobloom,
      price: 12,
    });
    const history = await loadPriceHistory(filePath);

    await history.record([{ item: WATCHED.mycobloom, listings: [cheapest], cheapest }]);

    expect((await readRows())[1]).toBe("2026-11-15T10:22:40.000Z,210796,1,12,commodities,1");
  });

  it("skips rows it can't read", async () => {
    await writeFile(
      filePath,
      `${HEADER}\nnot,a,row\n2026-11-15T10:22:40.000Z,258123,7,2000.88,blackrock,2\n`,
    );

    const history = await loadPriceHistory(filePath);

    expect(history.recordedLowsOf(ITEMS.spellthread)).toEqual([2000.88]);
  });
});
