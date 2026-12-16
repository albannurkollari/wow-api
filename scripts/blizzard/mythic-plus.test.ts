import { describe, expect, it } from "vitest";

import { buildOkResponse, createFakeClient } from "./api.fixture.ts";
import { LEADERBOARD_SIZE, countMythicPlusPlayers, lastFullWeekOf } from "./mythic-plus.ts";

const member = (id: number, slug: string) => ({ profile: { id, realm: { slug } } });
const group = (...members: ReturnType<typeof member>[]) => ({ members });
const TARREN_MILL = { id: 1084, realms: [{ slug: "tarren-mill" }, { slug: "dentarg" }] };

describe("lastFullWeekOf", () => {
  it("is the week before the current one, whose leaderboards are still filling", async () => {
    const { client, queue } = createFakeClient();
    queue("/mythic-keystone/period/index", buildOkResponse({ current_period: { id: 1094 } }));

    expect(await lastFullWeekOf(client)).toBe(1093);
  });
});

describe("countMythicPlusPlayers", () => {
  it("counts each of the connected realm's characters once across its dungeons, not their guests", async () => {
    const { client, queue } = createFakeClient();
    queue(
      "/connected-realm/1084/mythic-leaderboard/index",
      buildOkResponse({ current_leaderboards: [{ id: 249 }, { id: 250 }] }),
    );
    queue(
      "/connected-realm/1084/mythic-leaderboard/249/period/1093",
      buildOkResponse({
        leading_groups: [
          group(member(1, "tarren-mill"), member(2, "dentarg"), member(3, "kazzak")),
        ],
      }),
    );
    queue(
      "/connected-realm/1084/mythic-leaderboard/250/period/1093",
      buildOkResponse({ leading_groups: [group(member(1, "tarren-mill"), member(4, "dentarg"))] }),
    );

    expect(await countMythicPlusPlayers(client, TARREN_MILL, 1093)).toEqual({
      players: 3,
      capped: false,
    });
  });

  it("flags a count as capped when a leaderboard is full", async () => {
    const { client, queue } = createFakeClient();
    queue(
      "/connected-realm/1084/mythic-leaderboard/index",
      buildOkResponse({ current_leaderboards: [{ id: 249 }] }),
    );
    queue(
      "/connected-realm/1084/mythic-leaderboard/249/period/1093",
      buildOkResponse({
        leading_groups: Array.from({ length: LEADERBOARD_SIZE }, (_, index) =>
          group(member(index, "dentarg")),
        ),
      }),
    );

    expect(await countMythicPlusPlayers(client, TARREN_MILL, 1093)).toEqual({
      players: LEADERBOARD_SIZE,
      capped: true,
    });
  });
});
