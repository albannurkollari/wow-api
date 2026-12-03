import type { Realm } from "../blizzard/realms.ts";
import type { Detail, LinkedLine, Report } from "../notify/types.ts";
import type { AuctionSource, ItemMarket, Listing } from "./deals.ts";
import type { ItemName } from "./item-names.ts";
import type { Importance } from "./watchlist.ts";

import { capitalCase } from "change-case";

import { taughtRecipe } from "../recipes/recipe-book.ts";
import { DEFAULT_IMPORTANCE } from "./watchlist.ts";

export type Names = {
  items: ReadonlyMap<number, ItemName>;
  /** By slug. */
  realms: ReadonlyMap<string, Realm>;
};

// The Developer API Terms (2.13) require crediting Blizzard as the data source.
const CREDIT = "Data from Blizzard Entertainment";
const COMMODITY_MARKET: Realm = { name: "the commodity market", russian: false };
const NO_GROUP = "Other";

const nameOf = (itemId: number, itemNames: Names["items"]) =>
  itemNames.get(itemId)?.en ?? `Item ${itemId}`;

// The heading names the profession, so "Pattern:" and the like only take up room.
// A Russian realm's auction house only finds the Russian name, so it leads there, as the realm's does.
const recipeNameOf = (itemId: number, itemNames: Names["items"], place: Realm) => {
  const en = taughtRecipe(nameOf(itemId, itemNames));
  const ru = place.russian ? itemNames.get(itemId)?.ru : undefined;

  return ru ? `${taughtRecipe(ru)} (${en})` : en;
};

// Wowhead redirects the bare ID to the item's full page.
const wowheadItemUrl = (id: number) => `https://www.wowhead.com/item=${id}`;

// Realms connected to each other share one auction house, so one of their names is enough.
const placeOf = (
  { connectedRealmId, realms: slugs }: AuctionSource,
  realms: Names["realms"],
  homeRealms: ReadonlyMap<string, number> = new Map(),
) => {
  if (connectedRealmId === undefined) return COMMODITY_MARKET;

  const nameOf = (slug: string) => realms.get(slug) ?? { name: capitalCase(slug), russian: false };
  // The realm the player logs into is the name they look for, so the one with most characters wins.
  const home = slugs
    .filter((slug) => homeRealms.has(slug))
    .toSorted((a, b) => (homeRealms.get(b) ?? 0) - (homeRealms.get(a) ?? 0))
    .at(0);
  if (home) return nameOf(home);

  const named = slugs.map(nameOf);
  // Russian realms are the hardest to find in the game's realm list.
  return (
    named.find(({ russian }) => !russian) ??
    named[0] ?? { name: `Connected realm ${connectedRealmId}`, russian: false }
  );
};

// Marks single out listings far under their usual price, whatever made them worth reporting.
const MARKS = [
  { discount: 70, mark: "🔥🔥" },
  { discount: 50, mark: "🔥" },
];
// The bullet tells how much a recipe matters; the usual one means medium.
const BULLETS: Record<Importance, string | undefined> = { 3: "⭐", 2: undefined, 1: "◦" };

type Offer = { deal: Listing; place: Realm; market?: ItemMarket | undefined; isNew?: boolean };

/** Map.groupBy never makes an empty group, so each has a first item. */
const groupsOf = <T, K>(items: readonly T[], keyOf: (item: T) => K) =>
  [...Map.groupBy(items, keyOf).values()] as [T, ...T[]][];

const cheaperFirst = (a: Offer, b: Offer) =>
  a.deal.price - b.deal.price || Number(a.place.russian) - Number(b.place.russian);

const importanceOf = ({ market }: Offer) => market?.item.importance ?? DEFAULT_IMPORTANCE;

// In gold, so 50% off a 50k recipe outranks 97% off an 8g one.
const savingOf = ({ deal, market }: Offer) =>
  market?.usual ? Math.max(0, market.usual.price - deal.price) : 0;

// Against the usual price; with none, it can only rank last.
const ratioOf = ({ deal, market }: Offer) =>
  market?.usual ? deal.price / market.usual.price : Number.POSITIVE_INFINITY;

// The most gold saved first; among those saving nothing, the least over the usual price.
const bestDealFirst = (a: Offer, b: Offer) =>
  savingOf(b) - savingOf(a) || ratioOf(a) - ratioOf(b) || cheaperFirst(a, b);

