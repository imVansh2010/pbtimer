import { changeText, type Comparison } from "../../analysis/compare";
import { seconds } from "../../analysis/report";
import { PHASE_LABELS } from "../../analysis/splits";
import { cn } from "../../lib/cn";
import type { Split } from "../../lib/types";
import { phaseFill } from "./changeColors";

/** A tiny version of the bar under the time: phases by length, colored by how they compare with the usual. */
export function PhaseBar({
  splits,
  usual,
  solveMs,
  className,
}: {
  splits: Split[];
  usual: Comparison[];
  solveMs: number;
  className?: string;
}) {
  const at = (ms: number) => `${Math.min(100, (ms / solveMs) * 100)}%`;
  const label = splits
    .map(
      (split, i) =>
        `${PHASE_LABELS[split.phase]} ${seconds(split.endMs - split.startMs)} (${changeText(usual[i]!)})`,
    )
    .join(", ");

  return (
    <div
      role="img"
      aria-label={`Against your usual: ${label}`}
      title={label}
      className={cn("relative h-2", className)}
    >
      {splits.map((split, i) => (
        <span
          key={split.phase}
          className={cn(
            "absolute inset-y-0 border-r border-ink-950",
            phaseFill(split.phase, usual[i]!.change),
          )}
          style={{ left: at(split.startMs), width: at(split.endMs - split.startMs) }}
        />
      ))}
    </div>
  );
}
