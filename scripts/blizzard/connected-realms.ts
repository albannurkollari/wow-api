import type { BlizzardClient } from "./client.ts";
import type { LocalizedName, Realm } from "./realms.ts";

import { getData } from "./client.ts";
import { realmOf } from "./realms.ts";

export type ConnectedRealm = {
  id: number;
  /** Blizzard's label for the whole group, such as LOW or FULL; it gives no head count. */
  population: string;
  hasQueue: boolean;
  /** Such as English or German; every realm of a group shares it. */
  language: string;
  rolePlaying: boolean;
  realms: (Realm & { slug: string; englishName: string })[];
};

type ConnectedRealmSearch = {
  results: {
    data: {
      id: number;
      has_queue: boolean;
      population: { type: string };
      realms: {
        slug: string;
        locale: string;
        name: LocalizedName;
        category: LocalizedName;
        type: { type: string };
      }[];
    };
  }[];
};

/** Every connected realm of the region, with the realms it joins and how full it is. */
export const fetchConnectedRealms = async (client: BlizzardClient): Promise<ConnectedRealm[]> => {
  const { results } = await getData<ConnectedRealmSearch>(client, "/search/connected-realm", {
    namespace: "dynamic",
    // The region has about a hundred, so one page holds them all.
    query: { _pageSize: "1000" },
  });

  return results.map(({ data: { id, has_queue, population, realms } }) => ({
    id,
    population: population.type,
    hasQueue: has_queue,
    language: [...new Set(realms.map(({ category }) => category.en_GB))].join(" / "),
    rolePlaying: realms.some(({ type }) => type.type === "RP"),
    realms: realms.map(({ slug, locale, name }) => ({
      slug,
      ...realmOf(locale, name),
      englishName: name.en_GB,
    })),
  }));
};
