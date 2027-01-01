import { describe, expect, it, vi } from "vitest";
import { idsOf } from "./colors";
import { explain, SolveReading } from "./solveReading";
import { filmed, SCRAMBLE, sightOf, TIMES } from "./testFrames";

// Searching for turns without a scramble to aim at takes a few seconds.
vi.setConfig({ testTimeout: 30_000 });

describe("SolveReading", () => {
  /** The page's clock doesn't start at zero. */
  const STARTED = 50_000;
  const SOLVE_MS = TIMES.solved + 60;
  const finish = (scramble: string | null, looks = filmed(), agreeing = 6, solveMs = SOLVE_MS) => {
    const reading = new SolveReading(scramble);
    for (const { ms, logits } of looks) {
      reading.add(STARTED + ms, sightOf(idsOf(logits), { agreeing }));
    }
    return explain(reading.recorded(STARTED, solveMs));
  };

  it("gives four joined splits and the pauses", () => {
    const { analysis, problem, slip } = finish(SCRAMBLE);
    expect(problem).toBeNull();
    expect(slip).toBeNull();
    const { splits, pauses, cases, turns } = analysis!;
    expect(turns).toEqual([3, 11, 7, 14]);
    expect(cases).toEqual({ oll: "27", pll: "T" });
    expect(splits.map((split) => split.phase)).toEqual(["cross", "f2l", "oll", "pll"]);
    [TIMES.cross, TIMES.f2l, TIMES.oll, TIMES.solved].forEach((ms, i) => {
      expect(Math.abs(splits[i]!.endMs - ms)).toBeLessThanOrEqual(100);
      if (i > 0) expect(splits[i]!.startMs).toBe(splits[i - 1]!.endMs);
    });
    expect(splits.at(-1)!.endMs).toBeLessThanOrEqual(SOLVE_MS);
    expect(splits.every((split) => split.confidence === 0.9 && !split.edited)).toBe(true);
    expect(pauses).toHaveLength(3);
  });

  it("marks the splits as unsure when there is no scramble to check against", () => {
    expect(finish(null).analysis!.splits.every((split) => split.confidence === 0.5)).toBe(true);
  });

  it("says so when it couldn't see the cube", () => {
    expect(finish(SCRAMBLE, filmed(), 2)).toEqual({
      analysis: null,
      problem: "unseen",
      slip: null,
    });
    expect(finish(SCRAMBLE, []).problem).toBe("unseen");
  });

  it("blames the angle only when the solve couldn't be followed", () => {
    const reading = new SolveReading(SCRAMBLE);
    for (const { ms, logits } of filmed()) reading.add(STARTED + ms, sightOf(idsOf(logits)));
    const recorded = { ...reading.recorded(STARTED, SOLVE_MS), oneSide: 0.7 };
    expect(explain(recorded).problem).toBeNull();
    const blind = recorded.looks.map(({ ms, logits }) => ({ ms, logits: logits.map(() => 0) }));
    expect(explain({ ...recorded, looks: blind }).problem).toBe("one-side");
  });

  it("gives no splits when the solve stopped halfway", () => {
    const stopped = TIMES.f2l;
    const looks = filmed().filter(({ ms }) => ms <= stopped);
    expect(finish(SCRAMBLE, looks, 6, stopped)).toMatchObject({
      analysis: null,
      problem: "unfinished",
    });
  });
});
