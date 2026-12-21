import type { AccountCharacter } from "../blizzard/account.ts";
import type { Detail, LinkedLine } from "../notify/types.ts";
import type { Listing, ItemMarket } from "./deals.ts";
import type { Names } from "./reporter.ts";
import type { WatchedItem } from "./watchlist.ts";

import { describe, expect, it } from "vitest";

import { ITEMS, NAMES, PLACES, WATCHED, buildListing } from "./auctions.fixture.ts";
import { summarizeMarkets } from "./deals.ts";
import { MIN_RECORDED_LOWS } from "./prices.ts";
import { createReporter } from "./reporter.ts";

const CREDIT = "Data from Blizzard Entertainment";

const characterOn = (realm: string, name: string, level: number): AccountCharacter => ({
  name,
  realm,
  realmName: realm,
  level,
  className: "Mage",
});
// Two on different realms of one connected realm, the highest on the realm the listing isn't named after.
const CHARACTERS = [
  characterOn("tarren-mill", "Alt", 20),
  characterOn("dentarg", "Main", 60),
  characterOn("ravencrest", "Elsewhere", 90),
];
const UNKNOWN_ITEM = 3;

const marketOf = (item: WatchedItem, usual: number, lowestRecorded?: number): ItemMarket => ({
  item,
  listings: [],
  usual: { price: usual, basis: "recorded", count: 10 },
  lowestRecorded,
});

const TAILORING_ITEM = { id: UNKNOWN_ITEM, discount: 30, commodity: false, group: "Tailoring" };

const MARKETS = [
  marketOf({ ...WATCHED.spellthread, group: "Tailoring" }, 6000, 1800),
  marketOf({ ...WATCHED.mycobloom, group: "Herbalism" }, 20),
  marketOf(TAILORING_ITEM, 400),
];

const wowheadUrl = (id: number) => `https://www.wowhead.com/item=${id}`;

const reportDeals = (
  listings: readonly Listing[],
  {
    markets = MARKETS,
    detail = "verbose",
    names = NAMES,
    fresh = [],
  }: {
    markets?: readonly ItemMarket[];
    detail?: Detail;
    names?: Names;
    fresh?: readonly Listing[];
  } = {},
) => createReporter(names).prices(listings, markets, fresh)?.(detail);

const firstLines = (deals: readonly Listing[], options?: Parameters<typeof reportDeals>[1]) =>
  reportDeals(deals, options)?.sections[0]?.lines ?? [];

const MIXED_DEALS = [
  buildListing({ auctionId: 1 }),
  buildListing({ ...PLACES.dentargTarrenMill, auctionId: 2, price: 2500 }),
  buildListing({ ...PLACES.dentargTarrenMill, auctionId: 3, itemId: UNKNOWN_ITEM, price: 100 }),
  buildListing({ auctionId: 5, itemId: UNKNOWN_ITEM, price: 90 }),
  buildListing({
    ...PLACES.commodityMarket,
    auctionId: 4,
    itemId: ITEMS.mycobloom,
    price: 12,
    quantity: 200,
  }),
];

const SPELLTHREAD_URL = wowheadUrl(ITEMS.spellthread);
const DIVIDER = "─".repeat(24);
const where = (...places: string[]) => `**where:** ${places.join(" | ")}`;
const price = (...prices: string[]) => `**price:** ${prices.join(" | ")}`;
const cheaperBy = (...cuts: string[]) => `**cheaper by:** ${cuts.join(" | ")}`;
const chars = (...names: string[]) => `**chars:** ${names.join(" | ")}`;

