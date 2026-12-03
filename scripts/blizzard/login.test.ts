import { describe, expect, it } from "vitest";

import { buildTokenResponse, createFakeFetch } from "./api.fixture.ts";
import { exchangeCode, loginUrl } from "./login.ts";

const REDIRECT_URI = "http://localhost:3000/callback";

describe("loginUrl", () => {
  it("asks Battle.net for a code to read the account's characters, sent back with the state", () => {
    const url = new URL(loginUrl({ clientId: "id", redirectUri: REDIRECT_URI, state: "xyz" }));

    expect(url.origin + url.pathname).toBe("https://oauth.battle.net/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: "code",
      client_id: "id",
      redirect_uri: REDIRECT_URI,
      scope: "wow.profile",
      state: "xyz",
    });
  });
});

describe("exchangeCode", () => {
  it("trades the code for the player's token with the client's credentials", async () => {
    const fetch = createFakeFetch(buildTokenResponse("player-token"));

    const token = await exchangeCode(
      { clientId: "id", clientSecret: "secret", fetch },
      "c0de",
      REDIRECT_URI,
    );

    expect(token).toBe("player-token");
    const [, init] = fetch.mock.calls[0];
    expect(init?.headers).toMatchObject({ authorization: `Basic ${btoa("id:secret")}` });
    expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({
      grant_type: "authorization_code",
      code: "c0de",
      redirect_uri: REDIRECT_URI,
    });
  });
});
