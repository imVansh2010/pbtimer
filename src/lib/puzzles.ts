import type { PuzzleId } from "./types";

export interface Puzzle {
  id: PuzzleId;
  label: string;
  short: string;
}

export const PUZZLES: Puzzle[] = [
  { id: "222", label: "2 × 2", short: "2×2" },
  { id: "333", label: "3 × 3", short: "3×3" },
  { id: "444", label: "4 × 4", short: "4×4" },
];

export function puzzleById(id: PuzzleId): Puzzle {
  return PUZZLES.find((p) => p.id === id) ?? PUZZLES[1]!;
}

export function isPuzzleId(value: unknown): value is PuzzleId {
  return typeof value === "string" && PUZZLES.some((p) => p.id === value);
}
