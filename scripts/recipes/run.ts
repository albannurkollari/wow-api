import type { AccountCharacter } from "../blizzard/account.ts";
import type { Env } from "../env-file.ts";
import type { Character } from "./characters.ts";

import { CONNECTED_REALMS } from "../../src/constants/servers.ts";
import { accountPathOf, loadAccount, sharedAuctionHouses } from "../account-file.ts";
import { createClientFromEnv } from "../blizzard/setup.ts";
import { readJsonIfExists, writeJson } from "../files.ts";
import { formatCharacter, professionsPath } from "./characters.ts";
import { createRecipeBook } from "./recipe-book.ts";
import { mergeNeeds, syncWatchlist } from "./sync.ts";

const EXPANSION = "Midnight";
// Below it, the Profile API answers 404 for a character, as for one that doesn't exist.
const MIN_PROFILE_LEVEL = 10;

export const watchlistPathOf = (env: Env) => env.WATCHLIST ?? "watchlist.json";

export const archivePathOf = (env: Env) =>
  watchlistPathOf(env).replace(/(\.json)?$/, ".archive.json");

/** The characters the watchlist tracks recipes for, as `Name-Realm`. */
export const savedCharacters = async (watchlistPath: string) => {
  const watchlist = (await readJsonIfExists(watchlistPath)) as { characters?: unknown } | undefined;
  return Array.isArray(watchlist?.characters) ? (watchlist.characters as string[]) : [];
};

/** Shows which characters share an auction house, where a low one might as well go. */
const showSharedAuctionHouses = (characters: readonly AccountCharacter[]) => {
  for (const sharing of sharedAuctionHouses(characters, CONNECTED_REALMS)) {
    const realms = [...new Set(sharing.map(({ realmName }) => realmName))].join(" / ");
    console.log(`\n${realms}\n${"─".repeat(realms.length)}`);
    sharing.forEach(({ name, level, realmName }, index) =>
      console.log(`${index + 1}. ${name} (${level}) - ${realmName}`),
    );
  }
};

/**
 * Adds every tradable recipe the characters haven't learnt to the watchlist, moves the learnt
 * ones to the archive, saves the characters as the ones to track, and tells what changed.
 */
export const syncRecipes = async (env: Env, characters: readonly Character[]) => {
  const watchlistPath = watchlistPathOf(env);
  const archivePath = archivePathOf(env);
  const watchlist = (await readJsonIfExists(watchlistPath)) ?? {};

  const account = await loadAccount(accountPathOf(env));
  // Account characters carry the realm's slug and tracked ones its name; their paths agree.
  const tracked = new Set(characters.map(professionsPath));
  const others = account.characters.filter(
    (character) => character.level >= MIN_PROFILE_LEVEL && !tracked.has(professionsPath(character)),
  );

  console.log(`🔎 Checking ${EXPANSION} recipes of ${characters.map(formatCharacter).join(", ")}…`);
  const book = createRecipeBook(
    createClientFromEnv(env, () => {}),
    { expansion: EXPANSION },
  );
  // A character that can't be read counts for nothing, rather than stopping the sync.
  const readEach = <T>(of: readonly Character[], read: (character: Character) => Promise<T[]>) =>
    Promise.all(
      of.map((character) =>
        read(character).catch((error: unknown) => {
          console.error(`⚠️ Skipped ${formatCharacter(character)}: ${String(error)}`);
          return [];
        }),
      ),
    );
  const needs = await readEach(characters, book.needsOf);
  if (others.length) {
    console.log(`🔎 Checking which recipes ${others.length} more characters already know…`);
  }
  const knownByOthers = await readEach(others, book.learntOf);

  const {
    watchlist: synced,
    archive,
    changes,
  } = syncWatchlist({
    watchlist,
    archive: await readJsonIfExists(archivePath),
    needs: mergeNeeds(needs.flat(), knownByOthers.flat()),
    expansion: EXPANSION,
  });
  await writeJson(watchlistPath, { ...synced, characters: characters.map(formatCharacter) });
  if (changes.some(({ archived }) => archived.length)) await writeJson(archivePath, archive);

  for (const { profession, added: names, archived } of changes) {
    console.log(`\n${profession}: ${names.length} added, ${archived.length} archived`);
    names.forEach((name) => console.log(`  + ${name}`));
    archived.forEach((name) => console.log(`  → archive: ${name}`));
  }
  console.log(`\n✅ Saved ${watchlistPath}`);
  showSharedAuctionHouses(account.characters);
};
