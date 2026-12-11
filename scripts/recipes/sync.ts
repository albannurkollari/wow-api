import type { ProfessionNeeds } from "./recipe-book.ts";

import { isGroup } from "../watch/watchlist.ts";
import { taughtRecipe } from "./recipe-book.ts";

type Entry = Record<string, unknown> & { id: number; note?: string };
type Groups = Record<string, unknown>;

const NEEDS_GROUPS = "Group the watchlist's items by profession, then expansion, to sync recipes";

const groupsOf = (file: unknown): Groups => {
  const items = (file as { items?: unknown } | undefined)?.items;
  if (items === undefined) return {};
  if (!isGroup(items)) throw new Error(NEEDS_GROUPS);

  return items;
};

// The groups an entry list sits in, such as profession then expansion.
type Path = readonly string[];

const entriesAt = (groups: Groups, [name = "", ...rest]: Path): Entry[] => {
  const inner = groups[name];
  if (!rest.length) return Array.isArray(inner) ? (inner as Entry[]) : [];
  if (inner === undefined) return [];
  if (!isGroup(inner)) throw new Error(NEEDS_GROUPS);

  return entriesAt(inner, rest);
};

const withEntries = (groups: Groups, [name = "", ...rest]: Path, entries: Entry[]): Groups => ({
  ...groups,
  [name]: rest.length
    ? withEntries((groups[name] as Groups | undefined) ?? {}, rest, entries)
    : entries,
});

/** Every list of entries, with the groups it sits in. */
const listsOf = (groups: Groups, path: Path = []): { path: Path; entries: Entry[] }[] =>
  Object.entries(groups).flatMap(([name, inner]) => {
    if (Array.isArray(inner)) return [{ path: [...path, name], entries: inner as Entry[] }];
    return isGroup(inner) ? listsOf(inner, [...path, name]) : [];
  });

/** The archive with the entries added at the same place they sat in the watchlist, each once. */
const withArchived = (archived: Groups, path: Path, entries: readonly Entry[]) => {
  const inArchive = entriesAt(archived, path);
  return withEntries(archived, path, [
    ...inArchive,
    ...entries.filter(({ id }) => !inArchive.some((entry) => entry.id === id)),
  ]);
};

const describeEntry = ({ id, note }: Entry) => note ?? `Item ${id}`;

// Items teaching one recipe share its name; an item without a note stands alone.
const recipeOf = ({ id, note }: Entry) => (note ? taughtRecipe(note) : id);

/** Every watched item, as `Profession / Expansion: note`, for picking. */
export const watchedItems = (watchlist: unknown) =>
  listsOf(groupsOf(watchlist)).flatMap(({ path, entries }) =>
    entries.map((entry) => ({
      id: entry.id,
      label: `${describeEntry(entry)} · ${path.join(" / ")}`,
    })),
  );

/**
 * Moves the picked items to the archive, at the same place in its groups, with every other item
 * there teaching the same recipe. Syncs then leave them archived, learnt or not.
 */
export const archiveItems = (watchlist: unknown, archive: unknown, ids: ReadonlySet<number>) => {
  let items = groupsOf(watchlist);
  let archived = groupsOf(archive);
  const moved: string[] = [];

  for (const { path, entries } of listsOf(items)) {
    const recipes = new Set(entries.filter(({ id }) => ids.has(id)).map(recipeOf));
    const leaving = entries.filter((entry) => recipes.has(recipeOf(entry)));
    if (!leaving.length) continue;

    items = withEntries(
      items,
      path,
      entries.filter((entry) => !leaving.includes(entry)),
    );
    archived = withArchived(archived, path, leaving);
    moved.push(...leaving.map(describeEntry));
  }

  return {
    watchlist: { ...(watchlist as object), items },
    archive: { ...(archive as object | undefined), items: archived },
    moved,
  };
};

type Learnt = Pick<ProfessionNeeds, "profession" | "learntItemIds">;

/**
 * One profession's needs across every character: a recipe any of them has learnt, or that
 * `alsoLearnt` says another character knows, is needed by none. Professions only `alsoLearnt`
 * mentions are left out, since no synced character practises them.
 */
export const mergeNeeds = (
  needs: readonly ProfessionNeeds[],
  alsoLearnt: readonly Learnt[] = [],
): ProfessionNeeds[] =>
  [...Map.groupBy(needs, ({ profession }) => profession)].map(([profession, ofProfession]) => {
    const learntItemIds = new Set(
      [...ofProfession, ...alsoLearnt.filter((other) => other.profession === profession)].flatMap(
        (learnt) => [...learnt.learntItemIds],
      ),
    );
    const unlearnt = ofProfession
      .flatMap((need) => need.unlearnt)
      .filter(
        ({ id }, index, all) =>
          !learntItemIds.has(id) && all.findIndex((other) => other.id === id) === index,
      );

    return { profession, unlearnt, learntItemIds };
  });

type SyncOptions = {
  watchlist: unknown;
  archive: unknown;
  needs: readonly ProfessionNeeds[];
  expansion: string;
};

/**
 * Brings each profession's expansion group in line with what its character still lacks: new
 * unlearnt recipes join the watchlist, learnt ones move to the archive with their settings.
 */
export const syncWatchlist = ({ watchlist, archive, needs, expansion }: SyncOptions) => {
  let items = groupsOf(watchlist);
  let archived = groupsOf(archive);

  const changes = needs.map(({ profession, unlearnt, learntItemIds }) => {
    const path = [profession, expansion];
    const current = entriesAt(items, path);
    const learnt = current.filter(({ id }) => learntItemIds.has(id));
    const kept = current.filter(({ id }) => !learntItemIds.has(id));
    // An archived recipe stays there, even unlearnt: it was put there by hand.
    const settled = [...kept, ...entriesAt(archived, path)];
    const added = unlearnt.filter(({ id }) => !settled.some((entry) => entry.id === id));

    items = withEntries(items, path, [
      ...kept,
      ...added.map(({ id, name, commodity }) => ({
        id,
        note: name,
        ...(commodity && { commodity }),
      })),
    ]);

    if (learnt.length) archived = withArchived(archived, path, learnt);

    return {
      profession,
      added: added.map(({ name }) => name),
      archived: learnt.map(describeEntry),
    };
  });

  return {
    watchlist: { ...(watchlist as object), items },
    archive: { ...(archive as object | undefined), items: archived },
    changes,
  };
};
