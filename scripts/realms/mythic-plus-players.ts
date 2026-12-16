import type { BlizzardClient } from "../blizzard/client.ts";
import type { MythicPlusPlayers } from "../blizzard/mythic-plus.ts";
import type { Env } from "../env-file.ts";

import { countMythicPlusPlayers, lastFullWeekOf } from "../blizzard/mythic-plus.ts";
import { readJsonIfExists, writeJson } from "../files.ts";

type Saved = { week: number; players: [number, MythicPlusPlayers][] };

export const mythicPlusPathOf = (env: Env) => env.MYTHIC_PLUS_PLAYERS ?? "mythic-plus-players.json";

/**
 * Each connected realm's Mythic+ players in the last full week, by its ID. Counting reads every
 * dungeon's leaderboard of every connected realm, hundreds of megabytes, so it is saved and done
 * again only once a new week is complete.
 */
export const loadMythicPlusPlayers = async ({
  client,
  connectedRealms,
  filePath,
  log = console.log,
}: {
  client: BlizzardClient;
  connectedRealms: readonly { id: number; realms: readonly { slug: string }[] }[];
  filePath: string;
  log?: (message: string) => void;
}): Promise<ReadonlyMap<number, MythicPlusPlayers>> => {
  const week = await lastFullWeekOf(client);
  const saved = (await readJsonIfExists(filePath)) as Saved | undefined;
  if (saved?.week === week) return new Map(saved.players);

  log(
    `🗝️ Counting last week's Mythic+ players on ${connectedRealms.length} connected realms; it takes a few minutes, once a week…`,
  );
  let failed = 0;
  const counted = await Promise.all(
    connectedRealms.map(async (connectedRealm): Promise<Saved["players"]> => {
      try {
        return [[connectedRealm.id, await countMythicPlusPlayers(client, connectedRealm, week)]];
      } catch (error) {
        failed += 1;
        log(`⚠️ Skipped connected realm ${connectedRealm.id}: ${String(error)}`);
        return [];
      }
    }),
  );
  const players = counted.flat();

  // A gap would stay a whole week, so an incomplete count is used but counted again next time.
  if (!failed) await writeJson(filePath, { week, players } satisfies Saved);
  return new Map(players);
};
