import type { Character } from "./recipes/characters.ts";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { createClientFromEnv } from "./blizzard/setup.ts";
import { loadEnv } from "./env-file.ts";
import { readJsonIfExists, writeJson } from "./files.ts";
import { formatCharacter, mergeCharacters, parseCharacters } from "./recipes/characters.ts";
import { createRecipeBook } from "./recipes/recipe-book.ts";
import { syncWatchlist } from "./recipes/sync.ts";

const EXPANSION = "Midnight";
const USAGE = "Usage: pnpm wow-recipes [Name-Realm,…] [--realm Realm] [--remove Name-Realm,…]";

const env = loadEnv();
const { values, positionals } = parseArgs({
  options: { realm: { type: "string" }, remove: { type: "string" } },
  allowPositionals: true,
});
const watchlistPath = env.WATCHLIST ?? "watchlist.json";
const archivePath = watchlistPath.replace(/(\.json)?$/, ".archive.json");

const askForCharacters = async (): Promise<Character[]> => {
  if (!stdin.isTTY) throw new Error(`No characters saved yet. ${USAGE}`);

  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const realm = await prompt.question("Realm of your characters, e.g. Ravencrest: ");
    const names = await prompt.question(
      "Characters, comma-separated (Name-Realm for another realm): ",
    );
    return parseCharacters(names, realm.trim());
  } finally {
    prompt.close();
  }
};

const watchlist = ((await readJsonIfExists(watchlistPath)) ?? {}) as { characters?: unknown };
const saved = Array.isArray(watchlist.characters) ? (watchlist.characters as string[]) : [];
let added = parseCharacters(positionals.join(","), values.realm);
if (!added.length && !saved.length) added = await askForCharacters();

const characters = mergeCharacters(
  saved,
  added,
  parseCharacters(values.remove ?? "", values.realm),
);
if (!characters.length) throw new Error(`No characters left to sync. ${USAGE}`);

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
