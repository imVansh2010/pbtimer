import type { PbKind } from "../components/PbNotice";
import { averageOf, type SessionStats } from "./stats";
import type { Solve } from "./types";

const AVERAGES = [
  { size: 5, kind: "ao5", best: "bestAo5" },
  { size: 12, kind: "ao12", best: "bestAo12" },
  { size: 50, kind: "ao50", best: "bestAo50" },
  { size: 100, kind: "ao100", best: "bestAo100" },
] as const;

/** Solves newest first, with their stats, before the new one is added. */
export interface History {
  solves: Solve[];
  stats: SessionStats;
}

/**
 * The strongest personal best a finished solve just set, if any. Adding a solve
 * at the front only creates new average windows at the front, so the current
 * average is compared with the old best and nothing is rescanned.
 */
export function findPersonalBest(
  solve: Solve,
  effective: number,
  allTime: History,
  session: History,
): { kind: PbKind; scope: "session" | "all" } | null {
  const { best: allBest } = allTime.stats;
  if (allBest !== null && effective < allBest) return { kind: "single", scope: "all" };
  const { best: sessionBest } = session.stats;
  if (sessionBest !== null && effective < sessionBest) return { kind: "single", scope: "session" };

  for (const [scope, history] of [
    ["all", allTime],
    ["session", session],
  ] as const) {
    for (const { size, kind, best } of AVERAGES) {
      const before = history.stats[best];
      if (before === null) continue;
      const after = averageOf([solve, ...history.solves.slice(0, size - 1)], size);
      // A DNF average is Infinity, so it never counts as an improvement.
      if (after !== null && after < before) return { kind, scope };
    }
  }
  return null;
}
