import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { kebabCase } from "change-case";
import { format } from "oxfmt";

// Constants
import { DEFAULT_HEADERS, NAMESPACE, NAMESPACES, LOCALE, LOCALES } from "../src/constants/api.ts";
import { CONNECTED_REALMS, CONNECTED_REALM_IDS } from "../src/constants/servers.ts";
import { loadEnv } from "./env-file.ts";
import { formatCheapestReport } from "./report.ts";

loadEnv();

type Namespace = "dynamic" | "static" | "profile";
type Region = "eu" | "us";
type WoWQueryType = "auctions" | "commodities" | "item" | "realms";
type WoWQueryTypeFlag = "-a" | "-c" | "-i" | "-r";
type WoWURLOptions = {
  crID?: number;
  itemID?: number;
  region?: Region;
};
type RealmsWithId = { id: number; realms: string[] };
type RealmsBuyoutPrice = { buyout: number; realms?: string[] };
type ItemInfo = {
  id: number | string;
  isCommodity?: boolean;
  name: string;
  description: string;
  prices: { cheapest?: RealmsBuyoutPrice | number; all?: Record<string, RealmsBuyoutPrice> };
};

// Blizzard only accepts the access token as a Bearer header; a query string token gets a bare 404.
const REQUEST_INIT = {
  ...DEFAULT_HEADERS,
  headers: {
    ...DEFAULT_HEADERS.headers,
    authorization: `Bearer ${process.env.CURRENT_ACCESS_TOKEN}`,
  },
};

const getCommonParams = (namespace: Namespace, region: Region) =>
  new URLSearchParams({
    [NAMESPACE]: `${namespace}-${region}`,
    [LOCALE]: LOCALES.EN_GB,
  }).toString();

const craftWoWURL = (type: WoWQueryType, { crID, itemID, region = "eu" }: WoWURLOptions = {}) => {
  const _url = new URL(`https://${region}.api.blizzard.com/`);
  const basePath = "/data/wow";

  switch (type) {
    case "auctions": {
      _url.pathname = `${basePath}/connected-realm/${crID}/auctions`;
      _url.search = getCommonParams(NAMESPACES.DYNAMIC, region);
      break;
    }
    case "commodities": {
      _url.pathname = `${basePath}/auctions/commodities`;
      _url.search = getCommonParams(NAMESPACES.DYNAMIC, region);
      break;
    }
    case "item": {
      _url.pathname = `${basePath}/item/${itemID}`;
      _url.search = getCommonParams(NAMESPACES.STATIC, region);
      break;
    }
    case "realms": {
      _url.pathname = `${basePath}/connected-realm/${crID}`;
      _url.search = getCommonParams(NAMESPACES.DYNAMIC, region);
      break;
    }
  }

  return _url.toString();
};

let LOCAL_ITEM_ID = 0;
let LOCAL_ITEM_IDS: number[] | null = null;
let IS_COMMODITY = false;
let QUERY_TYPE: WoWQueryTypeFlag = "-a";
let DEBUG_LEVEL = 0;

const grabCheapestItemFromAuctions = ({ auctions = [] } = {}, itemID = LOCAL_ITEM_ID) => {
  let smallestBuyoutItem = null;
  let smallestBuyout = Number.POSITIVE_INFINITY;

  for (const auction of auctions) {
    if (auction.item.id === itemID) {
      const priceProp = IS_COMMODITY ? "unit_price" : "buyout";

      if (auction[priceProp] < smallestBuyout) {
        smallestBuyout = auction.buyout;
        smallestBuyoutItem = auction;
      }
    }
  }

  if (smallestBuyoutItem?.hasOwnProperty("unit_price")) {
    smallestBuyoutItem.buyout = smallestBuyoutItem.unit_price;
    delete smallestBuyoutItem.unit_price;
  }

  return smallestBuyoutItem as { buyout: number };
};

const writeToFile = (() => {
  async function handleWriteFile(filePath: string, content: string) {
    try {
      const directoryPath = path.dirname(filePath);

      await mkdir(directoryPath, { recursive: true });
      await writeFile(filePath, content, { encoding: "utf-8" });

      console.log(`✅ File created successfully!\n ${filePath}`);
    } catch (err) {
      console.error("❌ Error writing to file:", err);
    }
  }

  return (jsonData = {}, fileName: string) =>
    readFile("./.oxfmtrc.json", "utf-8")
      .then((config) => {
        const { $schema: _, ignorePatterns: __, ...options } = JSON.parse(config);

        return format(fileName, JSON.stringify(jsonData), options);
      })
      .then(({ code }) => handleWriteFile(fileName, code));
})();

const getAllAuctions = ({ id, realms }: Partial<RealmsWithId> = {}): Promise<
  RealmsWithId & { auctions: any[] }
> => {
  const method = IS_COMMODITY ? "commodities" : "auctions";
  const url = craftWoWURL(method, { crID: id });
  if (DEBUG_LEVEL > 0) console.log(url);

  return fetch(url, REQUEST_INIT)
    .then((response) => response.json() as Promise<{ auctions: any[] }>)
    .then((data) => ({ ...data, id, realms }))
    .catch((error) => {
      console.error(error);
      return { id, realms, auctions: [] };
    });
};

