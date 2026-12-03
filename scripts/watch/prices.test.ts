import { describe, expect, it } from "vitest";

import { MIN_RECORDED_LOWS, findUsualPrice, median } from "./prices.ts";

describe("median", () => {
  it("takes the middle price, so one fluke at either end doesn't move it", () => {
    expect(median([2000, 3000, 6000, 1000, 50, 850, 5000])).toBe(2000);
  });

  it("averages the two middle prices of an even count", () => {
    expect(median([10, 40, 20, 30])).toBe(25);
  });

  it("has none without prices", () => {
    expect(median([])).toBeUndefined();
  });
});

describe("findUsualPrice", () => {
  const recorded = (count: number) => Array.from({ length: count }, () => 5000);

  it("uses our own recorded lows once there are enough of them", () => {
    expect(findUsualPrice(recorded(MIN_RECORDED_LOWS), [100, 200, 300])).toEqual({
      price: 5000,
      basis: "recorded",
      count: MIN_RECORDED_LOWS,
    });
  });

  it("uses the current listings until then", () => {
    expect(findUsualPrice(recorded(MIN_RECORDED_LOWS - 1), [100, 200, 300])).toEqual({
      price: 200,
      basis: "listed",
      count: 3,
    });
  });

  it("has none without recorded lows or listings", () => {
    expect(findUsualPrice([], [])).toBeUndefined();
  });
});
