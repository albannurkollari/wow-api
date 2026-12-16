import type { BlizzardClient } from "./client.ts";

import { getData } from "./client.ts";

/** Blizzard keeps only this many runs on each dungeon's weekly leaderboard. */
export const LEADERBOARD_SIZE = 500;

export type MythicPlusPlayers = {
  /** Characters of the connected realm's own realms on its leaderboards. */
  players: number;
  /** A leaderboard was full, so more played than counted. */
  capped: boolean;
};

type LeaderboardIndex = { current_leaderboards?: { id: number }[] };
type Leaderboard = {
  leading_groups?: { members: { profile: { id: number; realm: { slug: string } } }[] }[];
};

/** The last week whose leaderboards are complete: the one before the current. */
export const lastFullWeekOf = async (client: BlizzardClient) => {
  const { current_period } = await getData<{ current_period: { id: number } }>(
    client,
    "/mythic-keystone/period/index",
    { namespace: "dynamic" },
  );

  return current_period.id - 1;
};

/**
 * How many of the connected realm's characters ran a key that week, from its leaderboard of each
 * dungeon. Players from other realms who joined their groups don't count.
 */
export const countMythicPlusPlayers = async (
  client: BlizzardClient,
  { id, realms }: { id: number; realms: readonly { slug: string }[] },
  week: number,
): Promise<MythicPlusPlayers> => {
  const { current_leaderboards = [] } = await getData<LeaderboardIndex>(
    client,
    `/connected-realm/${id}/mythic-leaderboard/index`,
    { namespace: "dynamic" },
  );
  const boards = await Promise.all(
    current_leaderboards.map(({ id: dungeon }) =>
      getData<Leaderboard>(
        client,
        `/connected-realm/${id}/mythic-leaderboard/${dungeon}/period/${week}`,
        {
          namespace: "dynamic",
        },
      ),
    ),
  );

  const slugs = new Set(realms.map(({ slug }) => slug));
  const players = new Set(
    boards.flatMap(({ leading_groups = [] }) =>
      leading_groups.flatMap(({ members }) =>
        members
          .filter(({ profile }) => slugs.has(profile.realm.slug))
          .map(({ profile }) => profile.id),
      ),
    ),
  );

  return {
    players: players.size,
    capped: boards.some(({ leading_groups = [] }) => leading_groups.length >= LEADERBOARD_SIZE),
  };
};
