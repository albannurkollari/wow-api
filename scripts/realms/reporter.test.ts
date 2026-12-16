import type { AccountCharacter } from "../blizzard/account.ts";
import type { ConnectedRealm } from "../blizzard/connected-realms.ts";
import type { Detail } from "../notify/types.ts";

import { describe, expect, it } from "vitest";

import { MAX_LEVEL, describeConnectedRealms, matchesRealm, unwatchedOf } from "./reporter.ts";

const CREDIT = "Data from Blizzard Entertainment";

const connectedRealm = (
  id: number,
  population: string,
  realms: [slug: string, name: string, englishName?: string][],
  more: Partial<ConnectedRealm> = {},
): ConnectedRealm => ({
  id,
  population,
  hasQueue: false,
  language: "English",
  rolePlaying: false,
  realms: realms.map(([slug, name, englishName = name]) => ({
    slug,
    name,
    englishName,
    russian: false,
  })),
  ...more,
});

const TARREN_MILL = connectedRealm(1084, "FULL", [
  ["tarren-mill", "Tarren Mill"],
  ["dentarg", "Dentarg"],
]);
const RAVENCREST = connectedRealm(1329, "HIGH", [["ravencrest", "Ravencrest"]]);
const AGGRAMAR = connectedRealm(1325, "LOW", [
  ["aggramar", "Aggramar"],
  ["hellscream", "Hellscream"],
]);
const TALEBOUND = connectedRealm(7128, "RECOMMENDED", [["talebound", "Talebound"]]);
const KAZZAK = connectedRealm(1305, "LOW", [["kazzak", "Kazzak"]], {
  rolePlaying: true,
  hasQueue: true,
});

const character = (
  name: string,
  realm: string,
  realmName: string,
  level: number,
): AccountCharacter => ({
  name,
  realm,
  realmName,
  level,
  className: "Mage",
});

const CHARACTERS = [
  character("Main", "ravencrest", "Ravencrest", MAX_LEVEL),
  character("Banker", "dentarg", "Dentarg", 12),
  character("Alt", "tarren-mill", "Tarren Mill", 40),
  character("Fresh", "hellscream", "Hellscream", 22),
];

const report = (
  detail: Detail = "normal",
  connectedRealms = [TARREN_MILL, RAVENCREST, AGGRAMAR, TALEBOUND, KAZZAK],
  options?: Parameters<typeof describeConnectedRealms>[2],
  characters: readonly AccountCharacter[] = CHARACTERS,
) => describeConnectedRealms(connectedRealms, characters, options)(detail);

describe("describeConnectedRealms", () => {
  it("lists the quietest connected realms first, marking yours and where you can use the Black Market", () => {
    const { title, sections } = report("normal", undefined, { suggestBlackMarket: false });

    expect(title).toBe("🌍 5 connected realms · 7 realms · 🏠 3 with your characters");
    expect(sections.map(({ heading }) => heading)).toEqual([
      "🟢 Aggramar / Hellscream · Low · 🏠 1",
      "🟢 Kazzak · Low",
      "🔵 Talebound · New players",
      "🟠 Ravencrest · High · 🏠 1 · 🎩",
      "🔴 Dentarg / Tarren Mill · Full · 🏠 2",
    ]);
  });

  it("names each character with its realm where the connected realm has several", () => {
    const { sections } = report("normal", [TARREN_MILL, RAVENCREST]);
    const lines = sections.map(({ lines }) => lines);

    expect(lines).toContainEqual(["English", "🏠 Main · 90 Mage"]);
    expect(lines).toContainEqual([
      "English",
      "🏠 Alt · 40 Mage · Tarren Mill",
      "🏠 Banker · 12 Mage · Dentarg",
    ]);
  });

  it("shows the id only at verbose detail", () => {
    expect(report("verbose", [KAZZAK]).sections.at(-1)?.lines).toEqual([
      "English · RP · Queue · id 1305",
    ]);
  });

  it("lays the connected realms out as a table by language at thin detail, your highest character last", () => {
    const GORDUNNI = connectedRealm(
      1602,
      "FULL",
      [["gordunni", "Гордунни (Gordunni)", "Gordunni"]],
      {
        language: "Russian",
      },
    );
    const BIG = connectedRealm(1598, "LOW", [
      ["shattered-halls", "Shattered Halls"],
      ["sunstrider", "Sunstrider"],
      ["ahnqiraj", "Ahn'Qiraj"],
      ["trollbane", "Trollbane"],
    ]);

    expect(report("thin", [GORDUNNI, TARREN_MILL, BIG, RAVENCREST]).sections.at(-1)).toEqual({
      lines: [],
      table: {
        columns: ["Lang", "ID", "Pop", "Realms", "Yours"],
        rows: [
          ["EN", "1598", "Low", "Ahn'Qiraj\nShattered Halls\nSunstrider - Trollbane", ""],
          ["", "1329", "High", "Ravencrest", "Main 90"],
          ["", "1084", "Full", "Dentarg - Tarren Mill", "Alt 40 +1"],
          ["RU", "1602", "Full", "Gordunni", ""],
        ],
      },
    });
  });

  it("suggests the quietest connected realms without a character at the cap, a head start first", () => {
    const [picks] = report().sections;

    expect(picks).toEqual({
      heading: `🎩 Where to level a ${MAX_LEVEL} for the Black Market`,
      lines: [
        "🟢 Aggramar / Hellscream · Low · English · 🏠 Fresh 22",
        "🟢 Kazzak · Low · English",
        "🔵 Talebound · New players · English",
        "🔴 Dentarg / Tarren Mill · Full · English · 🏠 Alt 40",
      ],
    });
  });

  it("ranks a population Blizzard adds later after the known ones", () => {
    const { sections } = report(
      "normal",
      [connectedRealm(1, "BUSTLING", [["new", "New"]]), KAZZAK],
      { suggestBlackMarket: false },
    );

    expect(sections.map(({ heading }) => heading)).toEqual([
      "🟢 Kazzak · Low",
      "❔ New · Bustling",
    ]);
  });

  it("tells which connected realms the watcher misses, and to log in when no characters are known", () => {
    const { title, footer } = report("normal", [TALEBOUND], { unwatched: [TALEBOUND] }, []);

    expect(title).toBe("🌍 1 connected realm · 1 realm");
    expect(footer).toBe(
      `⚠️ pnpm ah-watch misses Talebound: add to src/constants/servers.ts · Run pnpm wow-login to mark your characters · ${CREDIT}`,
    );
  });
});

