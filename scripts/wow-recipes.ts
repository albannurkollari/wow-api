import type { Character } from "./recipes/characters.ts";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";

import { loadEnv } from "./env-file.ts";
import { mergeCharacters, parseCharacters } from "./recipes/characters.ts";
import { savedCharacters, syncRecipes, watchlistPathOf } from "./recipes/run.ts";

const USAGE = "Usage: pnpm wow-recipes [Name-Realm,…] [--realm Realm] [--remove Name-Realm,…]";

const env = loadEnv();
const { values, positionals } = parseArgs({
  options: { realm: { type: "string" }, remove: { type: "string" } },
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
