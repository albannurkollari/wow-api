import { readFile } from "node:fs/promises";

import { describe, expect, it, vi } from "vitest";

import { buildOkResponse, createFakeClient } from "../blizzard/api.fixture.ts";
import { useTempDir } from "../temp-dir.fixture.ts";
import { loadMythicPlusPlayers } from "./mythic-plus-players.ts";

const KAZZAK = { id: 1305, realms: [{ slug: "kazzak" }] };
const PLAYERS = { players: 1, capped: false };

const queueWeek = (queue: ReturnType<typeof createFakeClient>["queue"], week: number) =>
  queue("/mythic-keystone/period/index", buildOkResponse({ current_period: { id: week + 1 } }));

const queueLeaderboards = (queue: ReturnType<typeof createFakeClient>["queue"], week: number) => {
  queue(
    "/connected-realm/1305/mythic-leaderboard/index",
    buildOkResponse({ current_leaderboards: [{ id: 249 }] }),
  );
  queue(
    `/connected-realm/1305/mythic-leaderboard/249/period/${week}`,
    buildOkResponse({
      leading_groups: [{ members: [{ profile: { id: 7, realm: { slug: "kazzak" } } }] }],
    }),
  );
};

describe("loadMythicPlusPlayers", () => {
  const pathOf = useTempDir("mythic-plus-");
  const log = vi.fn<(message: string) => void>();

  it("counts a new week once, then reads it back from the file", async () => {
    const { client, get, queue } = createFakeClient();
    const filePath = pathOf("players.json");
    queueWeek(queue, 1093);
    queueLeaderboards(queue, 1093);
    queueWeek(queue, 1093);

    const options = { client, connectedRealms: [KAZZAK], filePath, log };
    expect(await loadMythicPlusPlayers(options)).toEqual(new Map([[1305, PLAYERS]]));
    expect(await loadMythicPlusPlayers(options)).toEqual(new Map([[1305, PLAYERS]]));

    expect(get).toHaveBeenCalledTimes(4);
    expect(JSON.parse(await readFile(filePath, "utf-8"))).toEqual({
      week: 1093,
      players: [[1305, PLAYERS]],
    });
  });

  it("uses what it could count but saves nothing when a connected realm failed, to try again", async () => {
    const { client, queue } = createFakeClient();
    const filePath = pathOf("players.json");
    queueWeek(queue, 1093);
    queueLeaderboards(queue, 1093);

    const players = await loadMythicPlusPlayers({
      client,
      connectedRealms: [KAZZAK, { id: 1, realms: [] }],
      filePath,
      log,
    });

    expect(players).toEqual(new Map([[1305, PLAYERS]]));
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/^⚠️ Skipped connected realm 1: /));
    await expect(readFile(filePath, "utf-8")).rejects.toThrow("ENOENT");
  });
});
