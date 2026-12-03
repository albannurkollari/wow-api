import type { Credentials } from "./auth.ts";
import type { ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { createServer } from "node:http";

import { requestToken } from "./auth.ts";

const AUTHORIZE_URL = "https://oauth.battle.net/authorize";
// Enough to list the account's characters; nothing else of the account is asked for.
const SCOPE = "wow.profile";

/** Where to send the player to log in; Battle.net then sends `state` back with a code. */
export const loginUrl = ({
  clientId,
  redirectUri,
  state,
}: {
  clientId: string;
  redirectUri: string;
  state: string;
}) => {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPE,
    state,
  }).toString();

  return url.toString();
};

/** Trades a login's code for a token that reads the player's own account for the next 24 hours. */
export const exchangeCode = async (credentials: Credentials, code: string, redirectUri: string) =>
  (
    await requestToken(credentials, {
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    })
  ).access_token;

const reply = (response: ServerResponse, status: number, message: string) =>
  response.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(message);

/**
 * Listens where Battle.net sends the player back after logging in. `code` settles with the login's
 * code, once a reply carries our `state`, and the server then closes. Only replies to the
 * redirect's path count, so a browser asking for a favicon changes nothing.
 */
export const listenForCode = async (redirectUri: string, state: string) => {
  const { hostname, port, pathname } = new URL(redirectUri);
  const { promise: code, resolve, reject } = Promise.withResolvers<string>();

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", redirectUri);
    if (url.pathname !== pathname) {
      reply(response, 404, "Not found");
      return;
    }

    const error = url.searchParams.get("error");
    const received = url.searchParams.get("code");
    if (error) {
      reply(response, 400, "Login was cancelled. You can close this tab.");
      reject(
        new Error(`Battle.net login failed: ${url.searchParams.get("error_description") ?? error}`),
      );
    } else if (url.searchParams.get("state") !== state || !received) {
      // Not the login we started, so it may not finish it.
      reply(response, 400, "This login wasn't started here.");
      return;
    } else {
      reply(response, 200, "Logged in. You can close this tab and go back to the terminal.");
      resolve(received);
    }
    server.close();
  });

  await new Promise<void>((listening) =>
    server.listen(port === "" ? 80 : Number(port), hostname, listening),
  );
  const { port: actualPort } = server.address() as AddressInfo;

  return { code, port: actualPort };
};
