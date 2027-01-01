/** What the page and the reader worker say to each other. */
import type { Outcome } from "../lib/reading/solveReading";
import type { Verdict } from "../lib/reading/scrambleCheck";
import type { View } from "../lib/reading/viewCheck";
import type { Backend, Mode } from "./models";

export type ToReader =
  /** Always the first message. */
  | { type: "start"; mode: Mode }
  | { type: "scramble"; scramble: string }
  /** A frame from between solves, for checking the scramble and the view. */
  | { type: "glance"; frame: ImageBitmap }
  | { type: "begin"; attempt: number; scramble: string }
  /** `watch` means the solve hasn't started, so what the camera sees still matters. */
  | { type: "frame"; attempt: number; ms: number; watch: boolean; frame: ImageBitmap }
  | { type: "finish"; attempt: number; solveId: string; startedAt: number; solveMs: number }
  | { type: "discard"; attempt: number };

/** Passed on to the page as it is. */
export type FromSolver = { type: "done"; solveId: string; outcome: Outcome };

export type FromReader =
  | { type: "ready"; backend: Backend; frameMs: number }
  | { type: "failed"; reason: string }
  /** What the camera sees while no solve is running. Sent when it changes. */
  | { type: "view"; view: View | null }
  | { type: "scramble"; scramble: string; verdict: Verdict }
  /** One more frame dealt with, so the page knows how many are still waiting. */
  | { type: "read" }
  | FromSolver;
