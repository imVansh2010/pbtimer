import { PHASE_LABELS } from "../../analysis/splits";
import { cn } from "../../lib/cn";
import type { Analysis } from "../../lib/types";

/** A small picture of where the time went: phases by length, pauses hatched. */
export function PhaseBar({
  analysis,
  solveMs,
  className,
}: {
  analysis: Analysis;
  solveMs: number;
  className?: string;
}) {
  const at = (ms: number) => `${Math.min(100, (ms / solveMs) * 100)}%`;
  const label = analysis.splits
    .map((s) => `${PHASE_LABELS[s.phase]} ${((s.endMs - s.startMs) / 1000).toFixed(1)}s`)
    .join(", ");

  return (
    <div
      role="img"
      aria-label={label || "Pauses marked"}
      title={label}
      className={cn("relative h-1.5 overflow-hidden rounded-full bg-white/[0.07]", className)}
    >
      {analysis.splits.map((split) => (
        <span
          key={split.phase}
          className={`phase-${split.phase} absolute inset-y-0 border-r border-ink-950`}
          style={{ left: at(split.startMs), width: at(split.endMs - split.startMs) }}
        />
      ))}
      {analysis.pauses.map((pause) => (
        <span
          key={pause.startMs}
          className="hatched absolute inset-y-0"
          style={{ left: at(pause.startMs), width: at(pause.endMs - pause.startMs) }}
        />
      ))}
    </div>
  );
}
