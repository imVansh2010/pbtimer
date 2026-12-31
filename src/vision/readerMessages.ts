/** What the page and the reader worker say to each other. */
import type { Outcome } from "../lib/reading/solveReading";
import type { Verdict } from "../lib/reading/scrambleCheck";
import type { Backend } from "./models";

export type ToReader =
  | { type: "scramble"; scramble: string }
  /** A frame from between solves, only for checking the scramble. */
  | { type: "glance"; frame: ImageBitmap }
  | { type: "begin"; attempt: number; scramble: string }
  | { type: "frame"; attempt: number; ms: number; frame: ImageBitmap }
  | { type: "finish"; attempt: number; solveId: string; startedAt: number; solveMs: number }
  | { type: "discard"; attempt: number };

export type FromReader =
  | { type: "ready"; backend: Backend; frameMs: number }
  | { type: "failed" }
  | { type: "scramble"; scramble: string; verdict: Verdict }
  /** One more frame dealt with, so the page knows how many are still waiting. */
  | { type: "read" }
  | { type: "done"; solveId: string; outcome: Outcome };
