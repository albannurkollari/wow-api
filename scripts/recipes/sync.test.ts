import type { ProfessionNeeds } from "./recipe-book.ts";

import { describe, expect, it } from "vitest";

import { archiveItems, mergeNeeds, syncWatchlist, watchedItems } from "./sync.ts";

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

  it("leaves an archived recipe archived, learnt or not", () => {
    const archive = { items: { Cooking: { Midnight: [{ id: SKEWERS.id, note: SKEWERS.name }] } } };

    expect(sync(WATCHLIST, archive).watchlist.items.Cooking).toEqual({ Midnight: [] });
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

describe("mergeNeeds", () => {
  const SKEWERS_TWIN = { id: 275273, name: SKEWERS.name, commodity: false };

  it("leaves out a recipe any character has learnt, whatever order they come in", () => {
    const needs = [
      {
        profession: "Cooking",
        unlearnt: [SKEWERS, SKEWERS_TWIN],
        learntItemIds: new Set<number>(),
      },
      {
        profession: "Cooking",
        unlearnt: [],
        learntItemIds: new Set([SKEWERS.id, SKEWERS_TWIN.id]),
      },
    ];

    expect(mergeNeeds(needs)).toEqual([
      {
        profession: "Cooking",
        unlearnt: [],
        learntItemIds: new Set([SKEWERS.id, SKEWERS_TWIN.id]),
      },
    ]);
    expect(mergeNeeds(needs.toReversed())).toEqual(mergeNeeds(needs));
  });

  it("lists a recipe several characters lack once", () => {
    expect(
      mergeNeeds([
        { profession: "Tailoring", unlearnt: [SPELLTHREAD], learntItemIds: new Set([100]) },
        { profession: "Tailoring", unlearnt: [SPELLTHREAD, CUSHION], learntItemIds: new Set() },
        { profession: "Cooking", unlearnt: [SKEWERS], learntItemIds: new Set() },
      ]),
    ).toEqual([
      { profession: "Tailoring", unlearnt: [SPELLTHREAD, CUSHION], learntItemIds: new Set([100]) },
      { profession: "Cooking", unlearnt: [SKEWERS], learntItemIds: new Set() },
    ]);
  });

  it("counts what other characters know, but only in professions being synced", () => {
    expect(
      mergeNeeds(
        [{ profession: "Cooking", unlearnt: [SKEWERS], learntItemIds: new Set() }],
        [
          { profession: "Cooking", learntItemIds: new Set([SKEWERS.id]) },
          { profession: "Fishing", learntItemIds: new Set([244816]) },
        ],
      ),
    ).toEqual([{ profession: "Cooking", unlearnt: [], learntItemIds: new Set([SKEWERS.id]) }]);
  });
});

describe("watchedItems", () => {
  it("lists every watched item with the groups it sits in", () => {
    expect(watchedItems(WATCHLIST)).toEqual([
      { id: 258123, label: `${SPELLTHREAD.name} · Tailoring / Midnight` },
      { id: 100, label: `${KNOWN_THREAD.note} · Tailoring / Midnight` },
      { id: 5, label: "Item 5 · Tailoring / The War Within" },
      { id: 210796, label: "Item 210796 · Herbs" },
    ]);
  });
});

describe("archiveItems", () => {
  const TWIN = { id: 275273, note: SKEWERS.name };
  const WATCHED = {
    characters: ["Erenndriel-Ravencrest"],
    items: {
      Cooking: { Midnight: [{ id: SKEWERS.id, note: SKEWERS.name, maxPrice: 29000 }, TWIN] },
      Herbs: [{ id: 210796 }],
    },
  };

  it("moves the picked items to the same groups of the archive, with every item teaching their recipe", () => {
    const archive = { items: { Tailoring: { Midnight: [KNOWN_THREAD] } } };

    expect(archiveItems(WATCHED, archive, new Set([TWIN.id]))).toEqual({
      watchlist: {
        characters: ["Erenndriel-Ravencrest"],
        items: { Cooking: { Midnight: [] }, Herbs: [{ id: 210796 }] },
      },
      archive: {
        items: {
          Tailoring: { Midnight: [KNOWN_THREAD] },
          Cooking: { Midnight: [{ id: SKEWERS.id, note: SKEWERS.name, maxPrice: 29000 }, TWIN] },
        },
      },
      moved: [SKEWERS.name, SKEWERS.name],
    });
  });

  it("moves an item without a note alone", () => {
    const { watchlist, archive } = archiveItems(WATCHED, undefined, new Set([210796]));

    expect(watchlist.items).toEqual({ ...WATCHED.items, Herbs: [] });
    expect(archive.items).toEqual({ Herbs: [{ id: 210796 }] });
  });

  it("archives nothing when nothing is picked", () => {
    expect(archiveItems(WATCHED, undefined, new Set()).moved).toEqual([]);
  });
});