describe("describeConnectedRealms with activity", () => {
  const ASZUNE = connectedRealm(3666, "LOW", [["aszune", "Aszune"]]);
  const FORDRAGON: ConnectedRealm = {
    ...connectedRealm(1623, "LOW", []),
    language: "Russian",
    realms: [
      {
        slug: "fordragon",
        name: "Дракономор (Fordragon)",
        englishName: "Fordragon",
        russian: true,
      },
    ],
  };
  const activity = {
    mythicPlus: new Map([
      [AGGRAMAR.id, { players: 420, capped: false }],
      [KAZZAK.id, { players: 9000, capped: true }],
      [ASZUNE.id, { players: 120, capped: false }],
      [FORDRAGON.id, { players: 10, capped: false }],
    ]),
    auctions: new Map([
      [AGGRAMAR.id, 31_250],
      [ASZUNE.id, 8_400],
      [TALEBOUND.id, 900],
    ]),
  };

  it("ranks by fewer Mythic+ players, then by population, then fewer auctions, unknown last", () => {
    const { sections } = report("normal", [KAZZAK, AGGRAMAR, ASZUNE, TALEBOUND], {
      suggestBlackMarket: false,
      activity,
    });

    expect(sections.map(({ heading }) => heading)).toEqual([
      "🟢 Aszune · Low",
      "🟢 Aggramar / Hellscream · Low · 🏠 1",
      "🟢 Kazzak · Low",
      "🔵 Talebound · New players",
    ]);
    expect(sections[1]?.lines[0]).toBe("English · 420 M+ players · 31.3k auctions");
    expect(sections[2]?.lines[0]).toBe("English · RP · Queue · 9,000+ M+ players");
  });

  it("puts a busy New players connected realm after quieter ones of any label", () => {
    const TURALYON = connectedRealm(1402, "RECOMMENDED", [
      ["turalyon", "Turalyon"],
      ["doomhammer", "Doomhammer"],
    ]);
    const DIE_ALDOR = connectedRealm(1618, "HIGH", [["die-aldor", "Die Aldor"]]);
    const { sections } = report("normal", [TURALYON, DIE_ALDOR, ASZUNE], {
      suggestBlackMarket: false,
      activity: {
        mythicPlus: new Map([
          [TURALYON.id, { players: 963, capped: true }],
          [DIE_ALDOR.id, { players: 237, capped: false }],
          [ASZUNE.id, { players: 120, capped: false }],
        ]),
      },
    });

    expect(sections.map(({ heading }) => heading)).toEqual([
      "🟢 Aszune · Low",
      "🟠 Die Aldor · High",
      "🔵 Doomhammer / Turalyon · New players",
    ]);
  });

  it("never suggests a Russian connected realm for the Black Market, however quiet", () => {
    const [picks] = report("normal", [FORDRAGON, ASZUNE, AGGRAMAR], { activity }).sections;

    expect(picks?.lines).toEqual([
      "🟢 Aszune · Low · English · 120 M+ players · 8,400 auctions",
      "🟢 Aggramar / Hellscream · Low · English · 420 M+ players · 31.3k auctions · 🏠 Fresh 22",
    ]);
  });

  it("adds the counts as columns, and says what they mean in the footer", () => {
    const { sections, footer } = report("thin", [ASZUNE, KAZZAK], { activity });

    expect(sections.at(-1)?.table).toEqual({
      columns: ["Lang", "ID", "Pop", "M+", "AH", "Realms", "Yours"],
      rows: [
        ["EN", "3666", "Low", "120", "8,400", "Aszune", ""],
        ["", "1305", "Low", "9,000+", "", "Kazzak", ""],
      ],
    });
    expect(footer).toBe(
      `M+: its characters on last week's Mythic+ leaderboards, + where one was full · AH: auctions in the last snapshot · ${CREDIT}`,
    );
  });
});

describe("matchesRealm", () => {
  it("finds a connected realm by part of any realm's name, however it's written", () => {
    expect(matchesRealm(TARREN_MILL, "tarren")).toBe(true);
    expect(matchesRealm(TARREN_MILL, "TarrenMill")).toBe(true);
    expect(matchesRealm(TARREN_MILL, "Dentarg")).toBe(true);
    expect(matchesRealm(TARREN_MILL, "kazzak")).toBe(false);
  });
});

describe("unwatchedOf", () => {
  it("finds connected realms missing from the watched list or joined by other realms since", () => {
    const watched = [
      { id: 1084, realms: ["dentarg", "tarren-mill"] },
      { id: 1325, realms: ["aggramar"] },
    ];

    expect(unwatchedOf([TARREN_MILL, AGGRAMAR, TALEBOUND], watched)).toEqual([AGGRAMAR, TALEBOUND]);
  });
});
