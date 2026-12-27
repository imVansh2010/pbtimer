import type { Penalty, Solve } from "./types";

/** Builders for tests only; nothing in the app imports this file. */
export function solve(ms: number, penalty: Penalty = "ok", extra: Partial<Solve> = {}): Solve {
  return {
    id: crypto.randomUUID(),
    ms,
    penalty,
    scramble: "R U R' U'",
    puzzle: "333",
    date: Date.UTC(2026, 0, 1),
    ...extra,
  };
}

/** Newest first, the order the app stores solves in. Times are in seconds. */
export function times(...seconds: Array<number | "dnf">): Solve[] {
  return seconds.map((value) =>
    value === "dnf" ? solve(10_000, "dnf") : solve(Math.round(value * 1000)),
  );
}
