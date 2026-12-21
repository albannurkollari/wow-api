---
title: Querying Auctions and Notifying About Cheap Listings Within the API Limits
status: Accepted
date: 2026-11-15
audience: Engineering
summary: A local watcher checks once a minute for a new hourly auction snapshot, reads every EU auction house only when one appears, and pushes cheap listings to Discord.
---

# Querying Auctions and Notifying About Cheap Listings Within the API Limits

## Status

Accepted (2026-11-15).

## Context

We want to buy specific items, such as Pattern: Sunfire Silk Spellthread, well below their usual price, on any EU realm.

- The Blizzard API doesn't show the auction house live. It publishes a snapshot of every auction house about once an hour, so a listing can sell before we ever see it. On 2026-11-15 a Spellthread listed at 2,000 gold on Blackrock had vanished by the next snapshot, while the cheapest one in game was about 70,000 gold.
- Cheap listings sell fast, so a lead is only useful if it reaches us within minutes, wherever we are.
- EU has about 92 connected realms plus the region-wide commodity market, too many to check by hand.
- Blizzard allows 36,000 requests per hour and 100 per second for each API client. Going over can get API access suspended (Terms of Use 2.17), and developers report `429` replies well below those numbers. We want to stay nowhere near the limit. [Blizzard API limits](../../blizzard-api-limits.md) has the details.
- Each snapshot response carries a `Last-Modified` date, and Blizzard replies with an empty `304 Not Modified` until a new snapshot exists. Every connected realm shares the same snapshot time.

## Decision

We will run a watcher on our own machine that waits for each new snapshot, checks it against a personal watchlist, and pushes what it finds to our phones.

1. **We watch a short, personal list.** `watchlist.json` names each item and whether it sells on the commodity market. An item can also set how far under its usual price a listing must be (30 % by default), the most we'd pay in gold, and its importance to us (1 to 3).
2. **We ask whether a new snapshot exists, not for the data.** Once a minute (`POLL_INTERVAL_SECONDS`, never under 30 seconds) the watcher sends one conditional request for a single realm. Until Blizzard publishes, the answer is an empty `304`.
3. **We read every auction house only when a new snapshot is out.** Then it downloads each EU connected realm once, plus the commodity market when the list includes commodities. It never does this more than once every 10 minutes.
4. **We stay at about 0.4 % of the hourly limit.** That comes to about 155 requests per hour. The watcher sends at most 5 requests per second and keeps at most 4 in flight. After a `429` it waits as long as Blizzard asks (or a minute) and halves its pace.
5. **We judge a good buy against the item's usual price, from our own records.** Each snapshot, the watcher records each item's cheapest listing in the region in `lowest-prices.csv`, once per auction, so a low that stays up for two days counts once. Once an item has 10 recorded lows, its usual price is their median; until then, it's the median of its current listings. A median ignores a fluke at either end, which an average doesn't. Recipes of medium or high importance are hunted: their new cheapest listing is reported at any price, since an expensive, stable recipe rarely falls 30 % under the floor of its own market. A low-importance item, easy to get some other way, is reported only at its discount or more under its usual price. A price cap (`maxPrice`) used to hold listings back as well; it was dropped because it hid the recipes worth hunting. On start, the watcher sends the list of watched items, linked to Wowhead.
6. **The watcher notifies about each listing once, in one message per profession.** Each recipe shows its three cheapest auction houses, one row each for the places, their prices and their discounts from the usual price, with the usual price and the lowest recorded price next to the recipe, in whole gold. A listing can sell between snapshots, so the next places are already in the message when the cheapest has gone. The percentage spares us the sum, and 🔥 at 50 % under and 🔥🔥 at 70 % under pick out the rarest deals. We measure against the median, not the highest price, because some realms list far above the rest. The more important recipes come first, then the cheaper; on a price tie, a non-Russian realm wins, since Russian realms are hard to find in the game's list. A last message counts how many of those lines name each realm, most first, because one character made there can buy them all. Russian realms appear under their Cyrillic name, as the game shows them. The watcher remembers which listings it has reported for 48 hours, the longest an auction can run. Each message credits Blizzard as the source of the data (Terms of Use 2.13).
7. **Any number of receivers, Discord first.** Every receiver takes the same alert. Discord gets it through a channel webhook, and the Discord app turns it into a phone push notification. The console is the default receiver. `NOTIFIERS` lists the active ones, and adding a receiver such as SMS or WhatsApp doesn't change the watcher.
8. **The keys stay with us.** The client ID, client secret and webhook URL live in `.env.local`, which git ignores (Terms of Use 2.12).

