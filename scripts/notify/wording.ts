// The Developer API Terms (2.13) require crediting Blizzard as the data source.
export const CREDIT = "Data from Blizzard Entertainment";

/** Thousands read faster as "42k". */
export const formatThousands = (count: number) =>
  `${(count / 1000).toLocaleString("en-GB", { maximumFractionDigits: 1 })}k`;

/** In full below ten thousand, and in thousands from there. */
export const formatCount = (count: number) =>
  count >= 10_000 ? formatThousands(count) : count.toLocaleString("en-GB");

export const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
