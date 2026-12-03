import { CONNECTED_REALMS } from "../../src/constants/servers.ts";

export type Character = { name: string; realm: string };

const SEPARATOR = "-";

export const formatCharacter = ({ name, realm }: Character) => `${name}${SEPARATOR}${realm}`;

const sameCharacter = (a: Character, b: Character) =>
  formatCharacter(a).toLowerCase() === formatCharacter(b).toLowerCase();

/** Reads `Name-Realm, …`; names never contain a hyphen, but realms such as Azjol-Nerub do. */
export const parseCharacters = (input: string, defaultRealm?: string): Character[] =>
  input
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const at = entry.indexOf(SEPARATOR);
      const name = at === -1 ? entry : entry.slice(0, at);
      const realm = at === -1 ? defaultRealm : entry.slice(at + 1);
      if (!realm) throw new Error(`${name} needs a realm: write it as Name${SEPARATOR}Realm`);

      return { name, realm };
    });

/** The saved characters plus the added ones, minus the removed ones, each once. */
export const mergeCharacters = (
  saved: readonly string[],
  added: readonly Character[],
  removed: readonly Character[],
) =>
  [...parseCharacters(saved.join(",")), ...added].filter(
    (character, index, all) =>
      all.findIndex((other) => sameCharacter(character, other)) === index &&
      !removed.some((other) => sameCharacter(character, other)),
  );

/** Letters and digits only, without accents: how a realm reads however it's written. */
const lettersOf = (text: string) =>
  text
    .normalize("NFD")
    .replaceAll(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

const SLUGS = new Map(
  CONNECTED_REALMS.flatMap(({ realms }) => realms).map((slug) => [lettersOf(slug), slug]),
);

/** The game drops spaces in cross-realm names (TwistingNether), but the API needs the slug. */
const toSlug = (realm: string) =>
  SLUGS.get(lettersOf(realm)) ?? realm.toLowerCase().replaceAll(" ", "-");

export const professionsPath = ({ name, realm }: Character) =>
  `/character/${toSlug(realm)}/${encodeURIComponent(name.toLowerCase())}/professions`;
