import type { SavedAccount } from "./account-file.ts";
import type { AccountCharacter, WowAccount } from "./blizzard/account.ts";

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

import {
  autocompleteMultiselect,
  cancel,
  intro,
  isCancel,
  log,
  outro,
  select,
  spinner,
} from "@clack/prompts";

import {
  accountPathOf,
  charactersByRealm,
  highestFirst,
  loadAccount,
  saveAccount,
} from "./account-file.ts";
import { fetchAccounts } from "./blizzard/account.ts";
import { exchangeCode, listenForCode, loginUrl } from "./blizzard/login.ts";
import { loadEnv, requireEnv } from "./env-file.ts";
import { fuzzyMatches } from "./fuzzy.ts";
import { formatCharacter, parseCharacters } from "./recipes/characters.ts";
import { savedCharacters, syncRecipes, watchlistPathOf } from "./recipes/run.ts";

const env = loadEnv();
const credentials = {
  clientId: requireEnv(env, "CLIENT_ID"),
  clientSecret: requireEnv(env, "CLIENT_SECRET"),
};
// Must be listed among the API client's redirect URLs on develop.battle.net.
const redirectUri = env.LOGIN_REDIRECT_URI ?? "http://localhost:3000/callback";

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const openInBrowser = (url: string) => {
  // rundll32 takes the URL as it is, where cmd's start would cut it at the first &.
  const [command, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : [process.platform === "darwin" ? "open" : "xdg-open", [url]];
  // The link is printed too, so a browser that won't open costs nothing.
  spawn(command, args, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
};

/** Ctrl+C or Esc at any prompt ends the run before anything is saved. */
const answered = <T>(answer: T): Exclude<T, symbol> => {
  if (isCancel(answer)) {
    cancel("Nothing saved.");
    process.exit(0);
  }
  return answer as Exclude<T, symbol>;
};

const logIn = async (): Promise<WowAccount[]> => {
  const state = randomUUID();
  const { code } = await listenForCode(redirectUri, state);
  const url = loginUrl({ clientId: credentials.clientId, redirectUri, state });
  openInBrowser(url);
  log.info(`Log in in the browser that opened, or open this link:\n${url}`);

  const waiting = spinner();
  waiting.start("Waiting for the login");
  try {
    const accounts = await fetchAccounts(await exchangeCode(credentials, await code, redirectUri));
    waiting.stop(`Found ${plural(accounts.length, "WoW account")}`);
    return accounts;
  } catch (error) {
    waiting.error("Login failed");
    throw error;
  }
};

// The API names no licence and tells nothing of a ban, so its best characters must tell them apart.
const describeAccount = ({ characters }: WowAccount, index: number) => {
  const best = characters
    .toSorted(highestFirst)
    .slice(0, 3)
    .map(({ name, level }) => `${name} ${level}`);
  return [`WoW${index + 1}`, plural(characters.length, "character"), ...best].join(" · ");
};

/** A banned licence can still be read, so the one account to play from is picked by hand. */
const pickAccount = async (accounts: WowAccount[], saved: SavedAccount) => {
  if (accounts.length < 2) return accounts;

  const id = answered(
    await select({
      message: "WoW account you play on",
      options: accounts.map((account, index) => ({
        value: account.id,
        label: describeAccount(account, index),
      })),
      // Highlights last time's pick, the only account left out of the saved exclusions.
      initialValue: accounts.find(({ id }) => !saved.excludedAccounts.includes(id))?.id,
    }),
  );
  return accounts.filter((account) => account.id === id);
};

// The game writes cross-realm names without spaces, as in Banilock-TwistingNether.
const characterKey = ({ name, realmName }: AccountCharacter) =>
  formatCharacter({ name, realm: realmName.replaceAll(" ", "") });

const pickTracked = async (characters: readonly AccountCharacter[], tracked: readonly string[]) => {
  const trackedKeys = new Set(tracked.map((key) => key.toLowerCase()));
  const options = characters.toSorted(highestFirst).map((character) => ({
    value: characterKey(character),
    label: `${character.name} · ${character.level} ${character.className} · ${character.realmName}`,
  }));

  return answered(
    await autocompleteMultiselect({
      message: "Characters whose professions to track (type to filter, space to pick)",
      options,
      initialValues: options
        .map(({ value }) => value)
        .filter((key) => trackedKeys.has(key.toLowerCase())),
      filter: (search, { label, value }) => fuzzyMatches(search, label ?? value),
      maxItems: 12,
    }),
  );
};

intro("🔐 Battle.net login");

const accountPath = accountPathOf(env);
const accounts = await logIn();
const included = await pickAccount(accounts, await loadAccount(accountPath));
const characters = included.flatMap(({ characters: own }) => own);
await saveAccount(accountPath, {
  excludedAccounts: accounts.filter((account) => !included.includes(account)).map(({ id }) => id),
  characters,
});
log.success(
  `Saved ${plural(characters.length, "character")} on ${plural(charactersByRealm(characters).size, "realm")} to ${accountPath}`,
);

const picked = await pickTracked(characters, await savedCharacters(watchlistPathOf(env)));
if (!picked.length) {
  outro("No characters picked, so no recipes synced.");
} else {
  outro(`Syncing the recipes of ${plural(picked.length, "character")}`);
  await syncRecipes(env, parseCharacters(picked.join(",")));
}
