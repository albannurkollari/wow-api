import { accountPathOf, charactersByRealm, loadAccount } from "./account-file.ts";
import { loadEnv } from "./env-file.ts";
import { createConsoleNotifier } from "./notify/console.ts";
import { summarizeMarkets } from "./watch/deals.ts";
import { loadLastSweep } from "./watch/last-sweep.ts";
import { loadPriceHistory } from "./watch/price-history.ts";
import { createReporter } from "./watch/reporter.ts";
import { loadWatchlist } from "./watch/watchlist.ts";

const env = loadEnv();
const watchlist = await loadWatchlist(env.WATCHLIST ?? "watchlist.json");
const sweep = await loadLastSweep(env.LAST_SWEEP ?? "last-sweep.json");
// Only read: the watcher is the one that records.
const history = await loadPriceHistory(env.PRICE_LOG ?? "lowest-prices.csv");
// Marks the realms where a character of yours can buy straight away.
const account = await loadAccount(accountPathOf(env));
const reporter = createReporter({
  items: new Map(sweep.names.items),
  realms: new Map(sweep.names.realms),
});

// A listing may have sold since, so say how old the sweep is.
const minutesAgo = Math.round((Date.now() - Date.parse(sweep.sweptAt)) / 60_000);
console.log(
  `📦 Swept at ${new Date(sweep.sweptAt).toLocaleTimeString("en-GB")} (${minutesAgo} min ago)`,
);

// Each realm's list is long enough to lose track of where one ends and the next begins.
const RULER = "─".repeat(60);

const markets = summarizeMarkets(watchlist, sweep.listings, history.recordedLowsOf);
await createConsoleNotifier("normal", console.log, RULER).send(
  reporter.whereToBuy(markets, charactersByRealm(account.characters))("normal"),
);
