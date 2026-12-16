import type { Report } from "./notify/types.ts";

import { setTimeout as sleep } from "node:timers/promises";

import { CONNECTED_REALMS } from "../src/constants/servers.ts";
import { accountPathOf, loadAccount } from "./account-file.ts";
import { fetchRealms } from "./blizzard/realms.ts";
import { createClientFromEnv } from "./blizzard/setup.ts";
import { loadEnv } from "./env-file.ts";
import { createNotifiers, notifyOrWarn } from "./notify/registry.ts";
import { loadItemNames } from "./watch/item-names.ts";
import { saveLastSweep } from "./watch/last-sweep.ts";
import { loadPriceHistory } from "./watch/price-history.ts";
import { createReporter } from "./watch/reporter.ts";
import { createSnapshotLog } from "./watch/snapshot-log.ts";
import { createAuctionWatcher } from "./watch/watcher.ts";
import { loadWatchlist } from "./watch/watchlist.ts";

const env = loadEnv();
const once = process.argv.includes("--once");
// Polling faster gains nothing: a new snapshot only appears about once an hour.
const MIN_POLL_SECONDS = 30;
const pollMs = Math.max(MIN_POLL_SECONDS, Number(env.POLL_INTERVAL_SECONDS) || 60) * 1000;

const log = (message: string) =>
  console.log(`[${new Date().toLocaleTimeString("en-GB")}] ${message}`);

const client = createClientFromEnv(env, log);
const notifiers = createNotifiers(env.NOTIFIERS ?? "console", env);
const watchlist = await loadWatchlist(env.WATCHLIST ?? "watchlist.json");

const notify = (report: Report) => notifyOrWarn(notifiers, report);

const itemNames = await loadItemNames(client, watchlist, env.ITEM_NAMES ?? "item-names.json", log);
// Without them, alerts fall back to each realm's slug.
const realms = await fetchRealms(client).catch((error: unknown) => {
  console.error("⚠️ Could not fetch the realm names:", error);
  return new Map();
});
// Read once, so characters from a later pnpm wow-login show after a restart.
const { characters } = await loadAccount(accountPathOf(env));
const reporter = createReporter({ items: itemNames, realms }, characters);
const history = await loadPriceHistory(env.PRICE_LOG ?? "lowest-prices.csv");
const logSnapshot = createSnapshotLog(env.SNAPSHOT_LOG ?? "snapshots.csv");
const lastSweepPath = env.LAST_SWEEP ?? "last-sweep.json";
const watcher = createAuctionWatcher({
  client,
  watchlist,
  connectedRealms: CONNECTED_REALMS,
  reporter,
  notify,
  history,
  log,
  onSnapshot: (lastModified) =>
    logSnapshot(lastModified).catch((error: unknown) =>
      console.error("⚠️ Could not log the snapshot:", error),
    ),
  // pnpm ah-where reads it back, with the names, so it needs no API calls.
  onSweep: (listings, lastModified, auctionCounts) => {
    const slugs = new Set(listings.flatMap(({ realms: slugs }) => slugs));
    return saveLastSweep(lastSweepPath, {
      sweptAt: new Date().toISOString(),
      lastModified,
      listings: [...listings],
      names: {
        items: [...itemNames],
        realms: [...realms].filter(([slug]) => slugs.has(slug)),
      },
      // pnpm wow-realms tells how busy each connected realm is by it.
      auctionCounts: [...auctionCounts],
    });
  },
});

console.log(`📣 Alerts go to ${notifiers.map(({ name }) => name).join(", ")}`);
await notify(reporter.watching(watchlist));

if (once) {
  await watcher.check();
} else {
  const stop = new AbortController();
  process.once("SIGINT", () => stop.abort());

  while (!stop.signal.aborted) {
    await watcher.check().catch((error: unknown) => console.error("⚠️ Check failed:", error));
    await sleep(pollMs, undefined, { signal: stop.signal }).catch(() => {});
  }

  console.log("👋 Stopped watching");
}
