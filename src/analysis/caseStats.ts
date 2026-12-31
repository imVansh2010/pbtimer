/** How long each last-layer case usually takes you. */
import type { LastLayerPhase } from "../lib/cases";
import { medianOfValues } from "../lib/stats";
import type { Solve } from "../lib/types";
import { compare, type Comparison } from "./compare";
import { earlierSolves, phaseTimes } from "./report";

export interface CaseTime {
  id: string;
  count: number;
  /** Medians, so one bad solve doesn't decide it. */
  ms: number;
  pauseMs: number;
}

/** Every case met so far, slowest first. A DNF isn't a typical solve. */
export function caseTimes(solves: Solve[], phase: LastLayerPhase): CaseTime[] {
  const met = new Map<string, Array<{ ms: number; pauseMs: number }>>();
  for (const { analysis, penalty } of solves) {
    const id = analysis?.cases?.[phase];
    if (!id || penalty === "dnf") continue;
    const time = phaseTimes(analysis).find((entry) => entry.phase === phase);
    if (time) met.set(id, [...(met.get(id) ?? []), time]);
  }
  return [...met]
    .map(([id, times]) => ({
      id,
      count: times.length,
      ms: medianOfValues(times.map((time) => time.ms))!,
      pauseMs: medianOfValues(times.map((time) => time.pauseMs))!,
    }))
    .sort((a, b) => b.ms - a.ms);
}

export interface CaseMet {
  phase: LastLayerPhase;
  id: string;
  ms: number;
  /** Earlier solves with the same case. */
  before: number;
  /** Null when no earlier solve has this case on record. */
  usual: Comparison | null;
}

/** The cases of one solve, each next to how long it took the times before. */
export function casesMet(solve: Solve, solves: Solve[]): CaseMet[] {
  const { analysis } = solve;
  if (!analysis?.cases) return [];
  const times = phaseTimes(analysis);
  const earlier = earlierSolves(solve, solves);
  return (["oll", "pll"] as const).flatMap((phase) => {
    const id = analysis.cases?.[phase];
    const time = times.find((entry) => entry.phase === phase);
    if (!id || !time) return [];
    const past = caseTimes(earlier, phase).find((entry) => entry.id === id);
    const usual = past ? compare(time.ms, past.ms) : null;
    return [{ phase, id, ms: time.ms, before: past?.count ?? 0, usual }];
  });
}
