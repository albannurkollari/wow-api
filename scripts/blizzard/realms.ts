import type { BlizzardClient } from "./client.ts";

import { getData } from "./client.ts";

export type Realm = { name: string; russian: boolean };

type RealmSearch = {
  results: { data: { slug: string; locale: string; name: Record<"en_GB" | "ru_RU", string> } }[];
};

/** Every realm of the region by slug. The game lists Russian realms in Cyrillic only, so theirs carry both names. */
export const fetchRealms = async (client: BlizzardClient) => {
  const { results } = await getData<RealmSearch>(client, "/search/realm", {
    namespace: "dynamic",
    // The region has a few hundred realms, so one page holds them all.
    query: { _pageSize: "1000" },
  });

  return new Map<string, Realm>(
    results.map(({ data: { slug, locale, name } }) => {
      const russian = locale === "ruRU";
      return [slug, { name: russian ? `${name.ru_RU} (${name.en_GB})` : name.en_GB, russian }];
    }),
  );
};
