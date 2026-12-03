import type { BlizzardClient } from "../blizzard/client.ts";

import { getData } from "../blizzard/client.ts";
import { readJsonIfExists, writeJson } from "../files.ts";

/** An item's name as the game shows it on English realms and, once known, on Russian ones. */
export type ItemName = { en: string; ru?: string };

type Table = Record<string, ItemName>;

const nameIn = async (client: BlizzardClient, id: number, locale: string) =>
  (
    await getData<{ name: string }>(client, `/item/${id}`, {
      namespace: "static",
      query: { locale },
    })
  ).name;

/**
 * Each item's English and Russian names, kept in a table so each item is looked up only once.
 * An item that can't be looked up goes by its note, or its ID, and is tried again next time.
 */
export const loadItemNames = async (
  client: BlizzardClient,
  items: readonly { id: number; note?: string }[],
  filePath: string,
  log: (message: string) => void = console.log,
) => {
  const table = ((await readJsonIfExists(filePath)) ?? {}) as Table;
  const missing = items.filter(({ id }) => table[id]?.ru === undefined);

  const looked = await Promise.all(
    missing.map(async ({ id }) => {
      try {
        const en = await nameIn(client, id, "en_GB");
        return { id, name: { en, ru: await nameIn(client, id, "ru_RU") } };
      } catch (error) {
        log(`⚠️ Could not look up item ${id}'s names: ${String(error)}`);
        return undefined;
      }
    }),
  );
  const found = looked.filter((entry) => entry !== undefined);
  found.forEach(({ id, name }) => (table[id] = name));
  if (found.length) await writeJson(filePath, table);

  return new Map<number, ItemName>(
    items.map(({ id, note }) => [id, table[id] ?? { en: note ?? `Item ${id}` }]),
  );
};
