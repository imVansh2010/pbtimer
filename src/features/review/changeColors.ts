import type { Change } from "../../analysis/compare";
import type { Phase } from "../../lib/types";

/** Always next to a signed number or a word, so nobody has to tell the colors apart. */
export const CHANGE_TEXT: Record<Change, string> = {
  faster: "text-good",
  same: "text-warn",
  slower: "text-bad",
};

/** A phase's fill: how it compares, or its grey when there is nothing to compare with. */
export const phaseFill = (phase: Phase, change?: Change) =>
  change ? `change-${change}` : `phase-${phase}`;
