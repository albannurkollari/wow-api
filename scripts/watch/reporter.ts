import type { AccountCharacter } from "../blizzard/account.ts";
import type { Realm } from "../blizzard/realms.ts";
import type { Detail, LinkedLine, Report } from "../notify/types.ts";
import type { AuctionSource, ItemMarket, Listing } from "./deals.ts";
import type { ItemName } from "./item-names.ts";
import type { Importance } from "./watchlist.ts";

import { capitalCase } from "change-case";

import { charactersOn, summarizeCharacters } from "../account-file.ts";
import { CREDIT, formatThousands, plural } from "../notify/wording.ts";
import { taughtRecipe } from "../recipes/recipe-book.ts";
import { DEFAULT_IMPORTANCE } from "./watchlist.ts";

export type Names = {
  items: ReadonlyMap<number, ItemName>;
  /** By slug. */
  realms: ReadonlyMap<string, Realm>;
};

const COMMODITY_MARKET: Realm = { name: "the commodity market", russian: false };
const NO_GROUP = "Other";

const nameOf = (itemId: number, itemNames: Names["items"]) =>
  itemNames.get(itemId)?.en ?? `Item ${itemId}`;

// The heading names the profession, so "Pattern:" and the like only take up room.
// A Russian realm's auction house only finds the Russian name, so it leads there, as the realm's does.
const recipeNameOf = (itemId: number, itemNames: Names["items"], russian: boolean) => {
  const en = taughtRecipe(nameOf(itemId, itemNames));
  const ru = russian ? itemNames.get(itemId)?.ru : undefined;

  return ru ? `${taughtRecipe(ru)} (${en})` : en;
};

// Wowhead redirects the bare ID to the item's full page.
const wowheadItemUrl = (id: number) => `https://www.wowhead.com/item=${id}`;

// Realms connected to each other share one auction house, so one of their names is enough.
const placeOf = (
  { connectedRealmId, realms: slugs }: AuctionSource,
  realms: Names["realms"],
  buyers: readonly AccountCharacter[],
) => {
  if (connectedRealmId === undefined) return COMMODITY_MARKET;

  const nameOf = (slug: string) => realms.get(slug) ?? { name: capitalCase(slug), russian: false };
  // The realm the player logs into is the name they look for: that of the character named with it.
  const [buyer] = buyers;
  if (buyer) return nameOf(buyer.realm);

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

type Offer = {
  deal: Listing;
  place: Realm;
  /** The player's characters who can buy it straight away, highest first. */
  buyers: readonly AccountCharacter[];
  market?: ItemMarket | undefined;
  isNew?: boolean;
};

type Offers = [Offer, ...Offer[]];

/** Map.groupBy never makes an empty group, so each has a first item. */
const groupsOf = <T, K>(items: readonly T[], keyOf: (item: T) => K) =>
  [...Map.groupBy(items, keyOf).values()] as [T, ...T[]][];

// At one price, where a character of the player's can buy beats where one would need making.
const cheaperFirst = (a: Offer, b: Offer) =>
  a.deal.price - b.deal.price ||
  Number(!a.buyers.length) - Number(!b.buyers.length) ||
  Number(a.place.russian) - Number(b.place.russian);

const cheapestOf = (offers: Offers) =>
  offers.reduce((best, offer) => (cheaperFirst(offer, best) < 0 ? offer : best));

// A listing can sell or be pulled before the next snapshot, so the next places are the way out.
const OFFERS_PER_ITEM = 3;

/** An item's cheapest listing in each auction house, the cheapest houses first. */
const bestOffersOf = (offers: Offers) =>
  // Slicing a non-empty list from its start leaves it non-empty.
  groupsOf(offers, ({ deal }) => deal.connectedRealmId)
    .map(cheapestOf)
    .toSorted(cheaperFirst)
    .slice(0, OFFERS_PER_ITEM) as Offers;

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
  return whole >= 10_000 ? formatThousands(whole) : `${whole.toLocaleString("en-GB")}g`;
};

// In whole percent under the usual price; the nudge keeps 70% from landing on 69.99…%.
const discountOf = (price: number, market: ItemMarket | undefined) =>
  market?.usual && Math.floor(((market.usual.price - price) / market.usual.price) * 100 + 1e-9);

// Next to the recipe: the usual price, then, in full detail, the lowest we've recorded.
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
  discount > 0 ? `−${discount}%` : discount < 0 ? `+${-discount}%` : "±0%";

// The bullet, the recipe and its link, the same in every report. Russian leads if any of the
// places is Russian, where only that name finds it.
const recipeOf = (offers: Offers, itemNames: Names["items"]) => {
  const [offer] = offers;
  const bullet = BULLETS[importanceOf(offer)];
  const { itemId } = offer.deal;
  const russian = offers.some(({ place }) => place.russian);

  return {
    ...(bullet && { bullet }),
    text: recipeNameOf(itemId, itemNames, russian),
    url: wowheadItemUrl(itemId),
  };
};

