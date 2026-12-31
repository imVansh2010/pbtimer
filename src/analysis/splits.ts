/**
 * Phases are stored as four back-to-back splits, and edited as the five times
 * between them: first turn, end of cross, end of F2L, end of OLL, last turn.
 */
import { isCaseId } from "../lib/cases";
import type { Analysis, Pause, Phase, Split } from "../lib/types";

export const PHASES: readonly Phase[] = ["cross", "f2l", "oll", "pll"];

export const PHASE_LABELS: Record<Phase, string> = {
  cross: "Cross",
  f2l: "F2L",
  oll: "OLL",
  pll: "PLL",
};

/** What each of the five marks means, in the order they are placed. */
export const MARK_LABELS = ["First turn", "Cross done", "F2L done", "OLL done", "Last turn"];

const MAX_PAUSES = 100;

/** Splits less certain than this are drawn as unsure. */
export const SURE = 0.6;

export function boundariesOf(splits: Split[]): number[] {
  return splits.length === PHASES.length
    ? [splits[0]!.startMs, ...splits.map((split) => split.endMs)]
    : [];
}

/** Five hand-placed marks, in order, become the four splits. */
export function splitsFromMarks(marks: number[]): Split[] {
  if (marks.length !== PHASES.length + 1) return [];
  return PHASES.map((phase, i) => ({
    phase,
    startMs: Math.round(marks[i]!),
    endMs: Math.round(marks[i + 1]!),
    confidence: 1,
    edited: true,
  }));
}

/** Moves one of the five marks, stopping at its neighbours. */
export function moveBoundary(splits: Split[], index: number, ms: number, solveMs: number): Split[] {
  const marks = boundariesOf(splits);
  if (index < 0 || index >= marks.length) return splits;
  const low = marks[index - 1] ?? 0;
  const high = marks[index + 1] ?? solveMs;
  const value = Math.round(Math.min(high, Math.max(low, ms)));
  if (value === marks[index]) return splits;

  return splits.map((split, i) => {
    if (i === index) return { ...split, startMs: value, confidence: 1, edited: true };
    if (i === index - 1) return { ...split, endMs: value, confidence: 1, edited: true };
    return split;
  });
}

/** Adds a pause, merging it with any it touches. */
export function addPause(pauses: Pause[], a: number, b: number): Pause[] {
  let startMs = Math.round(Math.min(a, b));
  let endMs = Math.round(Math.max(a, b));
  if (endMs <= startMs) return pauses;

  const apart: Pause[] = [];
  for (const pause of pauses) {
    if (pause.endMs < startMs || pause.startMs > endMs) apart.push(pause);
    else {
      startMs = Math.min(startMs, pause.startMs);
      endMs = Math.max(endMs, pause.endMs);
    }
  }
  return [...apart, { startMs, endMs }].sort((x, y) => x.startMs - y.startMs);
}

const isTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

function sanitizeCases(value: unknown): Analysis["cases"] | null {
  if (typeof value !== "object" || value === null) return null;
  const { oll, pll } = value as { oll?: unknown; pll?: unknown };
  const cases = {
    ...(isCaseId("oll", oll) ? { oll } : {}),
    ...(isCaseId("pll", pll) ? { pll } : {}),
  };
  return Object.keys(cases).length > 0 ? cases : null;
}

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

/** Reads stored or imported analysis; anything that doesn't add up is dropped. */
export function sanitizeAnalysis(value: unknown): Analysis | null {
  if (typeof value !== "object" || value === null) return null;
  const input = value as { splits?: unknown; pauses?: unknown; turns?: unknown; cases?: unknown };

  const rawSplits = Array.isArray(input.splits) ? (input.splits as Partial<Split>[]) : [];
  let previousEnd = 0;
  const splits: Split[] = [];
  if (rawSplits.length === PHASES.length) {
    for (const [i, split] of rawSplits.entries()) {
      if (split?.phase !== PHASES[i]) break;
      const { startMs, endMs } = split;
      if (!isTime(startMs) || !isTime(endMs) || startMs < previousEnd || endMs < startMs) break;
      previousEnd = endMs;
      splits.push({
        phase: split.phase!,
        startMs,
        endMs,
        confidence: isTime(split.confidence) ? Math.min(1, split.confidence) : 1,
        edited: split.edited === true,
      });
    }
  }

  const pauses = (Array.isArray(input.pauses) ? (input.pauses as Partial<Pause>[]) : [])
    .slice(0, MAX_PAUSES)
    .filter(
      (pause): pause is Pause =>
        isTime(pause?.startMs) && isTime(pause.endMs) && pause.endMs > pause.startMs,
    )
    .map(({ startMs, endMs }) => ({ startMs, endMs }));

  const complete = splits.length === PHASES.length ? splits : [];
  if (complete.length === 0 && pauses.length === 0) return null;
  if (complete.length === 0) return { splits: [], pauses };

  const cases = sanitizeCases(input.cases);
  const turns = Array.isArray(input.turns) ? (input.turns as number[]) : [];
  return {
    splits: complete,
    pauses,
    ...(turns.length === PHASES.length && turns.every(isCount) ? { turns } : {}),
    ...(cases ? { cases } : {}),
  };
}
