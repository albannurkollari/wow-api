import { describe, expect, it } from "vitest";

import { useTempDir } from "../temp-dir.fixture.ts";
import { buildListing } from "./auctions.fixture.ts";
import { loadLastSweep, saveLastSweep } from "./last-sweep.ts";

describe("saveLastSweep and loadLastSweep", () => {
  const pathTo = useTempDir("last-sweep-");

  it("reads back the sweep it saved", async () => {
    const sweep = {
      sweptAt: "2026-11-27T18:00:00.000Z",
      lastModified: "Fri, 27 Nov 2026 17:55:00 GMT",
      listings: [buildListing()],
      names: {
        items: [[1, { en: "Item" }]] as [number, { en: string }][],
        realms: [["blackrock", { name: "Blackrock", russian: false }]] as [string, never][],
      },
    };

    await saveLastSweep(pathTo("sweep.json"), sweep);

    expect(await loadLastSweep(pathTo("sweep.json"))).toEqual(sweep);
  });

  it("says how to get a sweep when none is saved", async () => {
    await expect(loadLastSweep(pathTo("missing.json"))).rejects.toThrow(
      "let pnpm watch:ah sweep a snapshot first",
    );
  });
});
