import { uid } from "./cn";
import { MAX_SOLVE_MS } from "./format";
import { isPuzzleId } from "./puzzles";
import { sanitizeAnalysis } from "../analysis/splits";
import type { Penalty, Solve } from "./types";

/** Longest scramble accepted from a file. */
const MAX_SCRAMBLE_LENGTH = 600;

/** Stands in for the scramble of a solve finished before one had loaded. */
export const NO_SCRAMBLE = "(no scramble)";

/** Dates outside this window can only come from a broken file. */
const MIN_SOLVE_DATE = Date.UTC(2000, 0, 1);
const MAX_SOLVE_DATE = Date.UTC(2100, 0, 1);

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_SHAPE.test(value);
}

/** Whether a stored entry is a solve the app can use as it is. */
export function isSolve(value: unknown): value is Solve {
  if (typeof value !== "object" || value === null) return false;
  const solve = value as Partial<Solve>;
  return (
    typeof solve.id === "string" &&
    typeof solve.ms === "number" &&
    Number.isFinite(solve.ms) &&
    (solve.penalty === "ok" || solve.penalty === "plus2" || solve.penalty === "dnf") &&
    typeof solve.scramble === "string" &&
    typeof solve.date === "number" &&
    isPuzzleId(solve.puzzle)
  );
}

/** A stored solve with its analysis checked, so a damaged one cannot break a screen. */
export function withCheckedAnalysis(solve: Solve): Solve {
  if (solve.analysis === undefined) return solve;
  const { analysis, ...rest } = solve;
  const checked = sanitizeAnalysis(analysis);
  return checked ? { ...rest, analysis: checked } : rest;
}

/** Control codes, zero-width spaces, bidi overrides and byte-order marks. */
function isUnsafe(code: number): boolean {
  return (
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x200b ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0xfeff
  );
}

/**
 * Normalises a solve read from an imported file, and rejects what cannot be
 * one. Only the fields listed here survive.
 */
export function sanitizeSolve(value: unknown): Solve | null {
  if (typeof value !== "object" || value === null) return null;
  const input = value as Partial<Solve>;
  if (!isPuzzleId(input.puzzle)) return null;
  if (typeof input.ms !== "number" || !Number.isFinite(input.ms)) return null;
  if (input.ms < 1 || input.ms > MAX_SOLVE_MS) return null;
  const penalty: Penalty =
    input.penalty === "plus2" || input.penalty === "dnf" ? input.penalty : "ok";
  if (typeof input.date !== "number" || !Number.isFinite(input.date)) return null;
  if (input.date < MIN_SOLVE_DATE || input.date > MAX_SOLVE_DATE) return null;
  if (typeof input.scramble !== "string") return null;

  const scramble = Array.from(input.scramble, (char) =>
    isUnsafe(char.codePointAt(0) ?? 0) ? " " : char,
  )
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SCRAMBLE_LENGTH);

  const analysis = sanitizeAnalysis(input.analysis);

  return {
    id: isUuid(input.id) ? input.id : uid(),
    ms: Math.floor(input.ms),
    penalty,
    scramble: scramble === NO_SCRAMBLE ? "" : scramble,
    puzzle: input.puzzle,
    date: input.date,
    // Only a well-formed id can point at a session.
    ...(isUuid(input.sessionId) ? { sessionId: input.sessionId } : {}),
    ...(analysis ? { analysis } : {}),
  };
}
