import type { AccountCharacter } from "../blizzard/account.ts";
import type { ConnectedRealm } from "../blizzard/connected-realms.ts";
import type { MythicPlusPlayers } from "../blizzard/mythic-plus.ts";
import type { Detail, Line, Report, Section, Table } from "../notify/types.ts";

import { capitalCase } from "change-case";

import { charactersOn, summarizeCharacters } from "../account-file.ts";
import { lettersOf } from "../fuzzy.ts";
import { pack } from "../notify/lines.ts";
import { CREDIT, formatCount, plural } from "../notify/wording.ts";

/** Only characters at the level cap can bid at the Black Market Auction House. */
export const MAX_LEVEL = 90;

const BMAH_PICKS = 5;

// Pinned, so the system's language can't reorder names: Albanian files "Sh" after "Su".
const byName = new Intl.Collator("en").compare;

type Population = { rank: number; mark: string; label: string; short: string };

// The game shows "New players", in the API Recommended or New, in place of the label on realms it
// steers new players to. Those are mostly busy (Doomhammer and Turalyon had 963+ Mythic+ players in
// December 2026, against at most 375 on Low ones), so without counts they rank with Medium.
const POPULATIONS: Record<string, Population> = {
  LOW: { rank: 0, mark: "🟢", label: "Low", short: "Low" },
  MEDIUM: { rank: 1, mark: "🟡", label: "Medium", short: "Med" },
  RECOMMENDED: { rank: 1, mark: "🔵", label: "New players", short: "New" },
  NEW: { rank: 1, mark: "🔵", label: "New players", short: "New" },
  HIGH: { rank: 2, mark: "🟠", label: "High", short: "High" },
  FULL: { rank: 3, mark: "🔴", label: "Full", short: "Full" },
  LOCKED: { rank: 4, mark: "⛔", label: "Locked", short: "Lock" },
};
const UNKNOWN_RANK = 5;

const populationOf = ({ population }: ConnectedRealm): Population =>
  POPULATIONS[population] ?? {
    rank: UNKNOWN_RANK,
    mark: "❔",
    label: capitalCase(population),
    short: capitalCase(population).slice(0, 4),
  };

/** How busy each connected realm is, by its ID, where known. */
export type Activity = {
  mythicPlus?: ReadonlyMap<number, MythicPlusPlayers>;
  /** Auctions on its house in the last snapshot. */
  auctions?: ReadonlyMap<number, number>;
};

type Group = {
  connectedRealm: ConnectedRealm;
  name: string;
  population: Population;
  /** The player's, highest first. */
  characters: AccountCharacter[];
  mythicPlus?: MythicPlusPlayers | undefined;
  auctions?: number | undefined;
};

const groupOf = (
  connectedRealm: ConnectedRealm,
  characters: readonly AccountCharacter[],
  { mythicPlus, auctions }: Activity = {},
): Group => {
  return {
    connectedRealm,
    name: connectedRealm.realms
      .map(({ name }) => name)
      .toSorted((a, b) => byName(a, b))
      .join(" / "),
    population: populationOf(connectedRealm),
    characters: charactersOn(
      connectedRealm.realms.map(({ slug }) => slug),
      characters,
    ),
    mythicPlus: mythicPlus?.get(connectedRealm.id),
    auctions: auctions?.get(connectedRealm.id),
  };
};

const highestLevelOf = ({ characters: [highest] }: Group) => highest?.level ?? 0;

const canUseBlackMarket = (group: Group) => highestLevelOf(group) >= MAX_LEVEL;

// The game shows a Russian realm's name and chat in Cyrillic, and needs the Russian client to play there.
const isRussian = ({ connectedRealm }: Group) =>
  connectedRealm.realms.some(({ russian }) => russian);

// Counted players first, since Blizzard's label hides the population of "New players" realms;
// the label where they tie or are unknown, then fewer auctions. Unknown counts go last.
const lessActiveFirst = (a: Group, b: Group) =>
  (a.mythicPlus?.players ?? Infinity) - (b.mythicPlus?.players ?? Infinity) ||
  a.population.rank - b.population.rank ||
  (a.auctions ?? Infinity) - (b.auctions ?? Infinity);

