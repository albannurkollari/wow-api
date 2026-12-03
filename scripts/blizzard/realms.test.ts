import { describe, expect, it } from "vitest";

import { buildOkResponse, createFakeClient } from "./api.fixture.ts";
import { fetchRealms } from "./realms.ts";

describe("fetchRealms", () => {
  it("names each realm by slug, a Russian one in Cyrillic as the game shows it", async () => {
    const { client, get, queue } = createFakeClient();
    queue(
      "/search/realm",
      buildOkResponse({
        results: [
          {
            data: {
              slug: "gordunni",
              locale: "ruRU",
              name: { en_GB: "Gordunni", ru_RU: "Гордунни" },
            },
          },
          {
            data: {
              slug: "tarren-mill",
              locale: "enGB",
              name: { en_GB: "Tarren Mill", ru_RU: "Тарен Милл" },
            },
          },
        ],
      }),
    );

    expect(await fetchRealms(client)).toEqual(
      new Map([
        ["gordunni", { name: "Гордунни (Gordunni)", russian: true }],
        ["tarren-mill", { name: "Tarren Mill", russian: false }],
      ]),
    );
    expect(get).toHaveBeenCalledWith("/search/realm", {
      namespace: "dynamic",
      query: { _pageSize: "1000" },
    });
  });
});
