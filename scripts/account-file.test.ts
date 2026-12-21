import { describe, expect, it } from "vitest";

import {
  charactersByRealm,
  charactersOn,
  loadAccount,
  saveAccount,
  sharedAuctionHouses,
  summarizeCharacters,
} from "./account-file.ts";
import { useTempDir } from "./temp-dir.fixture.ts";

const character = (name: string, realm: string, level = 90) => ({
  name,
  realm,
  realmName: realm,
  level,
  className: "Mage",
});

describe("loadAccount and saveAccount", () => {
  const pathTo = useTempDir("account-");

  it("reads back the account it saved", async () => {
    const account = {
      excludedAccounts: [12],
      characters: [character("Banimage", "twisting-nether")],
    };

    await saveAccount(pathTo("account.json"), account);

    expect(await loadAccount(pathTo("account.json"))).toEqual(account);
  });

  it("has no characters before the first login", async () => {
    expect(await loadAccount(pathTo("missing.json"))).toEqual({
      excludedAccounts: [],
      characters: [],
    });
  });
});

describe("charactersByRealm", () => {
  it("counts the characters on each realm", () => {
    expect(
      charactersByRealm([
        character("Banilock", "twisting-nether"),
        character("Banidruid", "twisting-nether"),
        character("Buster", "ravencrest"),
      ]),
    ).toEqual(
      new Map([
        ["twisting-nether", 2],
        ["ravencrest", 1],
      ]),
    );
  });
});

describe("charactersOn and summarizeCharacters", () => {
  const CHARACTERS = [
    character("Ahbustersong", "shadowsong", 10),
    character("Banimage", "twisting-nether"),
    character("Shadowalt", "shadowsong", 30),
    character("Aszalt", "aszune", 20),
  ];

  it("finds the characters on any realm of a connected realm, highest first", () => {
    expect(charactersOn(["aszune", "shadowsong"], CHARACTERS).map(({ name }) => name)).toEqual([
      "Shadowalt",
      "Aszalt",
      "Ahbustersong",
    ]);
  });

  it("tells the highest and how many more, or nothing without any", () => {
    expect(summarizeCharacters(charactersOn(["aszune", "shadowsong"], CHARACTERS))).toBe(
      "Shadowalt 30 +2",
    );
    expect(summarizeCharacters(charactersOn(["twisting-nether"], CHARACTERS))).toBe("Banimage 90");
    expect(summarizeCharacters([])).toBe("");
    expect(
      summarizeCharacters(charactersOn(["aszune", "shadowsong"], CHARACTERS), { level: false }),
    ).toMatch(/^\S+ \+\d+$/);
  });
});

describe("sharedAuctionHouses", () => {
  const CONNECTED = [
    { id: 1, realms: ["twisting-nether"] },
    { id: 2, realms: ["dentarg", "tarren-mill"] },
    { id: 3, realms: ["ravencrest"] },
  ];

  it("lists, highest first, the characters on an auction house a low one shares", () => {
    expect(
      sharedAuctionHouses(
        [
          character("Venndetta", "twisting-nether", 1),
          character("Banilock", "twisting-nether"),
          character("Orrii", "twisting-nether", 50),
          character("Buster", "ravencrest", 10),
        ],
        CONNECTED,
      ),
    ).toEqual([
      [
        character("Banilock", "twisting-nether"),
        character("Orrii", "twisting-nether", 50),
        character("Venndetta", "twisting-nether", 1),
      ],
    ]);
  });

  it("counts characters on connected realms as sharing one auction house", () => {
    expect(
      sharedAuctionHouses(
        [character("Bani", "tarren-mill", 70), character("Alt", "dentarg", 8)],
        CONNECTED,
      ),
    ).toEqual([[character("Bani", "tarren-mill", 70), character("Alt", "dentarg", 8)]]);
  });

  it("lists an auction house where every character is low", () => {
    expect(
      sharedAuctionHouses(
        [character("One", "ravencrest", 1), character("Ten", "ravencrest", 10)],
        CONNECTED,
      ),
    ).toEqual([[character("Ten", "ravencrest", 10), character("One", "ravencrest", 1)]]);
  });

  it("lists characters on different connected realms, however high", () => {
    expect(
      sharedAuctionHouses(
        [character("Bani", "tarren-mill", 90), character("Main", "dentarg", 80)],
        CONNECTED,
      ),
    ).toEqual([[character("Bani", "tarren-mill", 90), character("Main", "dentarg", 80)]]);
  });

  it("groups them by realm, highest first within each", () => {
    expect(
      sharedAuctionHouses(
        [
          character("Alt", "dentarg", 80),
          character("Low", "tarren-mill", 10),
          character("Main", "tarren-mill", 90),
        ],
        CONNECTED,
      ),
    ).toEqual([
      [
        character("Main", "tarren-mill", 90),
        character("Low", "tarren-mill", 10),
        character("Alt", "dentarg", 80),
      ],
    ]);
  });

  it("leaves out an auction house where no character is low", () => {
    expect(
      sharedAuctionHouses(
        [character("Banilock", "twisting-nether"), character("Banimage", "twisting-nether")],
        CONNECTED,
      ),
    ).toEqual([]);
  });
});
