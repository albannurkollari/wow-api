import { readFile } from "node:fs/promises";

export type WatchedItem = {
  id: number;
  /** The item's exact name, so it can be copied and searched; saves looking it up. */
  note?: string;
  /** For low-importance items: how far under its usual price, in percent, a listing must be to be reported. */
  discount: number;
  /** Commodities trade on one region-wide market instead of per connected realm. */
  commodity: boolean;
  /** 1 (low), 2 (medium) or 3 (high); alerts list the more important first, and report medium and high at any price. */
  importance?: Importance;
  /** The outermost group the item sits in, such as its profession. */
  group?: string;
};

export type Importance = 1 | 2 | 3;

export const DEFAULT_IMPORTANCE: Importance = 2;

type RawItem = {
  id?: unknown;
  note?: unknown;
  discount?: unknown;
  commodity?: unknown;
  importance?: unknown;
};

const DEFAULT_DISCOUNT = 30;

type Entry = { path: string; item: RawItem; group?: string | undefined };

const isPositive = (value: unknown): value is number => typeof value === "number" && value > 0;

const isImportance = (value: unknown): value is Importance =>
  value === 1 || value === 2 || value === 3;

export const isGroup = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Items sit in one list or in groups nested under any names, such as profession, then expansion. */
const collectItems = (value: unknown, path: string, group?: string): Entry[] => {
  if (Array.isArray(value)) {
    return value.map((item: RawItem, index) => ({ path: `${path}[${index}]`, item, group }));
  }
  if (isGroup(value)) {
    return Object.entries(value).flatMap(([name, inner]) =>
      collectItems(inner, `${path}.${name}`, group ?? name),
    );
  }

  throw new Error(`${path} must be a list of items or groups of them`);
};

export const parseWatchlist = (raw: unknown): WatchedItem[] => {
  const items = (raw as { items?: unknown } | null)?.items;
  const entries = items === undefined ? [] : collectItems(items, "items");
  if (!entries.length) throw new Error('The watchlist needs at least one item in "items"');

  return entries.map(({ path, item, group }) => {
    const { id, note, discount = DEFAULT_DISCOUNT, commodity = false, importance } = item ?? {};

    if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) {
      throw new Error(`${path}.id must be a positive whole item ID`);
    }
    if (note !== undefined && typeof note !== "string") {
      throw new Error(`${path}.note must be text`);
    }
    if (!isPositive(discount) || discount >= 100) {
      throw new Error(`${path}.discount must be a percentage between 0 and 100`);
    }
    if (typeof commodity !== "boolean") {
      throw new Error(`${path}.commodity must be true or false`);
    }
    if (importance !== undefined && !isImportance(importance)) {
      throw new Error(`${path}.importance must be 1 (low), 2 (medium) or 3 (high)`);
    }

    return {
      id,
      ...(typeof note === "string" && { note }),
      discount,
      commodity,
      ...(isImportance(importance) && { importance }),
      ...(group && { group }),
    };
  });
};

export const loadWatchlist = async (filePath: string) => {
  const content = await readFile(filePath, "utf-8").catch(() => {
    throw new Error(`Could not read ${filePath}. Copy watchlist.example.json to get started.`);
  });

  return parseWatchlist(JSON.parse(content));
};
