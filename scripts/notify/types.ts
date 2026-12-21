/**
 * A line whose text links somewhere, such as an item name to its Wowhead page. Lines may use
 * Discord's **bold**; receivers that can't show it drop the asterisks.
 */
export type LinkedLine = {
  /** Replaces the usual "•", such as to tell how much an item matters. */
  bullet?: string;
  prefix?: string;
  text: string;
  url: string;
  suffix?: string;
  /** Rows under the line, indented, such as an item's facts one by one. */
  details?: string[];
};

export type Line = string | LinkedLine;

/** Cells lined up under their column names; a cell may span lines, such as a wrapped list. */
export type Table = { columns: string[]; rows: string[][] };

export type Section = {
  heading?: string;
  lines: Line[];
  /** A row between lines, to tell where one ends and the next begins. */
  divider?: string;
  table?: Table;
};

export type Alert = {
  title: string;
  sections: Section[];
  footer?: string;
  /** When the data was current. Each receiver shows it in its own way. */
  time?: Date;
};

export const DETAILS = ["thin", "normal", "verbose"] as const;

/** How much each line tells: thin fits a phone, verbose adds the price history and where to buy. */
export type Detail = (typeof DETAILS)[number];

/** The same news, told at whatever detail each receiver wants. */
export type Report = (detail: Detail) => Alert;

export type Notifier = {
  name: string;
  detail: Detail;
  send: (alert: Alert) => Promise<void>;
};
