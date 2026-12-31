/**
 * Turns marked phases and pauses into times and advice. Plain rules, no model:
 * a solve is compared with the solver's own recent median.
 */
import { SKIP } from "../lib/cases";
import { effectiveMs, medianOfValues } from "../lib/stats";
import type { Analysis, Pause, Phase, Solve } from "../lib/types";
import { compare as compareTimes, type Comparison } from "./compare";
import { PHASE_LABELS, PHASES } from "./splits";

/** Fewer solves than this and there is no "usual" to speak of. */
export const MIN_HISTORY = 3;
const HISTORY = 20;
/** Being the fastest of fewer solves than this isn't news. */
const MIN_FASTEST = 5;
/** A pause this close to a phase's start was spent looking for that phase. */
const BOUNDARY_MS = 150;

export interface PhaseTime {
  phase: Phase;
  ms: number;
  pauseMs: number;
  turningMs: number;
}

export interface ComparedPhase extends PhaseTime {
  /** Null until there are enough earlier solves with splits. */
  usual: Comparison | null;
  /** Null when the turns weren't read from a video. */
  turns: number | null;
}

export interface Slowdown {
  text: string;
  /** Where to jump to in the video. */
  atMs: number;
}

export interface Report {
  phases: ComparedPhase[];
  /** The whole solve, with its +2 if it has one. */
  totalMs: number;
  /** Falls back to solves without splits, so it is there sooner. Null for a DNF, which has no time. */
  total: Comparison | null;
  plus2: boolean;
  /** Phases that beat every earlier solve looked at. A skip is luck, so it isn't one. */
  fastest: Phase[];
  /** Earlier solves with splits, up to the number that get looked at. */
  reviewed: number;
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

const pausedMs = (pauses: Pause[]) => pauses.reduce((sum, p) => sum + p.endMs - p.startMs, 0);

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

const compareAll = (times: PhaseTime[], past: PhaseTime[][]): Comparison[] =>
  times.map((phase, i) =>
    compareTimes(phase.ms, medianOfValues(past.map((phases) => phases[i]!.ms))!),
  );

/** How the phases of every solve compared with the usual at the time, by solve id. */
export function compareEach(solves: Solve[]): Map<string, Comparison[]> {
  const compared = new Map<string, Comparison[]>();
  const past: PhaseTime[][] = [];
  const reviewed = solves
    .filter((solve) => solve.puzzle === "333" && solve.analysis?.splits.length)
    .sort((a, b) => a.date - b.date);
  for (const solve of reviewed) {
    const times = phaseTimes(solve.analysis!);
    if (past.length >= MIN_HISTORY) {
      compared.set(solve.id, compareAll(times, past.slice(-HISTORY)));
    }
    if (solve.penalty !== "dnf") past.push(times);
  }
  return compared;
}

/** Earlier solves of the same puzzle, newest first. A DNF isn't a usual solve. */
export function earlierSolves(solve: Solve, solves: Solve[]): Solve[] {
  return solves
    .filter(
      (other) =>
        other.id !== solve.id &&
        other.puzzle === solve.puzzle &&
        other.date < solve.date &&
        other.penalty !== "dnf",
    )
    .sort((a, b) => b.date - a.date);
}

export function buildReport(solve: Solve, solves: Solve[]): Report | null {
  const { analysis, ms: solveMs } = solve;
  if (!analysis) return null;

  const times = phaseTimes(analysis);
  const marked = times.length > 0;
  const startDelayMs = marked ? analysis.splits[0]!.startMs : null;
  const stopDelayMs = marked ? Math.max(0, solveMs - analysis.splits.at(-1)!.endMs) : null;
  const earlier = earlierSolves(solve, solves);
  const history = earlier.filter((other) => other.analysis?.splits.length).slice(0, HISTORY);
  const hasUsual = marked && history.length >= MIN_HISTORY;

  // The same solves as the phases where possible, so the numbers fit together.
  const timed = hasUsual ? history : earlier.slice(0, HISTORY);
  const dnf = solve.penalty === "dnf";
  const totalMs = dnf ? solveMs : effectiveMs(solve);
  const total =
    !dnf && timed.length >= MIN_HISTORY
      ? compareTimes(totalMs, medianOfValues(timed.map(effectiveMs))!)
      : null;
  const pastTimes = history.map((other) => phaseTimes(other.analysis!));
  const compared = hasUsual ? compareAll(times, pastTimes) : [];
  const phases = times.map((phase, i) => ({
    ...phase,
    usual: compared[i] ?? null,
    turns: analysis.turns?.[i] ?? null,
  }));
  const skipped = ({ phase, ms }: PhaseTime) =>
    ms === 0 || (phase !== "cross" && phase !== "f2l" && analysis.cases?.[phase] === SKIP);
  const fastest = phases
    .filter((phase, i) => !skipped(phase) && pastTimes.every((past) => phase.ms < past[i]!.ms))
    .map(({ phase }) => phase);

  const found: Array<Slowdown & { cost: number }> = [];

  if (hasUsual) {
    const past = history.map((other, i) => ({
      phases: pastTimes[i]!,
      paused: PHASES.map((_, phase) => pausedMs(pausesLeadingInto(other.analysis!, phase))),
      start: other.analysis!.splits[0]!.startMs,
      stop: Math.max(0, other.ms - other.analysis!.splits.at(-1)!.endMs),
    }));
    const usual = (values: number[]) => medianOfValues(values)!;
    // The same rule that colors the phases, so the two can't disagree.
    const note = (now: number, before: number, text: string, atMs: number, pause = false) => {
      if (compareTimes(now, before).change !== "slower") return;
      const usually =
        pause && before < 50
          ? "You usually don't pause there."
          : `Your usual is ${seconds(before)}.`;
      found.push({ text: `${text} ${usually}`, atMs, cost: now - before });
    };

    phases.forEach((phase, i) => {
      const label = PHASE_LABELS[phase.phase];
      const split = analysis.splits[i]!;
      const pause = longestPause(analysis, i);
      const paused = pausedMs(pausesLeadingInto(analysis, i));
      const { change, usualMs } = phase.usual!;
      // Whatever happened inside it, no time was lost in a phase that went faster.
      if (change === "faster") return;
      const before = found.length;
      note(
        paused,
        usual(past.map((p) => p.paused[i]!)),
        `You paused ${seconds(paused)} ${pause?.before ? "before" : "during"} ${label}.`,
        pause?.startMs ?? split.startMs,
        true,
      );
      // A pause just too short to count looks like slow turning, so this needs the phase to be slow.
      if (change !== "slower") return;
      note(
        phase.turningMs,
        usual(past.map((p) => p.phases[i]!.turningMs)),
        `${label} turning took ${seconds(phase.turningMs)}.`,
        split.startMs,
      );
      // A little more pausing and a little slower turning can add up.
      if (found.length === before) {
        note(phase.ms, usualMs, `${label} took ${seconds(phase.ms)}.`, split.startMs);
      }
    });
    note(
      startDelayMs!,
      usual(past.map((p) => p.start)),
      `Your first turn came ${seconds(startDelayMs!)} after the start.`,
      0,
    );
    note(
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

  return {
    phases,
    totalMs,
    total,
    plus2: solve.penalty === "plus2",
    fastest: history.length >= MIN_FASTEST ? fastest : [],
    reviewed: history.length,
    startDelayMs,
    stopDelayMs,
    hasUsual,
    slowdowns,
  };
}
