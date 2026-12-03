import { describe, expect, it } from "vitest";

import { mergeCharacters, parseCharacters, professionsPath } from "./characters.ts";

describe("parseCharacters", () => {
  it("reads comma-separated Name-Realm pairs, splitting at the first hyphen", () => {
    expect(parseCharacters(" Erenndriel-Ravencrest, Alt-Azjol-Nerub ,")).toEqual([
      { name: "Erenndriel", realm: "Ravencrest" },
      { name: "Alt", realm: "Azjol-Nerub" },
    ]);
  });

  it("gives a bare name the default realm", () => {
    expect(parseCharacters("Erenndriel,Alt-Silvermoon", "Ravencrest")).toEqual([
      { name: "Erenndriel", realm: "Ravencrest" },
      { name: "Alt", realm: "Silvermoon" },
    ]);
  });

  it("asks for a realm when a name has none", () => {
    expect(() => parseCharacters("Erenndriel")).toThrow(
      "Erenndriel needs a realm: write it as Name-Realm",
    );
  });
});

describe("mergeCharacters", () => {
  it("adds new characters to the saved ones, once each, and drops the removed ones", () => {
    const merged = mergeCharacters(
      ["Erenndriel-Ravencrest", "Old-Ravencrest"],
      parseCharacters("erenndriel-ravencrest,New-Ravencrest"),
      parseCharacters("OLD-ravencrest"),
    );

    expect(merged).toEqual([
      { name: "Erenndriel", realm: "Ravencrest" },
      { name: "New", realm: "Ravencrest" },
    ]);
  });
});

describe("professionsPath", () => {
  it("uses the realm's slug and the lowercase name", () => {
    expect(professionsPath({ name: "Ëren", realm: "Twisting Nether" })).toBe(
      "/character/twisting-nether/%C3%ABren/professions",
    );
  });

  it("finds the realm's slug however the realm is written", () => {
    const slugOf = (realm: string) => professionsPath({ name: "alt", realm }).split("/")[2];

    // As the game writes cross-realm names: without spaces, hyphens or apostrophes.
    expect(slugOf("TwistingNether")).toBe("twisting-nether");
    expect(slugOf("Azjol-Nerub")).toBe("azjolnerub");
    expect(slugOf("Kael'thas")).toBe("kaelthas");
    expect(slugOf("AggraPortugues")).toBe("aggra-português");
  });
});
