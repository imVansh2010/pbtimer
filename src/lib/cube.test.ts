import { cube2x2x2, cube3x3x3 } from "cubing/puzzles";
import { describe, expect, it } from "vitest";
import { applyMoves, computeFacelets, solvedState, type CubeState } from "./cube";
import { phaseProgress } from "./cubePhases";

/** Sticker indices (U R F D L B, nine per face) in cubing.js piece order. */
const CORNERS = [
  [8, 20, 9], // UFR
  [2, 11, 45], // URB
  [0, 47, 36], // UBL
  [6, 38, 18], // ULF
  [29, 15, 26], // DRF
  [27, 24, 44], // DFL
  [33, 42, 53], // DLB
  [35, 51, 17], // DBR
];
// prettier-ignore
const EDGES = [
  [7, 19], [5, 10], [1, 46], [3, 37], [28, 25], [32, 16],
  [34, 52], [30, 43], [23, 12], [21, 41], [48, 14], [50, 39],
];
/** U L F R B D, as face indices. */
const CENTRES = [0, 4, 2, 1, 5, 3];

interface Orbit {
  pieces: number[];
  orientation: number[];
}

/** Turns a cubing.js pattern into our sticker colours. */
function fromPattern(data: Record<string, Orbit>, size: 2 | 3): CubeState {
  // A 2×2 has only the corners, at row and column 0 or 2 of the 3×3 numbering.
  const at = (i: number) =>
    size === 3 ? i : Math.floor(i / 9) * 4 + (Math.floor((i % 9) / 3) / 2) * 2 + ((i % 9) % 3) / 2;
  const state = solvedState(size);
  const place = (orbit: Orbit, facelets: number[][]) => {
    orbit.pieces.forEach((piece, position) => {
      const length = facelets[position]!.length;
      for (let k = 0; k < length; k += 1) {
        const from = facelets[piece]![(k + orbit.orientation[position]!) % length]!;
        state[at(facelets[position]![k]!)] = Math.floor(from / 9);
      }
    });
  };
  place(data.CORNERS!, CORNERS);
  if (size === 3) {
    place(data.EDGES!, EDGES);
    data.CENTERS!.pieces.forEach((piece, position) => {
      state[CENTRES[position]! * 9 + 4] = CENTRES[piece]!;
    });
  }
  return state;
}

/** Repeatable pseudo-random numbers, so a failure can be reproduced. */
function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function sequences(moves: string[], count: number, length: number): string[] {
  const next = random(1);
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)]!;
  return Array.from({ length: count }, () =>
    Array.from({ length }, () => pick(moves) + pick(["", "'", "2", "2'"])).join(" "),
  );
}

const FACE_MOVES = ["U", "R", "F", "D", "L", "B", "x", "y", "z"];
const INNER_MOVES = [
  "Uw",
  "Rw",
  "Fw",
  "Dw",
  "Lw",
  "Bw",
  "u",
  "r",
  "f",
  "d",
  "l",
  "b",
  "M",
  "E",
  "S",
];

describe.each([
  [2, cube2x2x2, FACE_MOVES],
  [3, cube3x3x3, [...FACE_MOVES, ...INNER_MOVES]],
] as const)("size %i against cubing.js", (size, puzzle, moves) => {
  it("agrees on 1,000 random sequences", async () => {
    const solved = (await puzzle.kpuzzle()).defaultPattern();
    const wrong = sequences([...moves], 1000, 30).filter((sequence) => {
      const expected = fromPattern(solved.applyAlg(sequence).patternData, size);
      return applyMoves(solvedState(size), sequence)!.join() !== expected.join();
    });
    expect(wrong.slice(0, 1)).toEqual([]);
  });
});

describe("applyMoves", () => {
  it("rejects notation the cube cannot make", () => {
    expect(applyMoves(solvedState(3), "R 3Rw")).toBeNull();
    expect(applyMoves(solvedState(2), "M")).toBeNull();
    expect(computeFacelets("", 3)).toBeNull();
  });

  it("leaves its input alone", () => {
    const start = solvedState(3);
    applyMoves(start, "R U");
    expect(start).toEqual(solvedState(3));
  });
});

describe("phaseProgress", () => {
  const after = (moves: string) => phaseProgress(applyMoves(solvedState(3), moves)!, "U");
  const done = { cross: true, pairs: 4, oll: true, solved: true };

  it("reads a solved cube however it is held", () => {
    expect(after("")).toEqual(done);
    expect(after("x y2 z'")).toEqual(done);
  });

  it("separates the phases with the cross on U", () => {
    // Each sequence undoes a step, working back from solved. The last layer is D.
    expect(after("D")).toEqual({ ...done, solved: false });
    expect(after("R2 F B' R2 F' B D R2 F B' R2 F' B").solved).toBe(false);
    expect(after("R' D R D' R' D R")).toMatchObject({ cross: true, pairs: 3, oll: false });
    expect(after("R2")).toMatchObject({ cross: false, oll: false, solved: false });
  });

  it("sees an unsolved last layer with both first layers done", () => {
    // Sune, turned upside down so it works on the D layer.
    expect(after("x2 R U R' U R U2 R' x2")).toEqual({
      cross: true,
      pairs: 4,
      oll: false,
      solved: false,
    });
  });

  it("finds the cross wherever rotations put it", () => {
    expect(after("x R2")).toMatchObject({ cross: false });
    expect(after("x2 U")).toMatchObject({ cross: true });
    expect(after("x2 D")).toMatchObject({ cross: false });
  });
});
