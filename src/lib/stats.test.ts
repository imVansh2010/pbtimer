import { describe, expect, it } from "vitest";
import {
  averageOf,
  computeStats,
  effectiveMs,
  histogram,
  medianOfValues,
  recentValidTimes,
  trendSeries,
  validTimes,
} from "./stats";
import { solve, times } from "./testSolves";

describe("effectiveMs", () => {
  it("applies penalties", () => {
    expect(effectiveMs(solve(9870))).toBe(9870);
    expect(effectiveMs(solve(9870, "plus2"))).toBe(11_870);
    expect(effectiveMs(solve(9870, "dnf"))).toBe(Infinity);
  });
});

describe("averageOf", () => {
  it("drops the best and worst of five", () => {
    expect(averageOf(times(1, 10, 11, 12, 99), 5)).toBe(11_000);
  });

  it("counts one DNF as the dropped worst and two as a DNF average", () => {
    expect(averageOf(times("dnf", 10, 11, 12, 13), 5)).toBe(12_000);
    expect(averageOf(times("dnf", "dnf", 11, 12, 13), 5)).toBe(Infinity);
  });

  it("takes a plain mean of three", () => {
    expect(averageOf(times(10, 11, 15), 3)).toBe(12_000);
    expect(averageOf(times(10, "dnf", 15), 3)).toBe(Infinity);
  });

  it("uses only the newest n", () => {
    expect(averageOf(times(10, 10, 10, 10, 10, 99), 5)).toBe(10_000);
  });

  it("returns null without enough solves", () => {
    expect(averageOf(times(10, 11, 12, 13), 5)).toBeNull();
    expect(averageOf(times(10, 11), 2)).toBeNull();
  });
});

describe("computeStats", () => {
  it("summarises a session with a DNF", () => {
    const stats = computeStats(times(10, "dnf", 12, 14, 16, 18));
    expect(stats).toMatchObject({
      count: 6,
      validCount: 5,
      dnfCount: 1,
      best: 10_000,
      worst: 18_000,
      mean: 14_000,
      totalMs: 70_000,
      ao5: 14_000,
      bestAo5: 14_000,
      worstAo5: 16_000,
      ao12: null,
      bestAo12: null,
    });
  });

  it("handles an empty session", () => {
    expect(computeStats([])).toMatchObject({ count: 0, best: null, mean: null, totalMs: 0 });
  });
});

describe("chart data", () => {
  const solves = times(12, "dnf", 10);

  it("lists valid times oldest first", () => {
    expect(validTimes(solves)).toEqual([10_000, 12_000]);
    expect(recentValidTimes(solves, 1)).toEqual([12_000]);
  });

  it("keeps a DNF in the trend as a gap", () => {
    expect(trendSeries(solves).map((point) => point.value)).toEqual([10_000, null, 12_000]);
    expect(trendSeries(solves).at(-1)?.mean).toBe(11_000);
  });

  it("finds the median without reordering the input", () => {
    const values = [3, 1, 2, 4];
    expect(medianOfValues(values)).toBe(2.5);
    expect(values).toEqual([3, 1, 2, 4]);
  });

  it("puts every value in one histogram bucket", () => {
    const buckets = histogram([1000, 2000, 3000, 4000], 3);
    expect(buckets.reduce((sum, bucket) => sum + bucket.count, 0)).toBe(4);
    expect(histogram([])).toEqual([]);
  });
});
