import { describe, expect, it } from "vitest";
import { sanitizeSolve } from "../lib/solve";
import { solve } from "../lib/testSolves";
import type { Analysis, Solve } from "../lib/types";
import { changeText, compare, fastestText, phasesText, totalText } from "./compare";
import { buildReport, compareEach, phaseTimes } from "./report";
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
    const counted = { ...good, turns: [8, 30, 9, 15] };
    expect(sanitizeAnalysis(counted)).toEqual(counted);
    expect(sanitizeAnalysis({ ...good, turns: [8, -1, "9", 15] })).toEqual(good);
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

  it("compares with the usual once there are enough earlier solves", () => {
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

  it("doesn't call no pause a usual of zero", () => {
    const steady = [1, 2, 3].map((day) => at(day, analysis(USUAL)));
    expect(buildReport(at(9, analysis(USUAL, [[7000, 8000]])), steady)!.slowdowns[0]!.text).toBe(
      "You paused 1.0s before OLL. You usually don't pause there.",
    );
  });

  it("says nothing is slow about a usual solve", () => {
    const same = at(9, analysis(USUAL, [[7000, 7600]]));
    expect(buildReport(same, history)!.slowdowns).toEqual([]);
  });

  it("lists a phase that is slower only when its pause and turning are added up", () => {
    // OLL: 0.15 s more pause and 0.15 s more turning than usual.
    const slow = at(9, analysis([500, 2000, 7000, 8800, 10_100], [[7000, 7750]]));
    const report = buildReport(slow, history)!;
    expect(report.phases[2]!.usual!.change).toBe("slower");
    expect(report.slowdowns.map((s) => s.text)).toEqual(["OLL took 1.8s. Your usual is 1.5s."]);
  });

  it("only lists what the colors agree with", () => {
    // 0.24 s more on a 5 s phase is within 5%, and OLL turned slower but skipped its pause.
    const report = buildReport(at(9, analysis([500, 2000, 7240, 8740, 10_000])), history)!;
    expect(report.phases[1]!.usual!.change).toBe("same");
    expect(report.slowdowns).toEqual([]);
    // A longer pause before OLL, but OLL was still the faster for it.
    const quick = buildReport(
      at(9, analysis([500, 2000, 7000, 8100, 9400], [[7000, 7900]])),
      history,
    )!;
    expect(quick.phases[2]!.usual!.change).toBe("faster");
    expect(quick.slowdowns.map((s) => s.text).join()).not.toContain("OLL");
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

describe("comparison", () => {
  const history = [1, 2, 3].map((day) => at(day, analysis(USUAL)));

  it("calls small differences the same, with more room on long times", () => {
    expect(compare(1150, 1000).change).toBe("same");
    expect(compare(1300, 1000).change).toBe("slower");
    expect(compare(10_300, 10_000).change).toBe("same");
    expect(changeText(compare(700, 1000))).toBe("−0.3s");
    expect(changeText(compare(2400, 1000))).toBe("+1.4s");
  });

  it("says how the solve and its phases went against the usual", () => {
    // Cross 1.5 s as usual, F2L 6.4 instead of 5, OLL 1.5, PLL 0.8 instead of 1.3.
    const now = { ...at(9, analysis([500, 2000, 8400, 9900, 10_700])), ms: 10_900 };
    const report = buildReport(now, history)!;
    expect(report.phases.map((phase) => phase.usual?.change)).toEqual([
      "same",
      "slower",
      "same",
      "faster",
    ]);
    expect(totalText(report)).toBe("You typically solve in 10.0s. This one was 0.9s slower.");
    expect(phasesText(report)).toBe("You lost 1.4s in F2L and gained 0.5s in PLL.");
  });

  it("compares the time alone while few solves have splits", () => {
    const timed = [1, 2, 3].map((day) => ({ ...solve(12_000), date: Date.UTC(2026, 0, day) }));
    const report = buildReport(at(9, analysis(USUAL)), [...timed, ...history.slice(0, 2)])!;
    expect(report.hasUsual).toBe(false);
    expect(report.reviewed).toBe(2);
    expect(report.phases[0]!.usual).toBeNull();
    expect(phasesText(report)).toBeNull();
    expect(totalText(report)).toBe("You typically solve in 12.0s. This one was 2.0s faster.");
  });

  it("counts a +2, and leaves the total out for a DNF", () => {
    const plus2 = { ...at(9, analysis(USUAL)), ms: 9000, penalty: "plus2" as const };
    expect(totalText(buildReport(plus2, history)!)).toBe(
      "You typically solve in 10.0s. This one was 1.0s slower, counting the +2.",
    );
    const dnf = buildReport({ ...plus2, penalty: "dnf" }, history)!;
    expect(dnf.total).toBeNull();
    expect(dnf.phases[0]!.usual!.change).toBe("same");
    // A +2 in the past makes the usual slower too.
    const penalized = history.map((solve) => ({ ...solve, penalty: "plus2" as const }));
    expect(buildReport(at(9, analysis(USUAL)), penalized)!.total!.usualMs).toBe(12_000);
  });

  it("points out the fastest phases once there are enough solves to beat", () => {
    const quick = at(9, analysis([500, 1800, 6800, 8000, 9300]));
    const five = [1, 2, 3, 4, 5].map((day) => at(day, analysis(USUAL)));
    expect(fastestText(buildReport(quick, five)!)).toBe("Your fastest cross and OLL in 6 solves.");
    expect(fastestText(buildReport(quick, history)!)).toBeNull();
    const lucky = { ...quick, analysis: { ...quick.analysis!, cases: { oll: "skip" } } };
    expect(fastestText(buildReport(lucky, five)!)).toBe("Your fastest cross in 6 solves.");
  });

  it("compares every solve in a list the way its own report does", () => {
    const later = [
      at(4, analysis([500, 2000, 8400, 9900, 10_700])),
      { ...at(5, analysis([500, 4000, 8400, 9900, 10_700])), penalty: "dnf" as const },
      at(6, analysis([200, 1500, 6000, 9000, 9900])),
    ];
    const all = [...later, ...history];
    const each = compareEach(all);
    expect([...each.keys()].sort()).toEqual(later.map((solve) => solve.id).sort());
    for (const solve of later) {
      expect(each.get(solve.id)).toEqual(
        buildReport(solve, all)!.phases.map((phase) => phase.usual),
      );
    }
  });

  it("has nothing to say about a first solve", () => {
    expect(totalText(buildReport(at(1, analysis(USUAL)), [])!)).toBeNull();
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
