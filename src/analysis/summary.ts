/** What the reviewed solves say together: the typical time each phase takes. */
import { medianOfValues } from "../lib/stats";
import type { Analysis, Solve } from "../lib/types";
import { phaseTimes } from "./report";
import { PHASES, splitsFromMarks } from "./splits";

/** Recent solves only, so the picture follows how you solve now. */
const RECENT = 20;

export interface Summary {
  /** How many solves went into it. */
  count: number;
  /** The most recent of them. */
  latest: Solve;
  /** The median of each phase laid end to end, so it draws like one solve. */
  typical: Analysis;
  totalMs: number;
}

/** Null until a 3×3 solve has its phases marked. A DNF isn't a typical solve. */
export function summarize(solves: Solve[]): Summary | null {
  const recent = solves
    .filter(
      (solve) => solve.puzzle === "333" && solve.penalty !== "dnf" && solve.analysis?.splits.length,
    )
    .sort((a, b) => b.date - a.date)
    .slice(0, RECENT);
  if (!recent.length) return null;

  const times = recent.map((solve) => phaseTimes(solve.analysis!));
  const marks = [0];
  for (const i of PHASES.keys()) {
    marks.push(marks[i]! + medianOfValues(times.map((phases) => phases[i]!.ms))!);
  }
  return {
    count: recent.length,
    latest: recent[0]!,
    typical: { splits: splitsFromMarks(marks), pauses: [] },
    totalMs: marks.at(-1)!,
  };
}
