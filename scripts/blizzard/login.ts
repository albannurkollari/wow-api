import type { Credentials } from "./auth.ts";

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
