type Named = { name: string };
type AccountProfile = {
  wow_accounts?: {
    id: number;
    characters?: {
      name: string;
      level: number;
      realm: Named & { slug: string };
      playable_class: Named;
    }[];
  }[];
};

export type AccountCharacter = {
  name: string;
  /** The realm's slug, as auction listings name it. */
  realm: string;
  realmName: string;
  level: number;
  className: string;
};

/** One of the WoW licences on the Battle.net account, such as WoW1 or WoW2. */
export type WowAccount = { id: number; characters: AccountCharacter[] };

const ACCOUNT_URL = "https://eu.api.blizzard.com/profile/user/wow";

/** Every character on every WoW account the logged-in player owns; needs a login's token. */
export const fetchAccounts = async (
  token: string,
  doFetch: typeof fetch = fetch,
): Promise<WowAccount[]> => {
  const url = new URL(ACCOUNT_URL);
  url.search = new URLSearchParams({ namespace: "profile-eu", locale: "en_GB" }).toString();

  const response = await doFetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) {
    throw new Error(`Reading the account failed: ${response.status} ${await response.text()}`);
  }

  const { wow_accounts = [] } = (await response.json()) as AccountProfile;
  return wow_accounts.map(({ id, characters = [] }) => ({
    id,
    characters: characters.map(({ name, level, realm, playable_class }) => ({
      name,
      realm: realm.slug,
      realmName: realm.name,
      level,
      className: playable_class.name,
    })),
  }));
};
