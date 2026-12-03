import { readFile, writeFile } from "node:fs/promises";

/** Reads a text file; only a missing file counts as empty, so other errors never lead to an overwrite. */
export const readIfExists = (filePath: string) =>
  readFile(filePath, "utf-8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });

export const readJsonIfExists = async (filePath: string): Promise<unknown> => {
  const text = await readIfExists(filePath);
  return text === undefined ? undefined : JSON.parse(text);
};

export const writeJson = (filePath: string, data: unknown) =>
  writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf-8");