describe("createReporter().prices", () => {
  it("tells each item's place, price, cut and the player's character there on rows of their own", () => {
    const report = createReporter(NAMES, CHARACTERS).prices(
      [buildListing({ ...PLACES.dentargTarrenMill, price: 3000 })],
      MARKETS,
      [],
    )?.("thin");

    expect(report?.sections[0]?.lines).toEqual([
      {
        text: "Sunfire Silk Spellthread",
        url: SPELLTHREAD_URL,
        suffix: " (M: 6,000g)",
        details: [where("Dentarg"), price("3,000g"), cheaperBy("−50%"), chars("Main +1")],
      },
    ]);
  });

  it("names up to three auction houses, each at its cheapest, the cheapest first", () => {
    const [line] = firstLines(
      [
        buildListing({ auctionId: 1, price: 2001 }),
        buildListing({ auctionId: 2, price: 1900 }),
        buildListing({ ...PLACES.dentargTarrenMill, auctionId: 3, price: 2500 }),
        buildListing({
          connectedRealmId: 3391,
          realms: ["argent-dawn"],
          auctionId: 4,
          price: 9000,
        }),
        buildListing({ ...PLACES.gordunni, auctionId: 5, price: 6600 }),
      ],
      { detail: "thin" },
    );

    expect((line as LinkedLine).details).toEqual([
      where("Blackrock", "Dentarg", "Гордунни (Gordunni)"),
      price("1,900g", "2,500g", "6,600g"),
      cheaperBy("−68%", "−58%", "+10%"),
    ]);
  });

  it("leads with the Russian name when any of the places is Russian, where only it finds the recipe", () => {
    const [line] = firstLines([
      buildListing({ auctionId: 1, price: 1000 }),
      buildListing({ ...PLACES.gordunni, auctionId: 2 }),
    ]);

    expect((line as LinkedLine).text).toBe(
      "чародейская шелковая нить солнечного огня (Sunfire Silk Spellthread)",
    );
  });

  it(`picks, at one price, the auction house where a character of the player's can buy`, () => {
    const report = createReporter(NAMES, CHARACTERS).prices(
      [
        buildListing({ auctionId: 1, price: 3000 }),
        buildListing({ ...PLACES.dentargTarrenMill, auctionId: 2, price: 3000 }),
      ],
      MARKETS,
      [],
    )?.("thin");

    expect((report?.sections[0]?.lines[0] as LinkedLine | undefined)?.details).toEqual([
      where("Dentarg", "Blackrock"),
      price("3,000g", "3,000g"),
      cheaperBy("−50%", "−50%"),
      chars("Main +1", "❓"),
    ]);
  });

  it("names no one on the commodity market, which sells to every realm", () => {
    const report = createReporter(NAMES, [characterOn("blackrock", "Anyone", 90)]).prices(
      [buildListing({ ...PLACES.commodityMarket, itemId: ITEMS.mycobloom, price: 12 })],
      MARKETS,
      [],
    )?.("thin");

    expect((report?.sections[0]?.lines[0] as LinkedLine | undefined)?.details).toEqual([
      where("the commodity market"),
      price("12g"),
      cheaperBy("−40%"),
    ]);
  });

  it(`lists every item's cheapest price, not only the new ones, and marks the new`, () => {
    const alert = reportDeals(MIXED_DEALS, { detail: "thin", fresh: MIXED_DEALS.slice(0, 1) });

    expect(alert?.title).toBe("🔔 1 new · 3 items");
    expect(alert?.sections.flatMap(({ lines }) => lines)).toEqual([
      expect.objectContaining({ text: "Mycobloom" }),
      expect.objectContaining({ prefix: "🆕", text: "Sunfire Silk Spellthread" }),
      expect.not.objectContaining({ prefix: expect.anything() }),
    ]);
  });

  it("puts the new mark before the deal's own", () => {
    const [line] = firstLines([buildListing({ price: 1800 })], {
      detail: "normal",
      fresh: [buildListing({ price: 1800 })],
    });

    expect((line as LinkedLine).prefix).toBe("🆕 🔥🔥");
  });

  it("tells every profession in one alert, the most gold saved first", () => {
    expect(reportDeals(MIXED_DEALS)).toEqual({
      title: "🔔 0 new · 3 items",
      sections: [
        {
          heading: "Herbalism",
          divider: DIVIDER,
          lines: [
            {
              text: "Mycobloom",
              url: wowheadUrl(ITEMS.mycobloom),
              suffix: " (M: 20g)",
              details: [where("the commodity market"), price("12g"), cheaperBy("−40%")],
            },
          ],
        },
        {
          heading: "Tailoring",
          divider: DIVIDER,
          lines: [
            {
              prefix: "🔥",
              text: "Sunfire Silk Spellthread",
              url: SPELLTHREAD_URL,
              suffix: " (M: 6,000g, L: 1,800g)",
              details: [
                where("Blackrock", "Dentarg"),
                price("2,001g", "2,500g"),
                cheaperBy("−66%", "−58%"),
              ],
            },
            {
              prefix: "🔥🔥",
              text: "Item 3",
              url: wowheadUrl(UNKNOWN_ITEM),
              suffix: " (M: 400g)",
              details: [
                where("Blackrock", "Dentarg"),
                price("90g", "100g"),
                cheaperBy("−77%", "−75%"),
              ],
            },
          ],
        },
      ],
      footer: CREDIT,
    });
  });

  it("leaves the marks and the lowest out at thin detail, but keeps the usual price", () => {
    const alert = reportDeals(MIXED_DEALS, { detail: "thin" });

    expect(alert?.sections[1]?.lines).toEqual([
      expect.objectContaining({ text: "Sunfire Silk Spellthread", suffix: " (M: 6,000g)" }),
      expect.objectContaining({ text: "Item 3", suffix: " (M: 400g)" }),
    ]);
    expect(alert?.sections[1]?.lines).toEqual([
      expect.not.objectContaining({ prefix: expect.anything() }),
      expect.not.objectContaining({ prefix: expect.anything() }),
    ]);
  });

  it("adds the marks at normal detail, but not the lowest", () => {
    const alert = reportDeals(MIXED_DEALS, { detail: "normal" });

    expect(alert?.sections[1]?.lines[0]).toEqual(
      expect.objectContaining({ prefix: "🔥", suffix: " (M: 6,000g)" }),
    );
  });

  it.each([
    [4000, undefined],
    [3000, "🔥"],
    [1800, "🔥🔥"],
  ])("marks a listing at %ig, against a usual 6,000g, with %s", (price, prefix) => {
    const [line] = firstLines([buildListing({ price })]);

    expect((line as LinkedLine).prefix).toBe(prefix);
  });

  it("puts the more important recipes first, the best deals first within each, and bullets them", () => {
    const pvpItem = {
      id: 4,
      discount: 30,
      commodity: false,
      group: "Tailoring",
      importance: 1 as const,
    };

    const lines = firstLines(
      [
        buildListing({ auctionId: 1, itemId: pvpItem.id, price: 10 }),
        buildListing({ auctionId: 2 }),
        buildListing({ auctionId: 3, itemId: UNKNOWN_ITEM, price: 90 }),
      ],
      {
        markets: [
          marketOf({ ...WATCHED.spellthread, group: "Tailoring", importance: 3 }, 6000),
          marketOf(TAILORING_ITEM, 400),
          marketOf(pvpItem, 100),
        ],
      },
    );

    expect(lines).toEqual([
      expect.objectContaining({ bullet: "⭐", text: "Sunfire Silk Spellthread" }),
      expect.not.objectContaining({ bullet: expect.anything() }),
      expect.objectContaining({ bullet: "◦", text: "Item 4" }),
    ]);
  });

  it("ranks recipes saving nothing by how little they are over the usual price", () => {
    const lines = firstLines(
      [
        // 10% over a usual 6,000g, against 50% over a usual 400g.
        buildListing({ auctionId: 1, itemId: UNKNOWN_ITEM, price: 600 }),
        buildListing({ auctionId: 2, price: 6600 }),
      ],
      {
        detail: "thin",
        markets: [
          marketOf({ ...WATCHED.spellthread, group: "Tailoring" }, 6000),
          marketOf(TAILORING_ITEM, 400),
        ],
      },
    );

    expect(lines).toEqual([
      expect.objectContaining({ text: "Sunfire Silk Spellthread" }),
      expect.objectContaining({ text: "Item 3" }),
    ]);
  });

  it.each([
    [6600, "+10%"],
    [6000, "±0%"],
  ])("tells a hunted recipe at %ig, against a usual 6,000g, as %s", (gold, cut) => {
    const [line] = firstLines([buildListing({ price: gold })], { detail: "thin" });

    expect((line as LinkedLine).details).toContain(cheaperBy(cut));
  });

  it("writes 10,000g and over in thousands", () => {
    const [line] = firstLines([buildListing({ itemId: UNKNOWN_ITEM, price: 42_000.42 })], {
      markets: [marketOf(TAILORING_ITEM, 113_424.7, 25_000.01)],
    });

    expect(line).toEqual(
      expect.objectContaining({
        suffix: " (M: 113.4k, L: 25k)",
        details: [where("Blackrock"), price("42k"), cheaperBy("−62%")],
      }),
    );
  });

  it("puts a non-Russian realm first when the price is the same", () => {
    const [line] = firstLines([
      buildListing({ ...PLACES.gordunni, auctionId: 1, price: 2000 }),
      buildListing({ auctionId: 2, price: 2000 }),
    ]);

    expect((line as LinkedLine).details?.[0]).toBe(where("Blackrock", "Гордунни (Gordunni)"));
  });

  it(`falls back to the item ID, the realm slug and no usual price for what it doesn't know`, () => {
    const alert = reportDeals(
      [buildListing({ connectedRealmId: 3391, realms: ["argent-dawn"], itemId: 1 })],
      { markets: [], names: { items: new Map(), realms: new Map() } },
    );

    expect(alert).toEqual({
      title: "🔔 0 new · 1 item",
      sections: [
        {
          heading: "Other",
          divider: DIVIDER,
          lines: [
            {
              text: "Item 1",
              url: wowheadUrl(1),
              details: [where("Argent Dawn"), price("2,001g")],
            },
          ],
        },
      ],
      footer: CREDIT,
    });
  });

  it("lists every item, however many", () => {
    const deals = Array.from({ length: 23 }, (_, index) =>
      buildListing({ auctionId: index, itemId: index + 1 }),
    );

    expect(firstLines(deals, { markets: [] })).toHaveLength(23);
  });

  it("has nothing to report without listings", () => {
    expect(createReporter(NAMES).prices([], MARKETS, [])).toBeUndefined();
  });
});

