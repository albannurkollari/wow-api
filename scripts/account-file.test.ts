import { describe, expect, it } from "vitest";

import { charactersByRealm, loadAccount, saveAccount } from "./account-file.ts";
import { useTempDir } from "./temp-dir.fixture.ts";

const character = (name: string, realm: string) => ({
  name,
  realm,
  realmName: realm,
  level: 90,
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
