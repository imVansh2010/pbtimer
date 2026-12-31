/** Puts a time next to the solver's own usual, and says it in words. */
import type { Report } from "./report";
import { seconds } from "./report";
import { PHASE_LABELS } from "./splits";
import type { Phase } from "../lib/types";

export type Change = "faster" | "same" | "slower";

export interface Comparison {
  usualMs: number;
  /** Positive when this one took longer. */
  deltaMs: number;
  change: Change;
}

/** Closer than this is the same: splits read from video are only good to about this much. */
const SAME_MS = 200;
/** Long times wander more, so they get more room. */
const SAME_SHARE = 0.05;

export function compare(ms: number, usualMs: number): Comparison {
  const deltaMs = ms - usualMs;
  const same = Math.abs(deltaMs) < Math.max(SAME_MS, usualMs * SAME_SHARE);
  return { usualMs, deltaMs, change: same ? "same" : deltaMs > 0 ? "slower" : "faster" };
}

export const changeText = ({ deltaMs, change }: Comparison) =>
  change === "same" ? "same" : `${deltaMs > 0 ? "+" : "−"}${seconds(Math.abs(deltaMs))}`;

const inWords = (phase: Phase) => (phase === "cross" ? "cross" : PHASE_LABELS[phase]);

/** The solve against the usual one. Null when there is nothing to compare with. */
export function totalText({ total, plus2 }: Report): string | null {
  if (!total) return null;
  const usual = `You typically solve in ${seconds(total.usualMs)}.`;
  const how =
    total.change === "same"
      ? "about the same"
      : `${seconds(Math.abs(total.deltaMs))} ${total.change}`;
  return `${usual} This one was ${how}${plus2 ? ", counting the +2" : ""}.`;
}

/** Where the difference came from: the phase that lost the most and the one that gained the most. */
export function phasesText({ phases, hasUsual }: Report): string | null {
  if (!hasUsual) return null;
  const sorted = phases
    .filter((phase) => phase.usual && phase.usual.change !== "same")
    .sort((a, b) => b.usual!.deltaMs - a.usual!.deltaMs);
  const lost = sorted[0]?.usual!.change === "slower" ? sorted[0] : null;
  const gained = sorted.at(-1)?.usual!.change === "faster" ? sorted.at(-1)! : null;
  const amount = (phase: typeof lost) =>
    `${seconds(Math.abs(phase!.usual!.deltaMs))} in ${phase!.phase === "cross" ? "the " : ""}${inWords(phase!.phase)}`;
  if (lost && gained) return `You lost ${amount(lost)} and gained ${amount(gained)}.`;
  if (lost) return `You lost ${amount(lost)}.`;
  if (gained) return `You gained ${amount(gained)}.`;
  return "Every phase was close to your usual.";
}

/** Phases that beat every solve they were compared with. */
export function fastestText({ fastest, reviewed }: Report): string | null {
  if (fastest.length === 0) return null;
  const names = fastest.map(inWords);
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  return `Your fastest ${list} in ${reviewed + 1} solves.`;
}
