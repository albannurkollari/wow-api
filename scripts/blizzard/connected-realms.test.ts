import { describe, expect, it } from "vitest";

import { buildOkResponse, createFakeClient } from "./api.fixture.ts";
import { fetchConnectedRealms } from "./connected-realms.ts";

const realmData = (
  slug: string,
  en: string,
  ru: string,
  locale: string,
  category: string,
  type = "NORMAL",
) => ({
  slug,
  locale,
  name: { en_GB: en, ru_RU: ru },
  category: { en_GB: category, ru_RU: category },
  type: { type },
});

describe("fetchConnectedRealms", () => {
  it("reads each connected realm's population, language and realms, a Russian one in Cyrillic too", async () => {
    const { client, get, queue } = createFakeClient();
    queue(
      "/search/connected-realm",
      buildOkResponse({
        results: [
          {
            data: {
              id: 1084,
              has_queue: false,
              population: { type: "FULL" },
              realms: [
                realmData("tarren-mill", "Tarren Mill", "Тарен Милл", "enGB", "English", "NORMAL"),
                realmData("dentarg", "Dentarg", "Дентарг", "enGB", "English", "RP"),
              ],
            },
          },
          {
            data: {
              id: 1602,
              has_queue: true,
              population: { type: "HIGH" },
              realms: [realmData("gordunni", "Gordunni", "Гордунни", "ruRU", "Russian")],
            },
          },
        ],
      }),
    );

    expect(await fetchConnectedRealms(client)).toEqual([
      {
        id: 1084,
        population: "FULL",
        hasQueue: false,
        language: "English",
        rolePlaying: true,
        realms: [
          { slug: "tarren-mill", name: "Tarren Mill", englishName: "Tarren Mill", russian: false },
          { slug: "dentarg", name: "Dentarg", englishName: "Dentarg", russian: false },
        ],
      },
      {
        id: 1602,
        population: "HIGH",
        hasQueue: true,
        language: "Russian",
        rolePlaying: false,
        realms: [
          { slug: "gordunni", name: "Гордунни (Gordunni)", englishName: "Gordunni", russian: true },
        ],
      },
    ]);
    expect(get).toHaveBeenCalledWith("/search/connected-realm", {
      namespace: "dynamic",
      query: { _pageSize: "1000" },
    });
  });
});