const grabItemInfo = async (
  id: number = LOCAL_ITEM_ID,
  rawInfo = false,
): Promise<ItemInfo | undefined> => {
  try {
    const url = craftWoWURL("item", { itemID: id });
    const result = (await (await fetch(url, REQUEST_INIT)).json()) as ItemInfo;
    const { name, description } = result;

    if (rawInfo) return result;

    return { id, name, description, prices: {} };
  } catch {
    return undefined;
  }
};

const startQueries = async () => {
  switch (QUERY_TYPE) {
    case "-a":
    case "-c": {
      let item: ItemInfo | undefined;
      let items: ItemInfo[] | undefined;

      if (LOCAL_ITEM_IDS?.length) {
        items = await Promise.all(LOCAL_ITEM_IDS.map((id) => grabItemInfo(id)));
        items.forEach((item) => {
          console.log(`--> Fetching prices across all EU servers for item:\n ${item.name}!\n`);
        });
      } else {
        item = await grabItemInfo();
        console.log(`--> Fetching prices across all EU servers for item:\n ${item.name}!\n`);
      }

      const itemsColl = items ? items : [item];
      const itemsPrices = {} as Record<string, (RealmsBuyoutPrice & { id: number })[]>;
      const auctionRealms = IS_COMMODITY ? [CONNECTED_REALMS[0]] : CONNECTED_REALMS;
      const auctionsData = await Promise.all(auctionRealms.map(getAllAuctions));

      auctionsData.forEach(({ id, auctions, realms }) => {
        itemsColl.forEach((item) => {
          try {
            const auction = grabCheapestItemFromAuctions({ auctions }, item.id as number);

            if (!itemsPrices[item.id]) {
              itemsPrices[item.id] = [];
            }

            if (auction?.buyout) {
              itemsPrices[item.id].push({ id, buyout: auction.buyout / 10000, realms });
            }
          } catch (error) {
            console.error("Error parsing auction item!");
            console.error(error);
          }
        });
      });

      const reports: string[] = [];

      for (const [itemId, item] of Object.entries(itemsPrices)) {
        const currentItemInfo = itemsColl.find((item) => item.id === parseInt(itemId));

        if (currentItemInfo) {
          reports.push(
            formatCheapestReport(currentItemInfo, {
              listings: item,
              totalRealms: auctionRealms.length,
              isCommodity: IS_COMMODITY,
            }),
          );
        }

        if (!item.length) continue;

        const [{ id: _crId, ...cheapest }] = item.sort((a, b) => a.buyout - b.buyout);
        const allServerPrices = item.reduce(
          (acc, { id, ...rest }) => ({ ...acc, [id]: rest }),
          {} as Record<string, RealmsBuyoutPrice>,
        );

        if (currentItemInfo) {
          currentItemInfo.prices = { cheapest, all: allServerPrices };

          await writeToFile(
            currentItemInfo,
            `./data/auctions/${itemId}-${kebabCase(currentItemInfo.name)}.json`,
          );
        }
      }

      console.log(`\n${reports.join("\n\n")}`);
      break;
    }
    case "-i":
      const item = await grabItemInfo(LOCAL_ITEM_ID, true);

      await writeToFile(item, `./data/items/${LOCAL_ITEM_ID}-${kebabCase(item.name)}.json`);
      break;
    case "-r": {
      try {
        const realmsResponse = await Promise.allSettled<{ id: number; realms: string[] }>(
          CONNECTED_REALM_IDS.map((crID) => {
            const url = craftWoWURL("realms", { crID });

            return fetch(url, REQUEST_INIT)
              .then((res) => res.json() as Promise<{ id: number; realms: { slug: string }[] }>)
              .then((res) => ({ id: res.id, realms: res.realms.map(({ slug }) => slug) }));
          }),
        );
        const result = realmsResponse as {
          status: "fulfilled" | "rejected";
          value: { id: number; realms: string[] };
        }[];

        const realmsData = result
          .filter((item) => item.status === "fulfilled")
          .map((item) => item.value);

        await writeToFile(realmsData, "./data/realms.json");
      } catch (error) {
        console.log(error);
      }

      break;
    }
    default:
      throw new Error("Invalid or unsupported WoW API query type!");
  }
};

const parseLocalItemId = (itemId: string) => {
  if (/^\d+(,\d+)+$/.test(itemId)) {
    LOCAL_ITEM_IDS = itemId.split(",").map((id) => parseInt(id));
  } else {
    LOCAL_ITEM_ID = parseInt(itemId);
  }
};

if (process.argv.length === 3) {
  parseLocalItemId(process.argv.at(-1));
} else if (process.argv.length === 4) {
  parseLocalItemId(process.argv.at(-2));
  QUERY_TYPE = process.argv.at(-1) as WoWQueryTypeFlag;
  IS_COMMODITY = QUERY_TYPE === "-c";
  DEBUG_LEVEL = !IS_COMMODITY ? parseInt(process.argv.at(-1)) : 0;
} else if (process.argv.length === 5) {
  parseLocalItemId(process.argv.at(-3));
  QUERY_TYPE = process.argv.at(-2) as WoWQueryTypeFlag;
  IS_COMMODITY = QUERY_TYPE === "-c";
  DEBUG_LEVEL = parseInt(process.argv.at(-1)) || 0;
}

await startQueries();
