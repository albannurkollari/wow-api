import type { AccountCharacter } from "./blizzard/account.ts";
import type { Env } from "./env-file.ts";

import { readJsonIfExists, writeJson } from "./files.ts";

/** What the last login found: every character of the WoW accounts not excluded, and which those are. */
export type SavedAccount = { excludedAccounts: number[]; characters: AccountCharacter[] };

export const accountPathOf = (env: Env) => env.ACCOUNT ?? "account.json";

/** Empty until the first `pnpm wow-login`. */
export const loadAccount = async (filePath: string): Promise<SavedAccount> => {
  const saved = (await readJsonIfExists(filePath)) as Partial<SavedAccount> | undefined;
  return { excludedAccounts: saved?.excludedAccounts ?? [], characters: saved?.characters ?? [] };
};

export const saveAccount = (filePath: string, account: SavedAccount) =>
  writeJson(filePath, account);

/** How many characters each realm holds, by slug: any of them can buy what's listed there. */
export const charactersByRealm = (characters: readonly AccountCharacter[]) =>
  characters.reduce(
    (counts, { realm }) => counts.set(realm, (counts.get(realm) ?? 0) + 1),
    new Map<string, number>(),
  );

export const highestFirst = (a: AccountCharacter, b: AccountCharacter) =>
  b.level - a.level || a.name.localeCompare(b.name);

/** The player's characters on any of `realms`, such as a connected realm's, highest first. */
export const charactersOn = (realms: readonly string[], characters: readonly AccountCharacter[]) =>
  characters.filter(({ realm }) => realms.includes(realm)).toSorted(highestFirst);

/** The highest of them, and how many more: "Banidruid 90 +12", or without the level "Banidruid +12". */
export const summarizeCharacters = (
  [highest, ...others]: readonly AccountCharacter[],
  { level = true }: { level?: boolean } = {},
) =>
  highest
    ? [highest.name, level && highest.level, others.length && `+${others.length}`]
        .filter(Boolean)
        .join(" ")
    : "";

/** Low enough that deleting one costs next to nothing. */
const SPARE_LEVEL = 10;

/** Each realm's characters together, highest first, the realms in the order they come. */
const byRealm = (characters: readonly AccountCharacter[]) =>
  [...Map.groupBy(characters, ({ realm }) => realm).values()].flatMap((onRealm) =>
    onRealm.toSorted(highestFirst),
  );

/**
 * The characters on each auction house, grouped by realm, where they sit on different connected
 * realms, easily missed, or a low one shares it with another of the player's: that one can buy
 * there just as well, so the low one could go.
 */
export const sharedAuctionHouses = (
  characters: readonly AccountCharacter[],
  connectedRealms: readonly { id: number; realms: readonly string[] }[],
) => {
  const auctionHouseOf = (slug: string) =>
    connectedRealms.find(({ realms }) => realms.includes(slug))?.id ?? slug;

  return [...Map.groupBy(characters, ({ realm }) => auctionHouseOf(realm)).values()]
    .map((sharing) => sharing.toSorted(highestFirst))
    .filter(
      ([highest, ...others]) =>
        others.some(({ realm }) => realm !== highest?.realm) ||
        others.some(({ level }) => level <= SPARE_LEVEL),
    )
    .map(byRealm);
};
