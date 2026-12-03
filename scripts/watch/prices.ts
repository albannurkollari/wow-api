/** Fewer recorded lows than this say too little; the current listings stand in until then. */
export const MIN_RECORDED_LOWS = 10;

export type UsualPrice = {
  /** In gold, per item. */
  price: number;
  /** Whether the price comes from our recorded lows or from the listings up right now. */
  basis: "recorded" | "listed";
  /** How many prices it was taken from. */
  count: number;
};

/** The middle price, which one fluke at either end can't drag the way it drags an average. */
export const median = (prices: readonly number[]) => {
  if (!prices.length) return undefined;

  const sorted = prices.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  // Both exist, since the list isn't empty.
  const upper = sorted[middle]!;
  return sorted.length % 2 ? upper : (sorted[middle - 1]! + upper) / 2;
};

export const findUsualPrice = (
  recordedLows: readonly number[],
  listedPrices: readonly number[],
): UsualPrice | undefined => {
  const [basis, prices] =
    recordedLows.length >= MIN_RECORDED_LOWS
      ? (["recorded", recordedLows] as const)
      : (["listed", listedPrices] as const);
  const price = median(prices);

  return price === undefined ? undefined : { price, basis, count: prices.length };
};
