import type { Realm } from "../blizzard/realms.ts";
import type { Auction, Listing } from "./deals.ts";
import type { ItemName } from "./item-names.ts";
import type { WatchedItem } from "./watchlist.ts";

import { SNAPSHOT_TIMES, buildOkResponse } from "../blizzard/api.fixture.ts";

export const ITEMS = { spellthread: 258123, mycobloom: 210796 } as const;

export const ITEM_NAMES: ReadonlyMap<number, ItemName> = new Map([
  [
    ITEMS.spellthread,
    {
      en: "Pattern: Sunfire Silk Spellthread",
      ru: "Выкройка: чародейская шелковая нить солнечного огня",
    },
  ],
  [ITEMS.mycobloom, { en: "Mycobloom" }],
]);

export const REALMS: ReadonlyMap<string, Realm> = new Map([
  ["blackrock", { name: "Blackrock", russian: false }],
  ["dentarg", { name: "Dentarg", russian: false }],
  ["tarren-mill", { name: "Tarren Mill", russian: false }],
  ["gordunni", { name: "Гордунни (Gordunni)", russian: true }],
]);

export const NAMES = { items: ITEM_NAMES, realms: REALMS };

export const WATCHED = {
  spellthread: {
    id: ITEMS.spellthread,
    note: "Pattern: Sunfire Silk Spellthread",
    discount: 30,
    commodity: false,
  },
  mycobloom: { id: ITEMS.mycobloom, discount: 30, commodity: true },
} satisfies Record<string, WatchedItem>;

/** Where a deal was found, in the shape deals carry it. */
export const PLACES = {
  blackrock: { connectedRealmId: 581, realms: ["blackrock"] },
  dentargTarrenMill: { connectedRealmId: 1084, realms: ["dentarg", "tarren-mill"] },
  gordunni: { connectedRealmId: 1602, realms: ["gordunni"] },
  commodityMarket: { connectedRealmId: undefined, realms: [] },
};

/** The same realms in the shape the watcher is configured with. */
export const CONNECTED_REALMS = [PLACES.blackrock, PLACES.dentargTarrenMill].map(
  ({ connectedRealmId, realms }) => ({ id: connectedRealmId, realms }),
);

/** Real Spellthread buyouts in copper, seen on Blackrock on 2026-11-15. */
export const COPPER = { bargain: 20_008_800, market: 699_989_100 } as const;

export const buildAuction = (overrides: Partial<Auction> = {}): Auction => ({
  id: 1,
  item: { id: ITEMS.spellthread },
  quantity: 1,
  time_left: "VERY_LONG",
  ...overrides,
});

export const buildListing = (overrides: Partial<Listing> = {}): Listing => ({
  ...PLACES.blackrock,
  auctionId: 1,
  itemId: ITEMS.spellthread,
  price: 2000.88,
  quantity: 1,
  timeLeft: "VERY_LONG",
  ...overrides,
});

export const buildAuctionSnapshot = (
  auctions: Auction[],
  lastModified: string = SNAPSHOT_TIMES.current,
) => buildOkResponse({ auctions }, lastModified);
