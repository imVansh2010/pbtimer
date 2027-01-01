/** What the page says about reading a solve automatically. */
import type { Outcome, Problem } from "../lib/reading/solveReading";
import type { Slip } from "../lib/reading/track";
import { SURE } from "./splits";

const PROBLEMS: Record<Problem, string> = {
  unseen:
    "Couldn't see enough of the cube to find the splits. More light or a closer camera helps.",
  "one-side":
    "The camera mostly saw one side of the cube, so it missed turns. Put it higher and tilt it down until it sees the top and the front.",
  lost: "Couldn't follow this solve all the way to a solved cube, so it has no splits.",
  unfinished: "The cube didn't look solved when the timer stopped, so there are no splits.",
  "other-method": "This doesn't look like cross, F2L, OLL and PLL, so there are no splits.",
};

export function slipText({ kind, move, done, at }: Slip): string {
  if (kind === "skipped") return `Your scramble was missing ${move}, move ${at}.`;
  if (kind === "changed") return `In your scramble, move ${at} was ${done} instead of ${move}.`;
  return at === 0
    ? `Your scramble had an extra ${move} at the start.`
    : `Your scramble had an extra ${move} after move ${at}.`;
}

/**
 * Marking by hand is only for a filmed solve the camera couldn't read. A solve
 * that was read but isn't CFOP has no such phases to mark.
 */
export function canMarkByHand({
  filmed,
  reading,
  outcome,
}: {
  filmed: boolean;
  /** Its frames are still being read. */
  reading: boolean;
  /** Null when the reader was off, broken or too slow for this solve. */
  outcome: Outcome | null;
}): boolean {
  if (!filmed || reading) return false;
  return !outcome || (outcome.problem !== null && outcome.problem !== "other-method");
}

/** Things worth knowing about how a solve was read, most important first. */
export function notesFor({ analysis, problem, slip }: Outcome, markedByHand = false): string[] {
  const notes: string[] = [];
  if (problem) {
    if (!markedByHand) notes.push(PROBLEMS[problem]);
  } else if (analysis?.splits.some((split) => split.confidence < SURE)) {
    notes.push("These splits are less certain than usual. Check them in the review.");
  }
  if (slip) notes.push(slipText(slip));
  return notes;
}
