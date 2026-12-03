import { writeFile } from "node:fs/promises";

import { describe, expect, it, vi } from "vitest";

import { buildOkResponse, createFakeClient } from "../blizzard/api.fixture.ts";
import { readJsonIfExists } from "../files.ts";
import { useTempDir } from "../temp-dir.fixture.ts";
import { loadItemNames } from "./item-names.ts";

const SPELLTHREAD = {
  en: "Pattern: Sunfire Silk Spellthread",
  ru: "Выкройка: чародейская шелковая нить солнечного огня",
};

describe("loadItemNames", () => {
  const pathTo = useTempDir("item-names-");

  it("looks up each item's English, then Russian name, and keeps them in the table", async () => {
    const { client, get, queue } = createFakeClient();
    queue(
      "/item/1",
      buildOkResponse({ name: SPELLTHREAD.en }),
      buildOkResponse({ name: SPELLTHREAD.ru }),
    );

    const names = await loadItemNames(client, [{ id: 1 }], pathTo("names.json"));

    expect(names).toEqual(new Map([[1, SPELLTHREAD]]));
    expect(get.mock.calls.map(([, options]) => options)).toEqual([
      { namespace: "static", query: { locale: "en_GB" } },
      { namespace: "static", query: { locale: "ru_RU" } },
    ]);
    expect(await readJsonIfExists(pathTo("names.json"))).toEqual({ 1: SPELLTHREAD });
  });

  it("asks the API only for the items not yet in the table", async () => {
    await writeFile(pathTo("names.json"), JSON.stringify({ 1: SPELLTHREAD }));
    const { client, get } = createFakeClient();

    expect(await loadItemNames(client, [{ id: 1 }], pathTo("names.json"))).toEqual(
      new Map([[1, SPELLTHREAD]]),
    );
    expect(get).not.toHaveBeenCalled();
  });

  it("goes by the note when the lookup fails, and keeps nothing to try again next time", async () => {
    const { client } = createFakeClient();
    const log = vi.fn<(message: string) => void>();

    const names = await loadItemNames(
      client,
      [{ id: 2, note: "Mycobloom" }],
      pathTo("names.json"),
      log,
    );

    expect(names).toEqual(new Map([[2, { en: "Mycobloom" }]]));
    expect(log).toHaveBeenCalledWith(
      "⚠️ Could not look up item 2's names: Error: No response queued for /item/2",
    );
    expect(await readJsonIfExists(pathTo("names.json"))).toBeUndefined();
  });
});
