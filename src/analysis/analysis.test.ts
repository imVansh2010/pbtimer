import { describe, expect, it } from "vitest";
import { sanitizeSolve } from "../lib/solve";
import { solve } from "../lib/testSolves";
import type { Analysis, Solve } from "../lib/types";
import { buildReport, phaseTimes } from "./report";
import { addPause, boundariesOf, moveBoundary, sanitizeAnalysis, splitsFromMarks } from "./splits";
import { summarize } from "./summary";

const analysis = (marks: number[], pauses: Array<[number, number]> = []): Analysis => ({
  splits: splitsFromMarks(marks),
  pauses: pauses.map(([startMs, endMs]) => ({ startMs, endMs })),
});

/** A 10 s solve: cross 0.5–2, F2L to 7, OLL to 8.5, PLL to 9.8. */
const USUAL = [500, 2000, 7000, 8500, 9800];

const at = (day: number, data: Analysis): Solve =>
  solve(10_000, "ok", { date: Date.UTC(2026, 0, day), analysis: data });

describe("splits", () => {
  it("turns five marks into four splits and back", () => {
    expect(boundariesOf(splitsFromMarks(USUAL))).toEqual(USUAL);
    expect(splitsFromMarks([1, 2])).toEqual([]);
  });

  it("moves a mark no further than its neighbours", () => {
    const splits = splitsFromMarks(USUAL);
    expect(boundariesOf(moveBoundary(splits, 1, 9000, 10_000))[1]).toBe(7000);
    expect(boundariesOf(moveBoundary(splits, 0, -50, 10_000))[0]).toBe(0);
    expect(boundariesOf(moveBoundary(splits, 4, 20_000, 10_000))[4]).toBe(10_000);
  });

  it("merges pauses that touch", () => {
    const pauses = addPause(addPause([], 100, 300), 900, 800);
    expect(pauses).toEqual([
      { startMs: 100, endMs: 300 },
      { startMs: 800, endMs: 900 },
    ]);
    expect(addPause(pauses, 250, 850)).toEqual([{ startMs: 100, endMs: 900 }]);
    expect(addPause(pauses, 50, 50)).toBe(pauses);
  });

  it("drops damaged analysis", () => {
    const good = analysis(USUAL, [[100, 200]]);
    expect(sanitizeAnalysis(good)).toEqual(good);
    expect(sanitizeAnalysis({ splits: good.splits.slice(1), pauses: [] })).toBeNull();
    expect(sanitizeAnalysis({ splits: [...good.splits].reverse() })).toBeNull();
    expect(sanitizeAnalysis({ pauses: [{ startMs: 5, endMs: 1 }, null] })).toBeNull();
    expect(sanitizeAnalysis("nope")).toBeNull();
  });

  it("keeps analysis through an import", () => {
    const original = at(1, analysis(USUAL, [[100, 200]]));
    expect(sanitizeSolve(original)?.analysis).toEqual(original.analysis);
  });
});

describe("report", () => {
  it("splits a pause's time between the phases it covers", () => {
    const times = phaseTimes(analysis(USUAL, [[6800, 8200]]));
    expect(times.map((phase) => phase.pauseMs)).toEqual([0, 200, 1200, 0]);
    expect(times[2]).toMatchObject({ ms: 1500, turningMs: 300 });
  });

  const history = [1, 2, 3, 4, 5].map((day) => at(day, analysis(USUAL, [[7000, 7600]])));

  it("compares with the usual once there are five earlier solves", () => {
    const slow = at(9, analysis([500, 2000, 7000, 9300, 9800], [[7000, 8400]]));
    const report = buildReport(slow, [...history, slow])!;
    expect(report.hasUsual).toBe(true);
    expect(report.slowdowns[0]).toEqual({
      text: "You paused 1.4s before OLL. Your usual is 0.6s.",
      atMs: 7000,
    });
    expect(report.startDelayMs).toBe(500);
    expect(report.stopDelayMs).toBe(200);
  });

  it("credits a whole straddling pause to the phase it leads into", () => {
    const straddling = at(9, analysis(USUAL, [[6600, 8000]]));
    expect(buildReport(straddling, history)!.slowdowns[0]!.text).toBe(
      "You paused 1.4s before OLL. Your usual is 0.6s.",
    );
  });

  it("says nothing is slow about a usual solve", () => {
    const same = at(9, analysis(USUAL, [[7000, 7600]]));
    expect(buildReport(same, history)!.slowdowns).toEqual([]);
  });

  it("only describes the solve itself before that", () => {
    const report = buildReport(at(9, analysis(USUAL, [[2100, 2900]])), history.slice(0, 2))!;
    expect(report.hasUsual).toBe(false);
    expect(report.slowdowns.map((s) => s.text)).toEqual([
      "You paused 0.8s, before F2L.",
      "F2L took 5.0s, 50% of the solve.",
    ]);
  });

  it("ignores later solves and handles pauses without phases", () => {
    const early = at(1, analysis(USUAL));
    expect(buildReport(early, history)!.hasUsual).toBe(false);
    expect(buildReport(at(1, analysis([], [[1000, 2500]])), [])!.slowdowns).toEqual([
      { text: "You paused 1.5s.", atMs: 1000 },
    ]);
  });
});

describe("summary", () => {
  it("has nothing to say before a solve is marked", () => {
    expect(summarize([solve(10_000)])).toBeNull();
  });

  it("takes the typical time of each phase from reviewed solves", () => {
    const older = at(1, analysis(USUAL));
    const newer = at(2, analysis([0, 2500, 8500, 9000, 9900]));
    const dnf = { ...at(3, analysis(USUAL)), penalty: "dnf" as const };
    const summary = summarize([older, newer, dnf, solve(10_000)])!;
    expect(summary.count).toBe(2);
    expect(summary.latest).toBe(newer);
    expect(phaseTimes(summary.typical).map((phase) => phase.ms)).toEqual([2000, 5500, 1000, 1100]);
    expect(summary.totalMs).toBe(9600);
  });
});