describe("createReporter().whereToBuy", () => {
  const PVP_ITEM = { id: 4, discount: 30, commodity: false, importance: 1 as const };
  const HOURGLASS = { id: 5, discount: 30, commodity: false };
  // Usual prices: Spellthread 6,000g, the PvP recipe 1,000g, the Hourglass 100g.
  const USUAL = new Map([
    [ITEMS.spellthread, 6000],
    [PVP_ITEM.id, 1000],
    [HOURGLASS.id, 100],
  ]);
  const LISTINGS = [
    // Blackrock lists both recipes cheapest; Dentarg's dearer Spellthread doesn't count there.
    buildListing({ auctionId: 1, price: 4200 }),
    buildListing({ auctionId: 2, itemId: PVP_ITEM.id, price: 500 }),
    buildListing({ ...PLACES.dentargTarrenMill, auctionId: 3, price: 6300 }),
    buildListing({ ...PLACES.gordunni, auctionId: 4, itemId: PVP_ITEM.id, price: 900 }),
    // Cheapest on Dentarg, but still over its usual price.
    buildListing({ ...PLACES.dentargTarrenMill, auctionId: 5, itemId: HOURGLASS.id, price: 150 }),
    // The commodity market sells to every realm.
    buildListing({ ...PLACES.commodityMarket, auctionId: 6, itemId: ITEMS.mycobloom, price: 12 }),
  ];
  const report = createReporter(NAMES).whereToBuy(
    summarizeMarkets(
      [{ ...WATCHED.spellthread, importance: 3 }, PVP_ITEM, HOURGLASS, WATCHED.mycobloom],
      LISTINGS,
      (itemId) => Array(MIN_RECORDED_LOWS).fill(USUAL.get(itemId) ?? 20),
    ),
  )("normal");

  it("ranks the realms by the gold they save in all, not by how many recipes or how far under", () => {
    // Dentarg's one Spellthread saves 3,000g; Blackrock's two PvP recipes, though further under, 1,600g.
    const lines = createReporter(NAMES).whereToBuy(
      summarizeMarkets(
        [WATCHED.spellthread, PVP_ITEM, HOURGLASS],
        [
          buildListing({ ...PLACES.dentargTarrenMill, auctionId: 1, price: 3000 }),
          buildListing({ auctionId: 2, itemId: PVP_ITEM.id, price: 100 }),
          buildListing({ auctionId: 3, itemId: HOURGLASS.id, price: 1100 }),
        ],
        (itemId) =>
          Array(MIN_RECORDED_LOWS).fill(itemId === HOURGLASS.id ? 1800 : USUAL.get(itemId)),
      ),
    )("normal");

    expect(lines.sections.map(({ heading }) => heading)).toEqual([
      "Dentarg · 1 recipe · 3,000g · saves 3,000g",
      "Blackrock · 2 recipes · 1,200g · saves 1,600g",
    ]);
    expect(lines.sections[1]?.lines).toEqual([
      expect.objectContaining({ suffix: " · **100g −90%** (saves 900g)" }),
      expect.objectContaining({ suffix: " · **1,100g −38%** (saves 700g)" }),
    ]);
  });

  it("names a connected realm group after the realm of the player's highest character there, and that character", () => {
    const sections = createReporter(NAMES, CHARACTERS).whereToBuy(
      summarizeMarkets(
        [WATCHED.spellthread],
        [buildListing({ ...PLACES.dentargTarrenMill, price: 3000 })],
        () => Array(MIN_RECORDED_LOWS).fill(6000),
      ),
    )("normal").sections;

    expect(sections.map(({ heading }) => heading)).toEqual([
      "🏠 Dentarg · Main +1 · 1 recipe · 3,000g · saves 3,000g",
    ]);
  });

  it("puts each recipe only on the realm listing it cheapest, against its usual price", () => {
    expect(report).toEqual({
      title: "🧭 Where to buy · 2 recipes on 1 realm",
      sections: [
        {
          heading: "Blackrock · 2 recipes · 4,700g · saves 2,300g",
          lines: [
            {
              bullet: "⭐",
              text: "Sunfire Silk Spellthread",
              url: wowheadUrl(ITEMS.spellthread),
              suffix: " · **4,200g −30%** (saves 1,800g)",
            },
            {
              bullet: "◦",
              text: "Item 4",
              url: wowheadUrl(PVP_ITEM.id),
              suffix: " · **500g −50%** (saves 500g)",
            },
          ],
        },
      ],
      footer: `1 recipe left out, over the usual price everywhere · ${CREDIT}`,
    });
  });
});

describe("createReporter().watching", () => {
  it("links each watched item to Wowhead under its group, and nothing more", () => {
    const report = createReporter(NAMES).watching([
      { ...WATCHED.spellthread, group: "Tailoring" },
      { id: 1 },
    ]);

    expect(report("thin")).toEqual({
      title: "👀 Watching 2 items",
      sections: [
        {
          heading: "Tailoring",
          lines: [
            { text: "Pattern: Sunfire Silk Spellthread", url: wowheadUrl(ITEMS.spellthread) },
          ],
        },
        { lines: [{ text: "Item 1", url: wowheadUrl(1) }] },
      ],
    });
  });
});
