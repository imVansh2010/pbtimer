import { describe, expect, it } from "vitest";
import { findPersonalBest, type History } from "./personalBest";
import { computeStats } from "./stats";
import { solve, times } from "./testSolves";
import type { Solve } from "./types";

const history = (solves: Solve[]): History => ({ solves, stats: computeStats(solves) });
const check = (seconds: number, all: Solve[], session: Solve[]) =>
  findPersonalBest(solve(seconds * 1000), seconds * 1000, history(all), history(session));

describe("findPersonalBest", () => {
  it("ranks an all-time single above a session one", () => {
    expect(check(9, times(10), times(12))).toEqual({ kind: "single", scope: "all" });
    expect(check(11, times(10), times(12))).toEqual({ kind: "single", scope: "session" });
  });

  it("spots a better average without a better single", () => {
    const solves = times(12, 12, 12, 9, 13);
    expect(check(10, solves, solves)).toEqual({ kind: "ao5", scope: "all" });
  });

  it("needs an old average to beat, and ignores DNFs", () => {
    expect(check(11, times(9, 10, 10, 10), times(9, 10, 10, 10))).toBeNull();
    expect(
      findPersonalBest(
        solve(1000, "dnf"),
        Infinity,
        history(times(9, 9, 9, 9, 9)),
        history(times(9, 9, 9, 9, 9)),
      ),
    ).toBeNull();
  });
});
