import type { ProfessionNeeds } from "./recipe-book.ts";

import { isGroup } from "../watch/watchlist.ts";

type Entry = Record<string, unknown> & { id: number; note?: string };
type Groups = Record<string, unknown>;

const NEEDS_GROUPS = "Group the watchlist's items by profession, then expansion, to sync recipes";

const groupsOf = (file: unknown): Groups => {
  const items = (file as { items?: unknown } | undefined)?.items;
  if (items === undefined) return {};
  if (!isGroup(items)) throw new Error(NEEDS_GROUPS);

  return items;
};

const entriesAt = (groups: Groups, profession: string, expansion: string): Entry[] => {
  const group = groups[profession];
  if (group === undefined) return [];
  if (!isGroup(group)) throw new Error(NEEDS_GROUPS);

  const entries = group[expansion];
  return Array.isArray(entries) ? (entries as Entry[]) : [];
};

const withEntries = (groups: Groups, profession: string, expansion: string, entries: Entry[]) => ({
  ...groups,
  [profession]: { ...(groups[profession] as Groups | undefined), [expansion]: entries },
});

const describeEntry = ({ id, note }: Entry) => note ?? `Item ${id}`;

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
    const current = entriesAt(items, profession, expansion);
    const learnt = current.filter(({ id }) => learntItemIds.has(id));
    const kept = current.filter(({ id }) => !learntItemIds.has(id));
    const added = unlearnt.filter(({ id }) => !kept.some((entry) => entry.id === id));

    items = withEntries(items, profession, expansion, [
      ...kept,
      ...added.map(({ id, name, commodity }) => ({
        id,
        note: name,
        ...(commodity && { commodity }),
      })),
    ]);

    if (learnt.length) {
      const inArchive = entriesAt(archived, profession, expansion);
      archived = withEntries(archived, profession, expansion, [
        ...inArchive,
        ...learnt.filter(({ id }) => !inArchive.some((entry) => entry.id === id)),
      ]);
    }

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
