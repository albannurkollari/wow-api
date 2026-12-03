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
