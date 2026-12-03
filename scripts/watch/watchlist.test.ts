import { describe, expect, it } from "vitest";

import { ITEMS, WATCHED } from "./auctions.fixture.ts";
import { parseWatchlist } from "./watchlist.ts";

const NEEDS_ITEMS = 'The watchlist needs at least one item in "items"';
const BAD_ID = "items[0].id must be a positive whole item ID";
const BAD_COMMODITY = "items[0].commodity must be true or false";
const BAD_DISCOUNT = "items[0].discount must be a percentage between 0 and 100";
const BAD_IMPORTANCE = "items[0].importance must be 1 (low), 2 (medium) or 3 (high)";

describe("parseWatchlist", () => {
  it("reads items and treats them as realm auctions by default", () => {
    const watchlist = parseWatchlist({
      items: [
        { id: ITEMS.spellthread, note: "Pattern: Sunfire Silk Spellthread" },
        { id: ITEMS.mycobloom, commodity: true },
      ],
    });

    expect(watchlist).toEqual([WATCHED.spellthread, WATCHED.mycobloom]);
  });

  it("reads a discount of its own, and ignores a price limit, which no longer holds a listing back", () => {
    const watchlist = parseWatchlist({ items: [{ id: 1, maxPrice: 500, discount: 50 }] });

    expect(watchlist).toEqual([{ id: 1, discount: 50, commodity: false }]);
  });

  it("reads an optional importance", () => {
    const watchlist = parseWatchlist({ items: [{ id: 1, importance: 3 }] });

    expect(watchlist).toEqual([{ id: 1, discount: 30, commodity: false, importance: 3 }]);
  });

  it("reads items grouped under any names, such as profession then expansion", () => {
    const watchlist = parseWatchlist({
      items: {
        Tailoring: {
          Midnight: [{ id: ITEMS.spellthread, note: "Pattern: Sunfire Silk Spellthread" }],
        },
        Herbs: [{ id: ITEMS.mycobloom, commodity: true }],
      },
    });

    // The outermost group, such as the profession, is what alerts sort items by.
    expect(watchlist).toEqual([
      { ...WATCHED.spellthread, group: "Tailoring" },
      { ...WATCHED.mycobloom, group: "Herbs" },
    ]);
  });

  it("names the group of an invalid item", () => {
    expect(() =>
      parseWatchlist({ items: { Tailoring: { Midnight: [{ id: 1, discount: 0 }] } } }),
    ).toThrow("items.Tailoring.Midnight[0].discount must be a percentage between 0 and 100");
  });

  it.each([
    [null, NEEDS_ITEMS],
    [{ items: [] }, NEEDS_ITEMS],
    [{ items: { Tailoring: { Midnight: [] } } }, NEEDS_ITEMS],
    [
      { items: { Tailoring: "Pattern: Sunfire Silk Spellthread" } },
      "items.Tailoring must be a list of items or groups of them",
    ],
    [{ items: [{ id: "258123" }] }, BAD_ID],
    [{ items: [{ id: 1.5 }] }, BAD_ID],
    [{ items: [{ id: 1, discount: 0 }] }, BAD_DISCOUNT],
    [{ items: [{ id: 1, discount: 100 }] }, BAD_DISCOUNT],
    [{ items: [{ id: 1, commodity: "yes" }] }, BAD_COMMODITY],
    [{ items: [{ id: 1, note: 5 }] }, "items[0].note must be text"],
    [{ items: [{ id: 1, importance: 4 }] }, BAD_IMPORTANCE],
    [{ items: [{ id: 1, importance: "high" }] }, BAD_IMPORTANCE],
  ])("rejects %j", (raw, message) => {
    expect(() => parseWatchlist(raw)).toThrow(message);
  });
});
