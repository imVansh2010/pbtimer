import { describe, expect, it } from "vitest";
import { solve } from "../lib/testSolves";
import type { Penalty } from "../lib/types";
import { casesMet, caseTimes } from "./caseStats";
import { splitsFromMarks } from "./splits";

const met = (oll: string, ollMs: number, penalty: Penalty = "ok") =>
  solve(12_000, penalty, {
    analysis: {
      splits: splitsFromMarks([0, 1000, 6000, 6000 + ollMs, 11_000]),
      pauses: [{ startMs: 6000, endMs: 6400 }],
      cases: { oll },
    },
  });

describe("caseTimes", () => {
  it("lists each case with its median, slowest first", () => {
    const solves = [met("21", 1000), met("27", 3000), met("21", 1500), met("21", 4000)];
    expect(caseTimes(solves, "oll")).toEqual([
      { id: "27", count: 1, ms: 3000, pauseMs: 400 },
      { id: "21", count: 3, ms: 1500, pauseMs: 400 },
    ]);
  });

  it("leaves out DNFs and solves without a named case", () => {
    expect(caseTimes([met("21", 1000, "dnf"), solve(9000)], "oll")).toEqual([]);
    expect(caseTimes([met("21", 1000)], "pll")).toEqual([]);
  });
});

it("puts a solve's case next to the times it came up before", () => {
  const on = (day: number, oll: string, ms: number) => ({
    ...met(oll, ms),
    date: Date.UTC(2026, 0, day),
  });
  const now = on(5, "21", 2000);
  const solves = [now, on(6, "21", 9000), on(2, "21", 1000), on(1, "21", 1400), on(3, "27", 500)];
  expect(casesMet(now, solves)).toEqual([
    {
      phase: "oll",
      id: "21",
      ms: 2000,
      before: 2,
      usual: { usualMs: 1200, deltaMs: 800, change: "slower" },
    },
  ]);
  expect(casesMet(on(3, "33", 900), solves)[0]).toMatchObject({ before: 0, usual: null });
});
