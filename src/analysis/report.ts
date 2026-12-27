/**
 * Turns marked phases and pauses into times and advice. Plain rules, no model:
 * a solve is compared with the solver's own recent median.
 */
import { medianOfValues } from "../lib/stats";
import type { Analysis, Pause, Phase, Solve } from "../lib/types";
import { PHASE_LABELS, PHASES } from "./splits";

/** Fewer analyzed solves than this and there is no "usual" to speak of. */
export const MIN_HISTORY = 5;
const HISTORY = 20;
/** A difference smaller than this is noise when marking by hand. */
const NOTABLE_MS = 200;
/** A pause this close to a phase's start was spent looking for that phase. */
const BOUNDARY_MS = 150;

export interface PhaseTime {
  phase: Phase;
  ms: number;
  pauseMs: number;
  turningMs: number;
}

export interface Slowdown {
  text: string;
  /** Where to jump to in the video. */
  atMs: number;
}

export interface Report {
  phases: PhaseTime[];
  /** Timer start to first turn, and last turn to timer stop. */
  startDelayMs: number | null;
  stopDelayMs: number | null;
  /** True once the advice compares with earlier solves. */
  hasUsual: boolean;
  slowdowns: Slowdown[];
}

export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export function phaseTimes({ splits, pauses }: Analysis): PhaseTime[] {
  return splits.map((split) => {
    let pauseMs = 0;
    for (const pause of pauses) {
      pauseMs += Math.max(
        0,
        Math.min(pause.endMs, split.endMs) - Math.max(pause.startMs, split.startMs),
      );
    }
    const ms = split.endMs - split.startMs;
    return { phase: split.phase, ms, pauseMs, turningMs: Math.max(0, ms - pauseMs) };
  });
}

/**
 * For advice, a whole pause belongs to the phase it ends in: it was spent
 * finding that phase, even if it began before the boundary was marked.
 */
function pausesLeadingInto({ splits, pauses }: Analysis, phase: number): Pause[] {
  return pauses.filter((pause) => splits.findIndex((s) => pause.endMs <= s.endMs) === phase);
}

const totalMs = (pauses: Pause[]) => pauses.reduce((sum, p) => sum + p.endMs - p.startMs, 0);

/** The longest pause belonging to a phase, and whether it came before it. */
function longestPause(analysis: Analysis, phase: number) {
  const split = analysis.splits[phase]!;
  let found: { startMs: number; ms: number; before: boolean } | null = null;
  for (const pause of pausesLeadingInto(analysis, phase)) {
    const ms = pause.endMs - pause.startMs;
    if (!found || ms > found.ms) {
      const before = pause.startMs <= split.startMs + BOUNDARY_MS;
      found = { startMs: pause.startMs, ms, before };
    }
  }
  return found;
}

/** Earlier solves with all four phases, newest first. A DNF isn't a usual solve. */
export function historyFor(solve: Solve, solves: Solve[]): Solve[] {
  return solves
    .filter(
      (other) =>
        other.id !== solve.id &&
        other.puzzle === solve.puzzle &&
        other.date < solve.date &&
        other.penalty !== "dnf" &&
        other.analysis?.splits.length,
    )
    .sort((a, b) => b.date - a.date)
    .slice(0, HISTORY);
}

export function buildReport(solve: Solve, solves: Solve[]): Report | null {
  const { analysis, ms: solveMs } = solve;
  if (!analysis) return null;

  const phases = phaseTimes(analysis);
  const marked = phases.length > 0;
  const startDelayMs = marked ? analysis.splits[0]!.startMs : null;
  const stopDelayMs = marked ? Math.max(0, solveMs - analysis.splits.at(-1)!.endMs) : null;
  const history = historyFor(solve, solves);
  const hasUsual = marked && history.length >= MIN_HISTORY;

  const found: Array<Slowdown & { cost: number }> = [];

  if (hasUsual) {
    const past = history.map((other) => ({
      phases: phaseTimes(other.analysis!),
      paused: PHASES.map((_, i) => totalMs(pausesLeadingInto(other.analysis!, i))),
      start: other.analysis!.splits[0]!.startMs,
      stop: Math.max(0, other.ms - other.analysis!.splits.at(-1)!.endMs),
    }));
    const usual = (values: number[]) => medianOfValues(values)!;
    const compare = (now: number, before: number, text: string, atMs: number) => {
      if (now - before < NOTABLE_MS) return;
      found.push({ text: `${text} Your usual is ${seconds(before)}.`, atMs, cost: now - before });
    };

    phases.forEach((phase, i) => {
      const label = PHASE_LABELS[phase.phase];
      const split = analysis.splits[i]!;
      const pause = longestPause(analysis, i);
      const paused = totalMs(pausesLeadingInto(analysis, i));
      compare(
        paused,
        usual(past.map((p) => p.paused[i]!)),
        `You paused ${seconds(paused)} ${pause?.before ? "before" : "during"} ${label}.`,
        pause?.startMs ?? split.startMs,
      );
      compare(
        phase.turningMs,
        usual(past.map((p) => p.phases[i]!.turningMs)),
        `${label} turning took ${seconds(phase.turningMs)}.`,
        split.startMs,
      );
    });
    compare(
      startDelayMs!,
      usual(past.map((p) => p.start)),
      `Your first turn came ${seconds(startDelayMs!)} after the start.`,
      0,
    );
    compare(
      stopDelayMs!,
      usual(past.map((p) => p.stop)),
      `Stopping the timer took ${seconds(stopDelayMs!)}.`,
      analysis.splits.at(-1)!.endMs,
    );
  } else {
    // Nothing to compare with yet, so only say what stands out in this solve.
    for (const pause of analysis.pauses) {
      const ms = pause.endMs - pause.startMs;
      const owner = analysis.splits.findIndex((split) => pause.endMs <= split.endMs);
      const split = analysis.splits[owner];
      const where = split
        ? `, ${pause.startMs <= split.startMs + BOUNDARY_MS ? "before" : "during"} ${PHASE_LABELS[split.phase]}`
        : "";
      found.push({
        text: `You paused ${seconds(ms)}${where}.`,
        atMs: pause.startMs,
        cost: ms,
      });
    }
    const longest = [...phases].sort((a, b) => b.ms - a.ms)[0];
    if (longest) {
      const share = Math.round((longest.ms / solveMs) * 100);
      found.push({
        text: `${PHASE_LABELS[longest.phase]} took ${seconds(longest.ms)}, ${share}% of the solve.`,
        atMs: analysis.splits[phases.indexOf(longest)]!.startMs,
        cost: 0,
      });
    }
  }

  const slowdowns = found
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3)
    .map(({ text, atMs }) => ({ text, atMs }));

  return { phases, startDelayMs, stopDelayMs, hasUsual, slowdowns };
}
