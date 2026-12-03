import { describe, expect, it } from "vitest";

import { nthCall } from "../mock.fixture.ts";
import { buildTokenResponse, createFakeFetch } from "./api.fixture.ts";
import { exchangeCode, listenForCode, loginUrl } from "./login.ts";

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
    const [, init] = nthCall(fetch);
    expect(init?.headers).toMatchObject({ authorization: `Basic ${btoa("id:secret")}` });
    expect(Object.fromEntries(new URLSearchParams(init?.body as string))).toEqual({
      grant_type: "authorization_code",
      code: "c0de",
      redirect_uri: REDIRECT_URI,
    });
  });
});

describe("listenForCode", () => {
  // Port 0 lets the system pick a free one.
  const listen = () => listenForCode("http://localhost:0/callback", "xyz");
  const visit = (port: number, path: string) => fetch(`http://localhost:${port}${path}`);

  it("hands over the code once Battle.net sends the player back with our state", async () => {
    const { code, port } = await listen();

    const response = await visit(port, "/callback?code=c0de&state=xyz");

    expect(response.status).toBe(200);
    expect(await code).toBe("c0de");
  });

  it("ignores a reply with another state, and other paths, and keeps waiting", async () => {
    const { code, port } = await listen();

    expect((await visit(port, "/callback?code=evil&state=other")).status).toBe(400);
    expect((await visit(port, "/favicon.ico")).status).toBe(404);
    await visit(port, "/callback?code=c0de&state=xyz");

    expect(await code).toBe("c0de");
  });

  it("fails with Battle.net's reason when the player doesn't log in", async () => {
    const { code, port } = await listen();
    // Caught as soon as it settles, so it never counts as unhandled.
    const failure = code.catch((error: unknown) => error);

    await visit(
      port,
      "/callback?error=access_denied&error_description=The%20user%20denied%20access",
    );

    expect(await failure).toEqual(new Error("Battle.net login failed: The user denied access"));
  });
});
