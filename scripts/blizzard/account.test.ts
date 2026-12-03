import { describe, expect, it } from "vitest";

import { nthCall } from "../mock.fixture.ts";
import { fetchAccounts } from "./account.ts";
import { createFakeFetch } from "./api.fixture.ts";

const character = (name: string, slug: string, realmName: string) => ({
  character: { href: "…" },
  name,
  id: 1,
  level: 90,
  realm: { key: { href: "…" }, name: realmName, id: 3674, slug },
  playable_class: { key: { href: "…" }, name: "Warlock", id: 9 },
  playable_race: { key: { href: "…" }, name: "Blood Elf", id: 10 },
});

describe("fetchAccounts", () => {
  it("reads each WoW account's characters with the player's token", async () => {
    const fetch = createFakeFetch(
      Response.json({
        wow_accounts: [
          { id: 11, characters: [character("Banilock", "twisting-nether", "Twisting Nether")] },
          // An account without characters comes without the list.
          { id: 12 },
        ],
      }),
    );

    expect(await fetchAccounts("player-token", fetch)).toEqual([
      {
        id: 11,
        characters: [
          {
            name: "Banilock",
            realm: "twisting-nether",
            realmName: "Twisting Nether",
            level: 90,
            className: "Warlock",
          },
        ],
      },
      { id: 12, characters: [] },
    ]);
    const [url, init] = nthCall(fetch);
    expect((url as URL).href).toBe(
      "https://eu.api.blizzard.com/profile/user/wow?namespace=profile-eu&locale=en_GB",
    );
    expect(init?.headers).toEqual({ authorization: "Bearer player-token" });
  });

  it("fails with the API's answer when the token is no good", async () => {
    const fetch = createFakeFetch(new Response("Unauthorized", { status: 401 }));

    await expect(fetchAccounts("expired", fetch)).rejects.toThrow(
      "Reading the account failed: 401 Unauthorized",
    );
  });
});
