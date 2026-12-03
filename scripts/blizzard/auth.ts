type TokenResponse = { access_token: string; expires_in: number };

export type Credentials = { clientId: string; clientSecret: string; fetch?: typeof fetch };

type TokenProviderOptions = Credentials & {
  log?: (message: string) => void;
  /** Called with every new token, before anyone gets to use it. */
  onRenew?: (token: string) => Promise<void>;
};

export type TokenProvider = {
  get: () => Promise<string>;
  invalidate: () => void;
};

const TOKEN_URL = "https://oauth.battle.net/oauth/token";
// Renew early so a sweep that starts on an almost expired token doesn't fail halfway.
const RENEW_MARGIN_MS = 5 * 60_000;

/** Trades a grant, such as client credentials or a login's code, for an access token. */
export const requestToken = async (
  { clientId, clientSecret, fetch: doFetch = fetch }: Credentials,
  grant: Record<string, string>,
  log: (message: string) => void = () => {},
): Promise<TokenResponse> => {
  const response = await doFetch(TOKEN_URL, {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${clientId}:${clientSecret}`)}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(grant).toString(),
  });
  log(`POST ${TOKEN_URL} → ${response.status}`);

  if (!response.ok) {
    throw new Error(`Access token request failed: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as TokenResponse;
};

export const createTokenProvider = ({
  clientId,
  clientSecret,
  fetch: doFetch = fetch,
  log = () => {},
  onRenew,
}: TokenProviderOptions): TokenProvider => {
  let token: string | undefined;
  let expiresAt = 0;
  let pending: Promise<string> | undefined;

  const request = async () => {
    const { access_token, expires_in } = await requestToken(
      { clientId, clientSecret, fetch: doFetch },
      { grant_type: "client_credentials" },
      log,
    );
    token = access_token;
    expiresAt = Date.now() + expires_in * 1000;
    await onRenew?.(access_token);

    return access_token;
  };

  return {
    get: () => {
      if (token && Date.now() < expiresAt - RENEW_MARGIN_MS) return Promise.resolve(token);

      pending ??= request().finally(() => {
        pending = undefined;
      });

      return pending;
    },
    invalidate: () => {
      token = undefined;
    },
  };
};
