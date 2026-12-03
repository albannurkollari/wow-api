import type { Env } from "../env-file.ts";
import type { Character } from "./characters.ts";

import { CONNECTED_REALMS } from "../../src/constants/servers.ts";
import { accountPathOf, loadAccount, sharedAuctionHouses } from "../account-file.ts";
import { createClientFromEnv } from "../blizzard/setup.ts";
import { readJsonIfExists, writeJson } from "../files.ts";
import { formatCharacter } from "./characters.ts";
import { createRecipeBook } from "./recipe-book.ts";
import { syncWatchlist } from "./sync.ts";

const EXPANSION = "Midnight";

export const watchlistPathOf = (env: Env) => env.WATCHLIST ?? "watchlist.json";

/** The characters the watchlist tracks recipes for, as `Name-Realm`. */
export const savedCharacters = async (watchlistPath: string) => {
  const watchlist = (await readJsonIfExists(watchlistPath)) as { characters?: unknown } | undefined;
  return Array.isArray(watchlist?.characters) ? (watchlist.characters as string[]) : [];
};

/** Shows which characters share an auction house, where a low one might as well go. */
const showSharedAuctionHouses = async (env: Env) => {
  const { characters } = await loadAccount(accountPathOf(env));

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
  const archivePath = watchlistPath.replace(/(\.json)?$/, ".archive.json");
  const watchlist = (await readJsonIfExists(watchlistPath)) ?? {};

  console.log(`🔎 Checking ${EXPANSION} recipes of ${characters.map(formatCharacter).join(", ")}…`);
  const book = createRecipeBook(
    createClientFromEnv(env, () => {}),
    { expansion: EXPANSION },
  );
  const needs = await Promise.all(
    // A character that can't be read keeps its professions' groups as they are.
    characters.map((character) =>
      book.needsOf(character).catch((error: unknown) => {
        console.error(`⚠️ Skipped ${formatCharacter(character)}: ${String(error)}`);
        return [];
      }),
    ),
  );

  const {
    watchlist: synced,
    archive,
    changes,
  } = syncWatchlist({
    watchlist,
    archive: await readJsonIfExists(archivePath),
    needs: needs.flat(),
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
  await showSharedAuctionHouses(env);
};
