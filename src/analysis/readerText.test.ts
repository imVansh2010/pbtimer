import { describe, expect, it } from "vitest";
import type { Outcome, Problem } from "../lib/reading/solveReading";
import { canMarkByHand, notesFor, slipText } from "./readerText";
import { splitsFromMarks } from "./splits";

const failed = (problem: Problem): Outcome => ({ analysis: null, problem, slip: null });
const read: Outcome = {
  analysis: { splits: splitsFromMarks([500, 2000, 7000, 8500, 9800]), pauses: [] },
  problem: null,
  slip: null,
};

describe("canMarkByHand", () => {
  const can = (outcome: Outcome | null, filmed = true, reading = false) =>
    canMarkByHand({ filmed, reading, outcome });

  it("is offered only once the camera has failed to read a solve", () => {
    expect(can(failed("unseen"))).toBe(true);
    expect(can(failed("lost"))).toBe(true);
    expect(can(failed("unfinished"))).toBe(true);
    expect(can(null)).toBe(true);
    expect(can(read)).toBe(false);
  });

  it("isn't offered while the solve is being read, or without a video", () => {
    expect(can(null, true, true)).toBe(false);
    expect(can(failed("lost"), false)).toBe(false);
  });

  it("isn't offered for a solve that was read but isn't CFOP", () => {
    expect(can(failed("other-method"))).toBe(false);
  });
});

describe("notesFor", () => {
  const slip = { kind: "changed", move: "D2", done: "D", at: 4 } as const;

  it("explains a failure until the solve is marked by hand", () => {
    expect(notesFor(failed("lost"))).toHaveLength(1);
    expect(notesFor(failed("lost"), true)).toEqual([]);
    expect(notesFor({ ...failed("lost"), slip }, true)).toEqual([slipText(slip)]);
  });

  it("has nothing to add to a clean reading", () => {
    expect(notesFor(read, true)).toEqual([]);
    expect(notesFor({ ...read, slip })).toEqual(["In your scramble, move 4 was D instead of D2."]);
  });
});