const moreImportantFirst = (a: Offer, b: Offer) =>
  importanceOf(b) - importanceOf(a) || bestDealFirst(a, b);

// Copper and silver are noise at these prices, and thousands read faster as "42k".
const formatPrice = (gold: number) => {
  const whole = Math.round(gold);
  return whole >= 10_000
    ? `${(whole / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 })}k`
    : `${whole.toLocaleString("en-GB")}g`;
};

// In whole percent under the usual price; the nudge keeps 70% from landing on 69.99…%.
const discountOf = (price: number, market: ItemMarket | undefined) =>
  market?.usual && Math.floor(((market.usual.price - price) / market.usual.price) * 100 + 1e-9);

// Next to the price: the usual price, then, in full detail, the lowest we've recorded.
const describeHistory = (market: ItemMarket | undefined, detail: Detail) => {
  const prices = [
    market?.usual && `M: ${formatPrice(market.usual.price)}`,
    detail === "verbose" &&
      market?.lowestRecorded !== undefined &&
      `L: ${formatPrice(market.lowestRecorded)}`,
  ].filter(Boolean);

  return prices.length ? ` (${prices.join(", ")})` : "";
};

// Singles out the listings that set this report off among the prices that haven't changed.
const NEW_MARK = "🆕";

// Hunted recipes are reported at any price, so a listing may be over its usual price too.
const describeChange = (discount: number) =>
  discount > 0 ? ` −${discount}%` : discount < 0 ? ` +${-discount}%` : " ±0%";

// The bullet, the recipe and its link, the same in every report.
const recipeOf = (offer: Offer, itemNames: Names["items"]) => {
  const bullet = BULLETS[importanceOf(offer)];
  const { itemId } = offer.deal;

  return {
    ...(bullet && { bullet }),
    text: recipeNameOf(itemId, itemNames, offer.place),
    url: wowheadItemUrl(itemId),
  };
};

const describeOffer = (offer: Offer, itemNames: Names["items"], detail: Detail): LinkedLine => {
  const {
    deal: { price },
    place,
    market,
  } = offer;
  const discount = discountOf(price, market);
  const mark =
    detail === "thin" || discount === undefined
      ? undefined
      : MARKS.find((mark) => discount >= mark.discount)?.mark;
  const prefix = [offer.isNew && NEW_MARK, mark].filter(Boolean).join(" ");

  const { bullet, ...recipe } = recipeOf(offer, itemNames);

  return {
    ...(bullet && { bullet }),
    ...(prefix && { prefix }),
    ...recipe,
    suffix: ` · ${place.name} · **${formatPrice(price)}${discount === undefined ? "" : describeChange(discount)}**${detail === "thin" ? "" : describeHistory(market, detail)}`,
  };
};

const sumOf = (offers: readonly Offer[], amountOf: (offer: Offer) => number) =>
  offers.reduce((total, offer) => total + amountOf(offer), 0);

const describeSaving = (gold: number) => (Math.round(gold) ? `saves ${formatPrice(gold)}` : "");