const quieterFirst = (a: Group, b: Group) => lessActiveFirst(a, b) || byName(a.name, b.name);

/** A full leaderboard means more played than counted, so the count gets a "+". */
const mythicPlusOf = ({ mythicPlus }: Group) =>
  mythicPlus ? `${formatCount(mythicPlus.players)}${mythicPlus.capped ? "+" : ""}` : "";

const auctionsOf = ({ auctions }: Group) => (auctions === undefined ? "" : formatCount(auctions));

/** Its Mythic+ players and auctions, where known. */
const describeActivity = (group: Group) =>
  [
    group.mythicPlus && `${mythicPlusOf(group)} M+ players`,
    group.auctions !== undefined && `${auctionsOf(group)} auctions`,
  ].filter(Boolean);

/** Whether any of its realms reads like `search`, however it's written: "tarren" finds Tarren Mill. */
export const matchesRealm = ({ realms }: ConnectedRealm, search: string) => {
  const wanted = lettersOf(search);
  return realms.some(({ slug, name }) =>
    [slug, name].some((text) => lettersOf(text).includes(wanted)),
  );
};

/** The connected realms a watch over `watched` misses, or sees with other realms in them. */
export const unwatchedOf = (
  connectedRealms: readonly ConnectedRealm[],
  watched: readonly { id: number; realms: readonly string[] }[],
) => {
  const slugsOf = (slugs: readonly string[]) => slugs.toSorted().join();
  const watchedSlugs = new Map(watched.map(({ id, realms }) => [id, slugsOf(realms)]));

  return connectedRealms.filter(
    ({ id, realms }) => watchedSlugs.get(id) !== slugsOf(realms.map(({ slug }) => slug)),
  );
};

const describeCharacters = ({ characters, connectedRealm }: Group): Line[] => {
  // A group of one realm needs no realm on each character.
  const showRealm = connectedRealm.realms.length > 1;
  return characters.map(
    ({ name, level, className, realmName }) =>
      `🏠 ${name} · ${level} ${className}${showRealm ? ` · ${realmName}` : ""}`,
  );
};

const describeGroup = (group: Group, detail: Detail): Section => {
  const { connectedRealm, population, characters } = group;
  const { id, language, rolePlaying, hasQueue } = connectedRealm;

  return {
    heading: [
      `${population.mark} ${group.name}`,
      population.label,
      characters.length && `🏠 ${characters.length}`,
      canUseBlackMarket(group) && "🎩",
    ]
      .filter(Boolean)
      .join(" · "),
    lines: [
      [
        language,
        rolePlaying && "RP",
        hasQueue && "Queue",
        ...describeActivity(group),
        detail === "verbose" && `id ${id}`,
      ]
        .filter(Boolean)
        .join(" · "),
      ...describeCharacters(group),
    ],
  };
};

const LANGUAGE_CODES: Record<string, string> = {
  English: "EN",
  German: "DE",
  French: "FR",
  Russian: "RU",
  Spanish: "ES",
  Italian: "IT",
  Portuguese: "PT",
};
// Narrow enough for the whole row to fit a phone's Discord without wrapping.
const REALMS_WIDTH = 26;

const languageCodeOf = (language: string) =>
  LANGUAGE_CODES[language] ?? language.slice(0, 2).toUpperCase();

const realmListOf = ({ connectedRealm }: Group) =>
  pack(
    // English only: a Russian realm's Cyrillic name too would make every row wider.
    connectedRealm.realms.map(({ englishName }) => englishName).toSorted(byName),
    " - ",
    REALMS_WIDTH,
  ).join("\n");