### The flow, start to finish

Each dotted arrow is a request to Blizzard, and every request goes through one rate limiter: at most 5 per second and 4 at once, and after a `429` it pauses as long as Blizzard asks and halves its pace. With `--once`, the watcher stops after the first check instead of waiting.

```mermaid
flowchart TD
  subgraph machine["💻 Your machine: pnpm ah-watch"]
    start([Start]) --> load["Load keys from .env.local<br/>and items from watchlist.json"]
    load --> token["Get an access token"]
    token --> names["Look up item names"]
    names --> watching["Send the watched items"]
    watching --> lows["Load the recorded lows"]
    lows --> due{"Swept less than<br/>10 min ago?"}
    due -- yes --> w1(["↺ Wait 60 s"])
    due -- no --> ask["Ask one realm: anything<br/>new since the last snapshot?"]
    ask --> fresh{"New snapshot?"}
    fresh -- "no (304)" --> w2(["↺ Wait 60 s"])
    fresh -- yes --> sweep["Read the other ~91 realms<br/>and the commodity market"]
    sweep --> usual["Usual price per item: median of<br/>recorded lows, or of today's listings"]
    usual --> record["Record each item's<br/>new cheapest listing"]
    record --> deals{"Listings the discount or more<br/>under the usual price?"}
    deals -- no --> w3(["↺ Wait 60 s"])
    deals -- yes --> seen{"Reported<br/>before?"}
    seen -- "all of them" --> w4(["↺ Wait 60 s"])
    seen -- "some are new" --> alert["One alert per profession, then<br/>good buys per realm, crediting Blizzard"]
    alert --> send["Send to every receiver in NOTIFIERS"]
    send --> console["Console"]
    send --> w5(["↺ Wait 60 s"])
  end

  subgraph blizzard["🐉 Blizzard"]
    oauth["Battle.net OAuth"]
    api["WoW Game Data API<br/>new auction snapshot about hourly"]
  end

  subgraph discord["💬 Discord"]
    webhook["Channel webhook"] --> message["Message in your channel"]
  end

  subgraph phone["📱 Your phone"]
    push["Push notification"]
  end

  token <-. "once a day, renewed 5 min early" .-> oauth
  names <-. "1 request per item" .-> api
  ask <-. "1 request" .-> api
  sweep <-. "~92 requests, 5 per second, 4 at once" .-> api
  send --> webhook
  message --> push

  classDef wait fill:#eef,stroke:#88a,stroke-dasharray:3 3
  class w1,w2,w3,w4,w5 wait
```

## Consequences

- An alert reaches us within about a minute of Blizzard publishing a snapshot, and the first sweep of a fresh snapshot takes about 20 seconds.
- An alert is a lead, not a guarantee. The snapshot can already be up to an hour old, so the listing may have sold.
- About 99.6 % of the hourly limit stays free for our other scripts, such as `pnpm query`.
- Alerts only arrive while the watcher runs, so the machine must stay on.
- Reported listings live in memory. After a restart the watcher may report the current snapshot's listings again.
- The webhook URL is a secret: anyone who has it can post to the channel.

## Alternatives considered

- **Download every auction house every minute.** Rejected. That's about 5,500 large requests per hour, 15 % of the limit, for data that changes once an hour.
- **Download everything on a fixed hourly timer.** Rejected. Blizzard's publishing time drifts, so a fixed timer can see a snapshot up to an hour after it appears.
- **Third-party price sites and in-game addons.** Rejected. They're built on the same hourly data or need the game running, and they don't push alerts for our own prices.
- **A fixed price per item.** Replaced. Prices drift, so a fixed limit ended up too strict or too loose. It stays as an optional cap.
- **The median of every listing in the region.** Rejected once we have our own records. A realm with many listings at one price would outweigh the rest, while the cheapest listing per snapshot is the price we could have bought at.
- **A Discord bot instead of a webhook.** Rejected for now. A bot needs a token and a connection that stays open, and alerts only need to go one way.
- **SMS or WhatsApp first.** Deferred. Both cost money per message and need an account with a provider, while Discord push notifications cost nothing. The receiver design leaves room for them.
- **Host the watcher online.** Deferred. It would run around the clock, but our keys would live on someone else's machine, and it would cost money.

## Not decided here

- Regions other than EU.
- Keeping reported listings across restarts.
- Where the watcher runs around the clock.
- Receivers beyond the console and Discord.
- Dropping old recorded lows as prices drift over an expansion.
