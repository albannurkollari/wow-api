import type { Line, LinkedLine, Section } from "./types.ts";

type RenderLink = (line: LinkedLine) => string;

const ROW_SEPARATOR = "\n";
// A blank line between sections keeps professions apart on a phone.
const SECTION_SEPARATOR = "\n\n";
const BULLET = "•";

export const toPlainText = (line: Line) =>
  typeof line === "string" ? line : `${line.text}${line.suffix ?? ""}`;

const toRow = (line: Line, renderLink: RenderLink) => {
  if (typeof line === "string") return `${BULLET} ${line}`;

  const { bullet = BULLET, prefix } = line;
  return `${bullet} ${prefix ? `${prefix} ` : ""}${renderLink(line)}`;
};

const toRows = ({ heading, lines }: Section, renderLink: RenderLink) => [
  ...(heading ? [`**${heading}**`] : []),
  ...lines.map((line) => toRow(line, renderLink)),
];

/** With a `ruler`, a line of it opens and closes each section. */
export const toText = (
  sections: readonly Section[],
  renderLink: RenderLink = toPlainText,
  ruler?: string,
) =>
  sections
    .map((section) => {
      const rows = toRows(section, renderLink);
      return (ruler ? [ruler, ...rows, ruler] : rows).join(ROW_SEPARATOR);
    })
    .join(SECTION_SEPARATOR);

/** Joins pieces into parts of at most `maxLength`; a longer piece gets a part of its own. */
const pack = (pieces: readonly string[], separator: string, maxLength: number) => {
  const parts: string[] = [];

  for (const piece of pieces) {
    const last = parts.at(-1);

    if (last !== undefined && last.length + separator.length + piece.length <= maxLength) {
      parts[parts.length - 1] = `${last}${separator}${piece}`;
    } else parts.push(piece);
  }

  return parts;
};

/** The same text in parts of at most `maxLength`, split between sections where it can and between rows where it must. */
export const toTextParts = (
  sections: readonly Section[],
  renderLink: RenderLink,
  maxLength: number,
) => {
  const blocks = sections.flatMap((section) =>
    pack(toRows(section, renderLink), ROW_SEPARATOR, maxLength),
  );
  const parts = pack(blocks, SECTION_SEPARATOR, maxLength);

  return parts.length ? parts : [""];
};