// The realm is the heading, so the line tells only the recipe, its price and what it saves.
const describeOfferThere = (offer: Offer, itemNames: Names["items"]): LinkedLine => {
  const discount = discountOf(offer.deal.price, offer.market);
  const saving = describeSaving(savingOf(offer));

  return {
    ...recipeOf(offer, itemNames),
    suffix: ` · **${formatPrice(offer.deal.price)}${discount === undefined ? "" : describeChange(discount)}**${saving && ` (${saving})`}`,
  };
};

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Builds reports that any receiver can tell at its own detail. */
export const createReporter = (names: Names) => ({
  /**
   * Every watched item at its cheapest price, one section per profession, the more important
   * first and the best deals within them. The `fresh` listings, the reason it is sent, are marked new.
   */
  prices: (
    listings: readonly Listing[],
    markets: readonly ItemMarket[],
    fresh: readonly Listing[],
  ): Report | undefined => {
    if (!listings.length) return undefined;

    const marketOf = new Map(markets.map((market) => [market.item.id, market]));
    const freshItems = new Set(fresh.map(({ itemId }) => itemId));
    const offers = listings.map((deal) => ({
      deal,
      place: placeOf(deal, names.realms),
      market: marketOf.get(deal.itemId),
      isNew: freshItems.has(deal.itemId),
    }));
    const cheapest = groupsOf(offers, ({ deal }) => deal.itemId).map((itemOffers) =>
      itemOffers.reduce((best, offer) => (cheaperFirst(offer, best) < 0 ? offer : best)),
    );
    const byGroup = [
      ...Map.groupBy(cheapest, ({ market }) => market?.item.group ?? NO_GROUP),
    ].toSorted(([a], [b]) => a.localeCompare(b));

    return (detail) => ({
      title: `🔔 ${freshItems.size} new · ${plural(cheapest.length, "item")}`,
      sections: byGroup.map(([group, groupOffers]) => ({
        heading: group,
        lines: groupOffers
          .toSorted(moreImportantFirst)
          .map((offer) => describeOffer(offer, names.items, detail)),
      })),
      footer: CREDIT,
    });
  },

  /**
   * Each recipe on the one realm listing it cheapest, the realms and their recipes ranked by the
   * gold saved against the usual price. A recipe whose cheapest listing is still over its usual
   * price is no buy, so it is left out and only counted.
   */
  whereToBuy: (
    markets: readonly ItemMarket[],
    /** How many of the player's characters each realm holds, by slug. */
    homeRealms: ReadonlyMap<string, number> = new Map(),
  ): Report => {
    // Connected realms share one auction house, so a character on any of them can buy there.
    const charactersAt = ({ deal }: Offer) =>
      deal.realms.reduce((count, slug) => count + (homeRealms.get(slug) ?? 0), 0);

    const cheapest = markets.flatMap((market) => {
      // The commodity market sells to every realm, so it never decides where to go.
      const offers = market.listings
        .filter(({ connectedRealmId }) => connectedRealmId !== undefined)
        .map((deal) => ({ deal, place: placeOf(deal, names.realms, homeRealms), market }));
      const [offer] = offers.toSorted(cheaperFirst);
      return offer ? [offer] : [];
    });
    const isBuy = (offer: Offer) => (discountOf(offer.deal.price, offer.market) ?? 0) >= 0;
    const buys = cheapest.filter(isBuy);
    const overUsual = cheapest.length - buys.length;
    const priceOf = ({ deal }: Offer) => deal.price;
    // The realm saving the most gold in all first, so many fair deals can outweigh one good one.
    const places = groupsOf(buys, ({ deal }) => deal.connectedRealmId).toSorted(
      (a, b) => sumOf(b, savingOf) - sumOf(a, savingOf) || sumOf(a, priceOf) - sumOf(b, priceOf),
    );

    return () => ({
      title: `🧭 Where to buy · ${plural(buys.length, "recipe")} on ${plural(places.length, "realm")}`,
      sections: places.map((placeOffers) => {
        const [{ place }] = placeOffers;
        const characters = charactersAt(placeOffers[0]);

        return {
          heading: [
            characters ? `🏠 ${place.name} (${plural(characters, "character")})` : place.name,
            plural(placeOffers.length, "recipe"),
            formatPrice(sumOf(placeOffers, priceOf)),
            describeSaving(sumOf(placeOffers, savingOf)),
          ]
            .filter(Boolean)
            .join(" · "),
          lines: placeOffers
            .toSorted(bestDealFirst)
            .map((offer) => describeOfferThere(offer, names.items)),
        };
      }),
      footer: [
        overUsual && `${plural(overUsual, "recipe")} left out, over the usual price everywhere`,
        CREDIT,
      ]
        .filter(Boolean)
        .join(" · "),
    });
  },

  /** A reminder of what is being watched, sent when the watch starts. */
  watching: (items: readonly { id: number; group?: string }[]): Report => {
    const byGroup = [...Map.groupBy(items, ({ group }) => group)];

    return () => ({
      title: `👀 Watching ${plural(items.length, "item")}`,
      sections: byGroup.map(([group, groupItems]) => ({
        ...(group && { heading: group }),
        lines: groupItems.map(({ id }) => ({
          text: nameOf(id, names.items),
          url: wowheadItemUrl(id),
        })),
      })),
    });
  },
});

export type Reporter = ReturnType<typeof createReporter>;
