import type { Line, LinkedLine, Section, Table } from "./types.ts";

type RenderLink = (line: LinkedLine) => string;

const ROW_SEPARATOR = "\n";
// A blank line between sections keeps professions apart on a phone.
const SECTION_SEPARATOR = "\n\n";
const BULLET = "•";
// Lines a detail up under the text after the bullet.
const DETAIL_INDENT = "   ";
const COLUMN_GAP = "  ";

export const toPlainText = (line: Line) =>
  typeof line === "string" ? line : `${line.text}${line.suffix ?? ""}`;

const toRow = (line: Line, renderLink: RenderLink) => {
  if (typeof line === "string") return `${BULLET} ${line}`;

  const { bullet = BULLET, prefix, details = [] } = line;
  return [
    `${bullet} ${prefix ? `${prefix} ` : ""}${renderLink(line)}`,
    ...details.map((detail) => `${DETAIL_INDENT}${detail}`),
  ].join(ROW_SEPARATOR);
};

const toRows = ({ heading, lines, divider }: Section, renderLink: RenderLink) => [
  ...(heading ? [`**${heading}**`] : []),
  ...lines.flatMap((line, index) => [
    ...(divider && index ? [divider] : []),
    toRow(line, renderLink),
  ]),
];

/** The column names over a rule, and each row as its lines, every column padded to line up. */
export const formatTable = ({ columns, rows }: Table) => {
  const linesOf = (cell = "") => cell.split(ROW_SEPARATOR);
  const widths = columns.map((column, index) =>
    Math.max(
      column.length,
      ...rows.flatMap((row) => linesOf(row[index]).map(({ length }) => length)),
    ),
  );
  const toLine = (cells: readonly string[]) =>
    cells
      .map((cell, index) => cell.padEnd(widths[index] ?? 0))
      .join(COLUMN_GAP)
      .trimEnd();

  return {
    header: [toLine(columns), toLine(widths.map((width) => "-".repeat(width)))],
    rows: rows.map((row) => {
      const cells = columns.map((_, index) => linesOf(row[index]));
      const height = Math.max(...cells.map(({ length }) => length));
      return Array.from({ length: height }, (_, line) =>
        toLine(cells.map((lines) => lines[line] ?? "")),
      ).join(ROW_SEPARATOR);
    }),
  };
};

const tableRowsOf = (table: Table | undefined) => {
  if (!table) return [];

  const { header, rows } = formatTable(table);
  return [...header, ...rows];
};

/** With a `ruler`, a line of it opens and closes each section. */
export const toText = (
  sections: readonly Section[],
  renderLink: RenderLink = toPlainText,
  ruler?: string,
) =>
  sections
    .map((section) => {
      const rows = [...toRows(section, renderLink), ...tableRowsOf(section.table)];
      return (ruler ? [ruler, ...rows, ruler] : rows).join(ROW_SEPARATOR);
    })
    .join(SECTION_SEPARATOR);

/** Joins pieces into parts of at most `maxLength`; a longer piece gets a part of its own. */
export const pack = (pieces: readonly string[], separator: string, maxLength: number) => {
  const parts: string[] = [];

  for (const piece of pieces) {
    const last = parts.at(-1);

    if (last !== undefined && last.length + separator.length + piece.length <= maxLength) {
      parts[parts.length - 1] = `${last}${separator}${piece}`;
    } else parts.push(piece);
  }

  return parts;
};

/** Splits a table between rows, its header over each part, each part wrapped by `codeBlock`. */
const tableBlocks = (table: Table, codeBlock: (text: string) => string, maxLength: number) => {
  const { header, rows } = formatTable(table);
  const block = (body: string) => codeBlock([...header, body].join(ROW_SEPARATOR));

  return pack(rows, ROW_SEPARATOR, maxLength - block("").length).map(block);
};

/**
 * The same text in parts of at most `maxLength`, split between sections where it can and between
 * rows where it must. `codeBlock` wraps each part of a table, such as in a monospace block.
 */
export const toTextParts = (
  sections: readonly Section[],
  renderLink: RenderLink,
  maxLength: number,
  codeBlock: (text: string) => string = (text) => text,
) => {
  const blocks = sections.flatMap((section) => {
    const textBlocks = pack(toRows(section, renderLink), ROW_SEPARATOR, maxLength);
    if (!section.table) return textBlocks;

    // The heading rides with the table's first part, rather than in a message of its own.
    const lead = textBlocks.at(-1);
    const room = lead === undefined ? 0 : lead.length + SECTION_SEPARATOR.length;
    if (lead === undefined || room > maxLength / 2) {
      return [...textBlocks, ...tableBlocks(section.table, codeBlock, maxLength)];
    }

    const [first, ...rest] = tableBlocks(section.table, codeBlock, maxLength - room);
    return [
      ...textBlocks.slice(0, -1),
      first ? `${lead}${SECTION_SEPARATOR}${first}` : lead,
      ...rest,
    ];
  });
  const parts = pack(blocks, SECTION_SEPARATOR, maxLength);

  return parts.length ? parts : [""];
};
