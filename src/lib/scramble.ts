import type { PuzzleId } from "./types";

type CubingScrambleModule = typeof import("cubing/scramble");

let modulePromise: Promise<CubingScrambleModule> | null = null;

function loadCubing(): Promise<CubingScrambleModule> {
  modulePromise ??= import("cubing/scramble");
  return modulePromise;
}

/**
 * Official WCA scrambles come from cubing.js, which generates random-state
 * sequences with Twizzle's search workers (the same family of scrambles
 * TNoodle produces for competitions). A local random-move generator is kept
 * as a fallback so the timer never blocks on a network or worker failure.
 */
export async function generateScramble(puzzle: PuzzleId): Promise<string> {
  try {
    const cubing = await withTimeout(loadCubing(), 10_000);
    const alg = await withTimeout(cubing.randomScrambleForEvent(puzzle), 12_000);
    const text = alg.toString().replace(/\s+/g, " ").trim();
    if (text.length > 0) return text;
  } catch {
    // Fall back to a locally generated sequence.
  }
  return fallbackScramble(puzzle);
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Scramble generation timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/* ------------------------------------------------------------------ */
/* Local fallback                                                     */
/* ------------------------------------------------------------------ */

const MODIFIERS = ["", "'", "2"] as const;
const AXIS: Record<string, number> = { U: 0, D: 0, R: 1, L: 1, F: 2, B: 2 };

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

function randomMoves(faces: readonly string[], count: number): string {
  const moves: string[] = [];
  let previousFace = "";
  let previousPreviousFace = "";

  while (moves.length < count) {
    const face = pick(faces);
    if (face === previousFace) continue;
    // U D U and the like would partly cancel.
    // A wide turn such as `Rw` shares its face's axis.
    if (face === previousPreviousFace && AXIS[face[0]!] === AXIS[previousFace[0]!]) continue;

    moves.push(`${face}${pick(MODIFIERS)}`);
    previousPreviousFace = previousFace;
    previousFace = face;
  }

  return moves.join(" ");
}

const ALL_FACES = ["U", "D", "R", "L", "F", "B"] as const;

function fallbackScramble(puzzle: PuzzleId): string {
  switch (puzzle) {
    case "222":
      return randomMoves(["R", "U", "F"], 11);
    case "333":
      return randomMoves(ALL_FACES, 21);
    case "444":
      return randomMoves([...ALL_FACES, "Uw", "Rw", "Fw"], 44);
  }
}
