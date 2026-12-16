import { parseArgs } from "node:util";

import { CONNECTED_REALMS, GAME_MODE_REALMS } from "../src/constants/servers.ts";
import { accountPathOf, loadAccount } from "./account-file.ts";
import { fetchConnectedRealms } from "./blizzard/connected-realms.ts";
import { createClientFromEnv } from "./blizzard/setup.ts";
import { loadEnv } from "./env-file.ts";
import { createNotifiers, notifyOrWarn } from "./notify/registry.ts";
import { loadMythicPlusPlayers, mythicPlusPathOf } from "./realms/mythic-plus-players.ts";
import { describeConnectedRealms, matchesRealm, unwatchedOf } from "./realms/reporter.ts";
import { loadLastSweep } from "./watch/last-sweep.ts";

const env = loadEnv();
const { values, positionals: searches } = parseArgs({
  options: { mine: { type: "boolean" } },
  allowPositionals: true,
});

// Its own channel, away from the auction alerts.
const notifiers = createNotifiers(env.NOTIFIERS ?? "console", env, {
  discord: { webhookKey: "DISCORD_REALMS_WEBHOOK_URL", username: "WoW Bot" },
});
const client = createClientFromEnv(env, () => {});
const gameModes = new Set(GAME_MODE_REALMS.map(({ id }) => id));
const [connectedRealms, { characters }, sweep] = await Promise.all([
  // A game mode's realm is no place to buy or bid from the regular game.
  fetchConnectedRealms(client).then((all) => all.filter(({ id }) => !gameModes.has(id))),
  loadAccount(accountPathOf(env)),
  // Only pnpm ah-watch counts auctions; without a sweep, realms are told apart without them.
  loadLastSweep(env.LAST_SWEEP ?? "last-sweep.json").catch(() => undefined),
]);
const mythicPlus = await loadMythicPlusPlayers({
  client,
  connectedRealms,
  filePath: mythicPlusPathOf(env),
});

const yours = new Set(characters.map(({ realm }) => realm));
const shown = connectedRealms
  .filter(
    (connectedRealm) =>
      !searches.length || searches.some((search) => matchesRealm(connectedRealm, search)),
  )
  .filter(({ realms }) => !values.mine || realms.some(({ slug }) => yours.has(slug)));
if (!shown.length) {
  throw new Error(
    `No connected realm has a realm like ${searches.join(", ")}${values.mine ? " with your characters" : ""}`,
  );
}

await notifyOrWarn(
  notifiers,
  describeConnectedRealms(shown, characters, {
    unwatched: unwatchedOf(connectedRealms, CONNECTED_REALMS),
    // Looking up a few realms is about those, not where to level next.
    suggestBlackMarket: !searches.length,
    activity: { mythicPlus, auctions: new Map(sweep?.auctionCounts) },
  }),
);
