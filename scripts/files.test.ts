import { mkdir, writeFile } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import { readIfExists, readJsonIfExists, writeJson } from "./files.ts";
import { useTempDir } from "./temp-dir.fixture.ts";

describe("readIfExists", () => {
  const pathTo = useTempDir("files-");

  it("reads the file", async () => {
    await writeFile(pathTo("a.txt"), "hello");

    expect(await readIfExists(pathTo("a.txt"))).toBe("hello");
  });

  it("has nothing for a missing file", async () => {
    expect(await readIfExists(pathTo("missing.txt"))).toBeUndefined();
  });

  it("fails on any other error, so a caller never overwrites what it couldn't read", async () => {
    await mkdir(pathTo("folder"));

    await expect(readIfExists(pathTo("folder"))).rejects.toThrow("EISDIR");
  });
});

describe("readJsonIfExists and writeJson", () => {
  const pathTo = useTempDir("files-json-");

  it("round-trips data as indented JSON with a final newline", async () => {
    await writeJson(pathTo("a.json"), { items: [1] });

    expect(await readIfExists(pathTo("a.json"))).toBe('{\n  "items": [\n    1\n  ]\n}\n');
    expect(await readJsonIfExists(pathTo("a.json"))).toEqual({ items: [1] });
  });

  it("has nothing for a missing file", async () => {
    expect(await readJsonIfExists(pathTo("missing.json"))).toBeUndefined();
  });
});
