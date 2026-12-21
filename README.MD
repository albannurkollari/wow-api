# WoW APIs consumer web app

This repo is only for demonstration purposes, on how to consume WoW APIs for collective data.
Make sure to install dependencies via `pnpm`.

```bash
$ pnpm i
```

Installing also sets up the [lefthook](https://lefthook.dev) git hooks: staged files get formatted
and linted on commit, and the typecheck and tests run on push.

| Script                      | What it does                                          |
| --------------------------- | ----------------------------------------------------- |
| `pnpm dev`                  | Start the Vite dev server                             |
| `pnpm build`                | Typecheck, then build for production                  |
| `pnpm typecheck`            | Typecheck the app and the Node scripts                |
| `pnpm test`                 | Run the Vitest suites (`test:watch`, `test:coverage`) |
| `pnpm lint`                 | Type-aware lint with oxlint (`lint:fix` to autofix)   |
| `pnpm format`               | Format with oxfmt (`format:check` to only check)      |
| `pnpm wow-token`           | Fetch a Battle.net client token into `.env.local`     |
| `pnpm query <ids> [-a\|-c\|-i\|-r]` | Query auctions, commodities, items or realms  |
| `pnpm ah-watch [--once]`    | Watch every EU auction house and alert on cheap listings |
| `pnpm wow-login`           | Log in to Battle.net, save your characters, pick whose recipes to track |
| `pnpm wow-recipes [Name-Realm,…]` | Add your characters' unlearnt Midnight recipes to the watchlist (`--archive` to drop some) |
| `pnpm ah-where`            | Rank the realms to buy the watched recipes on, from the last sweep |
| `pnpm wow-realms [realm…] [--mine]` | List the EU connected realms, how full each is, and your characters on them |

## Auction house watcher

`pnpm ah-watch` keeps running and checks once a minute whether Blizzard has published a new
auction snapshot (about once an hour). When it has, it reads every EU connected realm, and the
commodity market if you watch commodities, and alerts you about listings well under their usual price.
It reports each listing once. `--once` runs a single check and exits.

It stays far inside the API limits, see [docs/blizzard-api-limits.md](docs/blizzard-api-limits.md).

1. Copy `watchlist.example.json` to `watchlist.json` and list your items. Set `"commodity": true`
   for items sold on the region-wide commodity market. `items` can be one list, or groups nested
   under any names, such as profession, then expansion. An optional `importance` of 1 (low, ◦),
   2 (medium, the default) or 3 (high, ⭐) decides what gets reported:
   - Medium and high are hunted: a new cheapest listing in the region sends a report, at any
     price.
   - Low sends a report only at `discount` percent (30 by default) or more under the usual price.
     Use it for recipes that are easy to get anyway, such as PvP recipes sold for Honor, and for
     commodities, whose cheapest listing changes nearly every hour.

   Each report lists every watched item at its three cheapest auction houses, so when the
   cheapest has sold since the snapshot, the next is already there. 🆕 marks the items that sent
   it. Within each profession, the more important come first, then the most gold saved against
   the usual price; among those over it, the least over.
2. Add to `.env.local`:

   | Variable                | Default          | Purpose                                     |
   | ----------------------- | ---------------- | ------------------------------------------- |
   | `CLIENT_ID`             |                  | Battle.net API client ID                    |
   | `CLIENT_SECRET`         |                  | Battle.net API client secret                |
   | `NOTIFIERS`             | `console`        | Comma-separated receivers: `console`, `discord` |
   | `DISCORD_WEBHOOK_URL`   |                  | Webhook for the `discord` receiver          |
   | `DISCORD_REALMS_WEBHOOK_URL` |             | Webhook of the channel `pnpm wow-realms` posts to |
   | `MYTHIC_PLUS_PLAYERS`   | `mythic-plus-players.json` | Each connected realm's Mythic+ players last week, for `pnpm wow-realms` |
   | `REPORT_DETAIL`         | `normal`         | Console detail: `thin`, `normal`, `verbose` |
   | `WATCHLIST`             | `watchlist.json` | Path to the watchlist                       |
   | `POLL_INTERVAL_SECONDS` | `60`             | Seconds between checks (at least 30)        |
   | `SNAPSHOT_LOG`          | `snapshots.csv`  | CSV of each snapshot's publish and seen time |
   | `PRICE_LOG`             | `lowest-prices.csv` | CSV of each item's cheapest listings     |
   | `ITEM_NAMES`            | `item-names.json` | Each item's English and Russian name, looked up once |
   | `LOGIN_REDIRECT_URI`    | `http://localhost:3000/callback` | Where `pnpm wow-login` catches the login |
   | `ACCOUNT`               | `account.json`   | Your characters from the last `pnpm wow-login` |
   | `LAST_SWEEP`            | `last-sweep.json` | The latest snapshot's listings, for `pnpm ah-where` |

   The watcher fetches and renews its own access token from the client ID and secret, and saves
   each new one to `.env.local` as `CURRENT_ACCESS_TOKEN`, so `pnpm query` works without `pnpm wow-token`.

Each new snapshot adds a row to `snapshots.csv`: when Blizzard published it and when the watcher
noticed. A week of rows shows whether snapshots arrive at a steady minute past the hour.

Each snapshot also adds each item's cheapest listing in the region to `lowest-prices.csv`, once per
auction, so a low that stays up for two days counts once. Once an item has 10 of these recorded
lows, its usual price is their median; until then, it's the median of the item's current listings.

On start, the watcher sends the list of watched items by profession, each linked to Wowhead. For
each snapshot with something new worth reporting, it sends one report with a section per profession,
listing every recipe's cheapest realm, its price and how far it is from the usual price. Prices are
in whole gold, and from 10,000g in thousands, such as `42k`.

At `normal` detail and above, 🔥 marks a listing 50 % or more under its usual price, 🔥🔥 one 70 %
or more under, and the usual price (`M:`, the median) follows the price. `verbose` adds the lowest
price recorded (`L:`).

### Recipes your characters still lack

`pnpm wow-recipes Erenndriel-Ravencrest,Alt-Ravencrest` reads each character's Midnight
professions and adds every recipe they haven't learnt, and that you can trade, to the watchlist
under its profession, then `Midnight`. Recipes they've learnt move to `watchlist.archive.json`,
keeping their settings; the watcher doesn't read that file. Run without names, it asks for a realm
and the characters.

One crafter per recipe is enough: a recipe any of your characters has learnt, tracked or not, is
never watched for another, in any profession. Characters from `pnpm wow-login` that you don't track
count too, from level 10 on, since the API has no profile below it.

`pnpm wow-recipes --archive` moves recipes you no longer want watched to the archive, such as ones
waiting unlearnt in your bags, which the API can't see. Type part of a name to find it; every item
teaching the same recipe goes with it. Syncs leave archived recipes there, learnt or not.

The watchlist saves the characters, so later runs need no names: `pnpm wow-recipes` syncs
them again after you learn recipes. Names you pass join the saved ones; `--remove Name-Realm` drops
one, and `--realm` sets the realm for names written without one. Only each character's own
professions change; other groups stay as they are.

### Your characters

`pnpm wow-login` opens the Battle.net login in your browser and reads every character on your
account, AH alts included. Pick the WoW account you play on (each shows its best characters, since
the API names none and flags no ban; your pick is highlighted next time), and its characters are
saved to `account.json`. Then type to filter and pick the characters whose professions to track:
their unlearnt recipes are synced as `pnpm wow-recipes` does. After each sync, it lists the
account's characters, tracked or not, that share a connected realm, wherever they sit on different
realms of it or one of them is level 10 or lower. The login lasts 24 hours, so run it again only
for new characters.

Once, add `http://localhost:3000/callback` as a redirect URL of your API client on
develop.battle.net, or Battle.net refuses the login. Another URL goes in `LOGIN_REDIRECT_URI`.

### Discord

In your server, open the channel's settings → Integrations → Webhooks → New Webhook, copy its URL
into `DISCORD_WEBHOOK_URL`, and set `NOTIFIERS=console,discord`. For phone push notifications, set
that channel's notifications to "All Messages" in the Discord app.

Each item takes a few short rows, the same places in the same order on each, to read on a phone:

```text
• 🆕 Resplendent Highborne Statue (M: 80k)
   where: Blackmoore | Shadowsong | Kazzak
   price: 7,500g | 85k | 90k
   cheaper by: −91% | +6% | +12%
   chars: ❓ | Ahbustersong | ❓
────────────────────────
• Sunfire Silk Spellthread (M: 50k)
   …
```

The recipe links to Wowhead, with its usual price (M), and a line divides one item from the next.
`cheaper by` is each price against it, − under and + over. `chars` names your highest character
from `pnpm wow-login` on each auction house's connected realm, with how many more you have there; the realm in `where` is that
character's, whichever realm of the connected realm listed it. At one price, such a realm comes
before one where you'd need a new character. ❓ marks a place where you have no one; the row is left out where you have no one at all, and so is
`cheaper by` while an item has no usual price. The watcher reads `account.json` when it starts,
so restart it after a new login.

Each snapshot's new listings arrive as one message, a section per profession, at thin detail. A
second message follows only when Discord's length limit is reached. The console tells the same
report at `REPORT_DETAIL`: `normal` adds the 🔥 marks, `verbose` also the lowest recorded
price (L).

### Where to buy

When you sit down to shop, `pnpm ah-where` puts each recipe under the one realm that lists it
cheapest, with how far under (−) its usual price that is and the gold that saves. The realms saving
the most gold in all come first, and within each, the recipes saving the most: half off a 50k
recipe outranks 97% off an 8g one. A recipe still over its usual price everywhere is no buy, so it
is left out and only counted. It reads the latest sweep the watcher saved to `last-sweep.json` and
the usual prices from `lowest-prices.csv`, so it makes no API calls, and says how old that sweep
is. On a Russian realm, the realm and its recipes read in Cyrillic first, as its auction house
knows them, with the English name after. 🏠 marks a realm where a character of yours from `pnpm wow-login` can buy
straight away, on any realm connected to it, and names your highest one there and how many more
you have, such as `🏠 Shadowsong · Ahbustersong 10` for a listing on Aszune. The realm is named
after that character's.

### Connected realms

`pnpm wow-realms` reads every EU connected realm from the API and sends the list to your
`NOTIFIERS`, as `pnpm ah-watch` does, with Blizzard's population label for each: 🟢 Low,
🟡 Medium, 🔵 New players, 🟠 High, 🔴 Full. That label is for the whole connected realm, with no
head count, and "New players" hides it: Doomhammer and Turalyon showed it with as many Mythic+
players as High ones. So two numbers from the API rank them instead, fewest first, the label only
breaking ties:

- **M+**: how many of the connected realm's own characters are on its Mythic+ leaderboards of the
  last full week, guests from other realms aside. Each dungeon's leaderboard keeps 500 runs, so a
  busy connected realm fills it and shows a `+`: it had more. Counting reads every leaderboard,
  hundreds of megabytes over a few minutes, so it runs once a week and is saved to
  `mythic-plus-players.json`.
- **AH**: how many auctions its house had in the latest snapshot `pnpm ah-watch` swept, saved to
  `last-sweep.json`. Without a sweep, the column is left out.

Each one shows its language, RP when it is a role-playing realm, and 🏠 your characters from
`pnpm wow-login` on any of its realms. 🎩 marks the ones where a character at level 90 can
already bid at the Black Market Auction House.

On Discord, which gets the report at thin detail, the connected realms come as a table in a
code block, sent as plain messages rather than embeds, since an embed is too narrow for its rows
and wraps them, grouped by language: language, connected realm ID, population, its realms, and your
highest character there with how many more you have (`Banidruid 90 +12`). It posts to its own
channel, the webhook in `DISCORD_REALMS_WEBHOOK_URL`, not to the auction alerts' one. Set
`REPORT_DETAIL=thin` to see the same table in the console.

The report opens with the five quietest connected realms where you have no level 90 character
yet. Fewer players there means fewer rival bidders. Russian ones are never suggested, since
playing there needs the game's Russian client. Between equally quiet ones, a character of yours
there gives a head start.

`pnpm wow-realms kazzak tarren` shows only the connected realms holding a realm named like those,
such as the one an auction report named, so you can see whether a character of yours already
shops there. `--mine` keeps only the connected realms with your characters.

The footer warns when the API lists a connected realm that `src/constants/servers.ts` lacks,
or one whose realms changed. Realms of separate game modes, such as Talebound, are listed apart in
that file as `GAME_MODE_REALMS` and left out everywhere: your characters elsewhere can't use their
auction house or Black Market. `pnpm ah-watch` reads only the realms listed in that file.

### Adding a receiver

Receivers live in `scripts/notify/`. Write an object of the `Notifier` type from `types.ts` (a name, the
`detail` it wants reports told at, and a `send(alert)` function) and register a factory for it in `registry.ts`. You can then list it in
`NOTIFIERS` next to the others.

## Before you go

![unagi](https://media4.giphy.com/media/JOe7JxOiMg61ogl6fH/giphy.gif)
