import type { ProfessionNeeds } from "./recipe-book.ts";

import { describe, expect, it } from "vitest";

import { syncWatchlist } from "./sync.ts";

const SPELLTHREAD = { id: 258123, name: "Pattern: Sunfire Silk Spellthread", commodity: false };
const CUSHION = {
  id: 258131,
  name: "Pattern: Luxurious Silvermoon Lounge Cushion",
  commodity: false,
};
const SKEWERS = { id: 278331, name: "Recipe: Sweet-And-Sour Skewers", commodity: true };
const KNOWN_THREAD = { id: 100, note: "Pattern: Known Thread" };

const NEEDS: ProfessionNeeds[] = [
  { profession: "Tailoring", unlearnt: [SPELLTHREAD, CUSHION], learntItemIds: new Set([100]) },
  { profession: "Cooking", unlearnt: [SKEWERS], learntItemIds: new Set() },
];

const WATCHLIST = {
  characters: ["Erenndriel-Ravencrest"],
  items: {
    Tailoring: {
      Midnight: [{ id: 258123, note: SPELLTHREAD.name, maxPrice: 60000 }, KNOWN_THREAD],
      "The War Within": [{ id: 5 }],
    },
    Herbs: [{ id: 210796, commodity: true }],
  },
};

const sync = (watchlist: unknown = WATCHLIST, archive?: unknown) =>
  syncWatchlist({ watchlist, archive, needs: NEEDS, expansion: "Midnight" });

describe("syncWatchlist", () => {
  it("adds unlearnt recipes and archives learnt ones, under profession then expansion", () => {
    expect(sync()).toEqual({
      watchlist: {
        characters: ["Erenndriel-Ravencrest"],
        items: {
          Tailoring: {
            Midnight: [
              { id: 258123, note: SPELLTHREAD.name, maxPrice: 60000 },
              { id: CUSHION.id, note: CUSHION.name },
            ],
            "The War Within": [{ id: 5 }],
          },
          Herbs: [{ id: 210796, commodity: true }],
          Cooking: { Midnight: [{ id: SKEWERS.id, note: SKEWERS.name, commodity: true }] },
        },
      },
      archive: { items: { Tailoring: { Midnight: [KNOWN_THREAD] } } },
      changes: [
        { profession: "Tailoring", added: [CUSHION.name], archived: [KNOWN_THREAD.note] },
        { profession: "Cooking", added: [SKEWERS.name], archived: [] },
      ],
    });
  });

  it("changes nothing when run again", () => {
    const first = sync();
    const second = sync(first.watchlist, first.archive);

    expect(second.watchlist).toEqual(first.watchlist);
    expect(second.archive).toEqual(first.archive);
    expect(second.changes.every(({ added, archived }) => !added.length && !archived.length)).toBe(
      true,
    );
  });

  it("archives a recipe once", () => {
    const watchlist = { items: { Tailoring: { Midnight: [KNOWN_THREAD] } } };
    const archive = { items: { Tailoring: { Midnight: [KNOWN_THREAD] } } };

    expect(sync(watchlist, archive).archive).toEqual(archive);
  });

  it("leaves the files it was given untouched", () => {
    const watchlist = structuredClone(WATCHLIST);

    sync(watchlist);

    expect(watchlist).toEqual(WATCHLIST);
  });

  it("needs the items grouped", () => {
    expect(() => sync({ items: [{ id: 1 }] })).toThrow(
      "Group the watchlist's items by profession, then expansion, to sync recipes",
    );
  });
});
