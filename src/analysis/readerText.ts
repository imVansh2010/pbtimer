/** What the page says about reading a solve automatically. */
import type { Outcome, Problem } from "../lib/reading/solveReading";
import type { Slip } from "../lib/reading/track";
import { SURE } from "./splits";

const PROBLEMS: Record<Problem, string> = {
  unseen:
    "Couldn't see enough of the cube to find the splits. More light or a closer camera helps.",
  lost: "Couldn't follow this solve all the way to a solved cube, so it has no splits.",
  "other-method": "This doesn't look like cross, F2L, OLL and PLL, so there are no splits.",
};

export function slipText({ kind, move, done, at }: Slip): string {
  if (kind === "skipped") return `Your scramble was missing ${move}, move ${at}.`;
  if (kind === "changed") return `In your scramble, move ${at} was ${done} instead of ${move}.`;
  return at === 0
    ? `Your scramble had an extra ${move} at the start.`
    : `Your scramble had an extra ${move} after move ${at}.`;
}

/** Things worth knowing about how a solve was read, most important first. */
export function notesFor({ analysis, problem, slip }: Outcome): string[] {
  const notes: string[] = [];
  if (problem) notes.push(PROBLEMS[problem]);
  else if (analysis?.splits.some((split) => split.confidence < SURE)) {
    notes.push("These splits are less certain than usual. Check them in the review.");
  }
  if (slip) notes.push(slipText(slip));
  return notes;
}
