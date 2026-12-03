import { describe, expect, it } from "vitest";

import { fuzzyMatches } from "./fuzzy.ts";

describe("fuzzyMatches", () => {
  it.each([
    ["bnlk", "Banilock · 90 Warlock · Twisting Nether"],
    ["BANI tw", "Banilock · 90 Warlock · Twisting Nether"],
    ["anduin", "Ánduin · 80 Priest · Ravencrest"],
    ["", "anything"],
  ])("finds %j in %j", (search, text) => {
    expect(fuzzyMatches(search, text)).toBe(true);
  });

  it.each([
    ["klb", "Banilock"],
    ["banilocks", "Banilock"],
  ])("doesn't find %j in %j, out of order or missing", (search, text) => {
    expect(fuzzyMatches(search, text)).toBe(false);
  });
});