const SEPARATOR = " | ";
// Stands out more than a dash where the player has no one.
const NOBODY = "❓";
// Between items, so each one's rows read as one block.
const DIVIDER = "─".repeat(24);
// Buying needs no level, only someone on the realm.
const buyersOf = (buyers: readonly AccountCharacter[]) =>
  buyers.length ? summarizeCharacters(buyers, { level: false }) : NOBODY;

// Each fact a row of its own, the places in the same order on each, so a phone can read it.
const labelled = (label: string, values: readonly string[]) =>
  `**${label}:** ${values.join(SEPARATOR)}`;

const describeItem = (offers: Offers, itemNames: Names["items"], detail: Detail): LinkedLine => {
  const [best] = offers;
  const { market } = best;
  const discounts = offers.flatMap(({ deal }) => discountOf(deal.price, market) ?? []);
  const [discount] = discounts;
  const mark =
    detail === "thin" || discount === undefined
      ? undefined
      : MARKS.find((mark) => discount >= mark.discount)?.mark;
  const prefix = [best.isNew && NEW_MARK, mark].filter(Boolean).join(" ");
  const history = describeHistory(market, detail);
  const { bullet, ...recipe } = recipeOf(offers, itemNames);
  const details = [
    labelled(
      "where",
      offers.map(({ place }) => place.name),
    ),
    labelled(
      "price",
      offers.map(({ deal }) => formatPrice(deal.price)),
    ),
    ...(discounts.length ? [labelled("cheaper by", discounts.map(describeChange))] : []),
    // Only where someone of the player's can buy; the commodity market needs no one.
    ...(offers.some(({ buyers }) => buyers.length)
      ? [
          labelled(
            "chars",
            offers.map(({ buyers }) => buyersOf(buyers)),
          ),
        ]
      : []),
  ];

  return {
    ...(bullet && { bullet }),
    ...(prefix && { prefix }),
    ...recipe,
    ...(history && { suffix: history }),
    details,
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
    ...recipeOf([offer], itemNames),
    suffix: ` · **${formatPrice(offer.deal.price)}${discount === undefined ? "" : ` ${describeChange(discount)}`}**${saving && ` (${saving})`}`,
  };
};

/**
 * Builds reports that any receiver can tell at its own detail. With the player's `characters`,
 * each place names the one who can buy there.
 */
export const createReporter = (names: Names, characters: readonly AccountCharacter[] = []) => {
  // The commodity market sells to every realm, so it needs no one in particular.
  const offerOf = (deal: Listing, market?: ItemMarket, isNew?: boolean): Offer => {
    const buyers = deal.connectedRealmId === undefined ? [] : charactersOn(deal.realms, characters);
    return {
      deal,
      buyers,
      place: placeOf(deal, names.realms, buyers),
      market,
      ...(isNew !== undefined && { isNew }),
    };
  };

  return {
    /**
     * Every watched item at its cheapest auction houses, one section per profession, the more
     * important first and the best deals within them. The `fresh` listings, the reason it is sent,
     * are marked new.
     */
    prices: (
      listings: readonly Listing[],
      markets: readonly ItemMarket[],
      fresh: readonly Listing[],
    ): Report | undefined => {
      if (!listings.length) return undefined;

      const marketOf = new Map(markets.map((market) => [market.item.id, market]));
      const freshItems = new Set(fresh.map(({ itemId }) => itemId));
      const offers = listings.map((deal) =>
        offerOf(deal, marketOf.get(deal.itemId), freshItems.has(deal.itemId)),
      );
      const items = groupsOf(offers, ({ deal }) => deal.itemId).map(bestOffersOf);
      const byGroup = [
        ...Map.groupBy(items, ([{ market }]) => market?.item.group ?? NO_GROUP),
      ].toSorted(([a], [b]) => a.localeCompare(b));

      return (detail) => ({
        title: `🔔 ${freshItems.size} new · ${plural(items.length, "item")}`,
        sections: byGroup.map(([group, groupItems]) => ({
          heading: group,
          divider: DIVIDER,
          lines: groupItems
            .toSorted(([a], [b]) => moreImportantFirst(a, b))
            .map((itemOffers) => describeItem(itemOffers, names.items, detail)),
        })),
        footer: CREDIT,
      });
    },

    /**
     * Each recipe on the one realm listing it cheapest, the realms and their recipes ranked by the
     * gold saved against the usual price. A recipe whose cheapest listing is still over its usual
     * price is no buy, so it is left out and only counted.
     */
    whereToBuy: (markets: readonly ItemMarket[]): Report => {
      const cheapest = markets.flatMap((market) => {
        // The commodity market sells to every realm, so it never decides where to go.
        const offers = market.listings
          .filter(({ connectedRealmId }) => connectedRealmId !== undefined)
          .map((deal) => offerOf(deal, market));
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
          const [offer] = placeOffers;

          return {
            heading: [
              offer.buyers.length
                ? `🏠 ${offer.place.name} · ${buyersOf(offer.buyers)}`
                : offer.place.name,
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
  };
};

export type Reporter = ReturnType<typeof createReporter>;
