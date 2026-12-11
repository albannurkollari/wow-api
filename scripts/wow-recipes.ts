import type { Character } from "./recipes/characters.ts";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { autocompleteMultiselect, log, outro } from "@clack/prompts";

import { loadEnv } from "./env-file.ts";
import { readJsonIfExists, writeJson } from "./files.ts";
import { fuzzyMatches } from "./fuzzy.ts";
import { answered } from "./prompts.ts";
import { mergeCharacters, parseCharacters } from "./recipes/characters.ts";
import { archivePathOf, savedCharacters, syncRecipes, watchlistPathOf } from "./recipes/run.ts";
import { archiveItems, watchedItems } from "./recipes/sync.ts";

const USAGE =
  "Usage: pnpm wow-recipes [Name-Realm,…] [--realm Realm] [--remove Name-Realm,…] | --archive";

const env = loadEnv();
const { values, positionals } = parseArgs({
  options: { realm: { type: "string" }, remove: { type: "string" }, archive: { type: "boolean" } },
  allowPositionals: true,
});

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

/** Moves the recipes picked by name to the archive, so syncs stop watching them. */
const archiveByHand = async () => {
  const [watchlistPath, archivePath] = [watchlistPathOf(env), archivePathOf(env)];
  const watchlist = await readJsonIfExists(watchlistPath);
  const options = watchedItems(watchlist).map(({ id, label }) => ({ value: id, label }));
  if (!options.length) throw new Error(`Nothing watched in ${watchlistPath} to archive.`);

  const ids = answered(
    await autocompleteMultiselect({
      message: "Recipes to archive (type to filter, space to pick)",
      options,
      filter: (search, { label = "" }) => fuzzyMatches(search, label),
      maxItems: 12,
    }),
  );
  const archived = archiveItems(watchlist, await readJsonIfExists(archivePath), new Set(ids));
  if (!archived.moved.length) return outro("Nothing picked, so nothing archived.");

  await writeJson(watchlistPath, archived.watchlist);
  await writeJson(archivePath, archived.archive);
  archived.moved.forEach((name) => log.step(`→ archive: ${name}`));
  outro(`Archived to ${archivePath}`);
};

if (values.archive) {
  await archiveByHand();
  process.exit(0);
}

const saved = await savedCharacters(watchlistPathOf(env));
let added = parseCharacters(positionals.join(","), values.realm);
if (!added.length && !saved.length) added = await askForCharacters();

const characters = mergeCharacters(
  saved,
  added,
  parseCharacters(values.remove ?? "", values.realm),
);
if (!characters.length) throw new Error(`No characters left to sync. ${USAGE}`);

await syncRecipes(env, characters);
