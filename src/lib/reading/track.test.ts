import { describe, expect, it, vi } from "vitest";
import { applyMoves, solvedState } from "../cube";
import { casesOf, pausesOf, phaseTimesOf, turnCounts } from "./phases";
import { filmed, PAUSE, SCRAMBLE, scrambled, SOLUTION, TIMES, TURNS } from "./testFrames";
import { nearScramble, stepsOf, trackSolve, type Track } from "./track";

// Searching for turns without a scramble to aim at takes a few seconds.
vi.setConfig({ testTimeout: 30_000 });

/** The true turns, without any searching. */
const truth = (extra: Partial<Track> = {}): Track => ({
  turns: TURNS,
  start: scrambled(),
  from: "scramble",
  slip: null,
  finished: true,
  fit: 20,
  ...extra,
});

const close = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(100);

describe("trackSolve", () => {
  it("follows a solve back to its scramble", () => {
    const track = trackSolve(filmed(), SCRAMBLE)!;
    expect(track.from).toBe("scramble");
    expect(track.slip).toBeNull();
    // The two turns of a hidden pair can swap, so the times are what must hold.
    const times = phaseTimesOf(track)!;
    for (const key of ["firstTurn", "cross", "f2l", "oll", "solved"] as const) {
      close(times[key], TIMES[key]);
    }
  });

  it("finds the splits without knowing the scramble", () => {
    const track = trackSolve(filmed(), null)!;
    expect(track.from).toBe("unknown");
    const times = phaseTimesOf(track)!;
    close(times.f2l, TIMES.f2l);
    close(times.oll, TIMES.oll);
    close(times.solved, TIMES.solved);
  });

  it("names the move that went wrong while scrambling", () => {
    // The page asked for one more move than was done.
    const track = trackSolve(filmed(), `${SCRAMBLE} D2`)!;
    expect(track.from).toBe("slip");
    expect(track.slip).toMatchObject({ kind: "skipped", move: "D2" });
  });

  it("has nothing to say about a handful of frames", () => {
    expect(trackSolve(filmed().slice(0, 9), SCRAMBLE)).toBeNull();
  });
});

describe("stepsOf", () => {
  const looks = (...times: number[]) =>
    times.map((ms) => ({ ms, logits: new Float32Array(18 * 7).fill(1) }));

  it("adds a step where a frame is missing, and none at full speed", () => {
    expect(stepsOf(looks(0, 33, 66)).map((step) => step.ms)).toEqual([0, 33, 66]);
    const steps = stepsOf(looks(0, 33, 105));
    expect(steps.map((step) => step.ms)).toEqual([0, 33, 69, 105]);
    // The step in between says nothing about the cube.
    expect(steps[2]!.frame.every((value) => value === 0)).toBe(true);
  });

  it("doesn't fill a long stall with steps", () => {
    expect(stepsOf(looks(0, 10_000))).toHaveLength(7);
  });
});

describe("nearScramble", () => {
  const near = nearScramble("R U F");
  const slipOf = (moves: string) =>
    near.get(String.fromCharCode(...applyMoves(solvedState(3), moves)!));

  it("knows the scramble however the cube is held", () => {
    expect(slipOf("R U F")).toBeNull();
    expect(slipOf("R U F x y2")).toBeNull();
  });

  it("tells a skipped, changed and added move apart", () => {
    expect(slipOf("R F")).toEqual({ kind: "skipped", move: "U", at: 2 });
    expect(slipOf("R U2 F")).toEqual({ kind: "changed", move: "U", done: "U2", at: 2 });
    expect(slipOf("R U L F")).toEqual({ kind: "added", move: "L", at: 2 });
    expect(slipOf("R' U' F'")).toBeUndefined();
  });
});

describe("phaseTimesOf", () => {
  it("times each phase from the turns", () => {
    const times = phaseTimesOf(truth())!;
    expect(times).toMatchObject({ ...TIMES, crossOn: "D" });
    expect(casesOf(times)).toEqual({ oll: "27", pll: "T" });
  });

  it("doesn't count turning the whole cube", () => {
    const turns = [{ ms: 100, move: "y" }, { ms: 200, move: "y'" }, ...TURNS];
    const track = truth({ turns });
    const times = phaseTimesOf(track)!;
    expect(times.firstTurn).toBe(TIMES.firstTurn);
    expect(turnCounts(track, times)).toEqual([3, 11, 7, 14]);
  });

  it("gives nothing for a cube that was never solved", () => {
    expect(phaseTimesOf(truth({ turns: TURNS.slice(0, -1) }))).toBeNull();
  });

  it("gives nothing when the first two layers only finish at the very end", () => {
    // Any last turn leaves the other two layers done, so what counts is how late that is.
    const moves = ["R", "U", "F", "L'", "B2"];
    const times = [500, 2000, 4000, 6000, 6100];
    const undo = applyMoves(solvedState(3), "B2 L F' U' R'")!;
    const turns = moves.map((move, i) => ({ ms: times[i]!, move }));
    expect(phaseTimesOf(truth({ start: undo, turns }))).toBeNull();
  });
});

describe("pausesOf", () => {
  it("finds the long gaps between turns", () => {
    const pauses = pausesOf(truth());
    expect(pauses.map(({ startMs }) => startMs)).toEqual([TIMES.cross, TIMES.f2l, TIMES.oll]);
    expect(pauses.every(({ startMs, endMs }) => endMs - startMs === PAUSE)).toBe(true);
    expect(SOLUTION.length).toBe(TURNS.length);
  });

  it("looks through a rotation in the middle of a pause", () => {
    const turns = [
      { ms: 0, move: "R" },
      { ms: 400, move: "y" },
      { ms: 800, move: "U" },
    ];
    expect(pausesOf(truth({ turns }))).toEqual([{ startMs: 0, endMs: 800 }]);
  });
});