/** One row per connected realm, grouped by language, the language named on its first row only. */
const tableOf = (groups: readonly Group[]): Table => {
  const byLanguage = groups.toSorted(
    (a, b) => byName(a.connectedRealm.language, b.connectedRealm.language) || quieterFirst(a, b),
  );

  // A count nobody has, such as before the first auction sweep, would only be an empty column.
  const columns = [
    {
      name: "Lang",
      cellOf: (group: Group, index: number) => {
        const { language } = group.connectedRealm;
        return byLanguage[index - 1]?.connectedRealm.language === language
          ? ""
          : languageCodeOf(language);
      },
    },
    { name: "ID", cellOf: ({ connectedRealm }: Group) => String(connectedRealm.id) },
    { name: "Pop", cellOf: ({ population }: Group) => population.short },
    { name: "M+", cellOf: mythicPlusOf },
    { name: "AH", cellOf: auctionsOf },
    { name: "Realms", cellOf: realmListOf },
    { name: "Yours", cellOf: ({ characters }: Group) => summarizeCharacters(characters) },
  ].filter(
    ({ name, cellOf }) =>
      name === "Yours" || byLanguage.some((group, index) => cellOf(group, index)),
  );

  return {
    columns: columns.map(({ name }) => name),
    rows: byLanguage.map((group, index) => columns.map(({ cellOf }) => cellOf(group, index))),
  };
};

const describePick = (group: Group): Line => {
  const [highest] = group.characters;

  return [
    `${group.population.mark} ${group.name}`,
    group.population.label,
    group.connectedRealm.language,
    ...describeActivity(group),
    highest && `🏠 ${highest.name} ${highest.level}`,
  ]
    .filter(Boolean)
    .join(" · ");
};

/**
 * Every connected realm, the quietest first, with the player's characters on it. 🎩 marks the
 * ones where a character at the level cap can already bid at the Black Market Auction House;
 * the quietest of the others, Russian ones aside, are suggested for the next one, since fewer
 * players there means fewer bidders. Between equally quiet ones, a character of yours there
 * gives a head start.
 */
export const describeConnectedRealms = (
  connectedRealms: readonly ConnectedRealm[],
  characters: readonly AccountCharacter[],
  {
    unwatched = [],
    suggestBlackMarket = true,
    activity = {},
  }: {
    /** Connected realms the auction watcher misses, to tell the player to add. */
    unwatched?: readonly ConnectedRealm[];
    suggestBlackMarket?: boolean;
    activity?: Activity;
  } = {},
): Report => {
  const groups = connectedRealms
    .map((connectedRealm) => groupOf(connectedRealm, characters, activity))
    .toSorted(quieterFirst);
  const yours = groups.filter(({ characters }) => characters.length).length;
  const realmCount = groups.reduce(
    (count, { connectedRealm }) => count + connectedRealm.realms.length,
    0,
  );
  const picks = groups
    .filter((group) => !canUseBlackMarket(group) && !isRussian(group))
    .toSorted(
      (a, b) =>
        lessActiveFirst(a, b) || highestLevelOf(b) - highestLevelOf(a) || byName(a.name, b.name),
    )
    .slice(0, BMAH_PICKS);

  return (detail) => ({
    title: [
      `🌍 ${plural(groups.length, "connected realm")}`,
      plural(realmCount, "realm"),
      yours && `🏠 ${yours} with your characters`,
    ]
      .filter(Boolean)
      .join(" · "),
    sections: [
      ...(suggestBlackMarket && picks.length
        ? [
            {
              heading: `🎩 Where to level a ${MAX_LEVEL} for the Black Market`,
              lines: picks.map(describePick),
            },
          ]
        : []),
      // A phone shows a table best, a row per connected realm.
      ...(detail === "thin"
        ? [{ lines: [], table: tableOf(groups) }]
        : groups.map((group) => describeGroup(group, detail))),
    ],
    footer: [
      unwatched.length &&
        `⚠️ pnpm ah-watch misses ${unwatched.map((connectedRealm) => groupOf(connectedRealm, []).name).join(", ")}: add to src/constants/servers.ts`,
      !characters.length && "Run pnpm wow-login to mark your characters",
      activity.mythicPlus?.size &&
        "M+: its characters on last week's Mythic+ leaderboards, + where one was full",
      activity.auctions?.size && "AH: auctions in the last snapshot",
      CREDIT,
    ]
      .filter(Boolean)
      .join(" · "),
  });
};
