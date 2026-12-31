import { changeText } from "../../analysis/compare";
import { seconds, type Report } from "../../analysis/report";
import { PHASE_LABELS } from "../../analysis/splits";
import { cn } from "../../lib/cn";
import type { Analysis } from "../../lib/types";
import { CHANGE_TEXT, phaseFill } from "./changeColors";

/** The four phases drawn to length, each named and timed underneath, and set against the usual. */
export function PhaseSummary({
  analysis,
  report,
  solveMs,
}: {
  analysis: Analysis;
  report: Report;
  solveMs: number;
}) {
  const at = (ms: number) => `${Math.min(100, (ms / solveMs) * 100)}%`;
  return (
    <div className="w-full">
      <div className="relative h-3" aria-hidden="true">
        {analysis.splits.map((split, i) => (
          <span
            key={split.phase}
            className={cn(
              "absolute inset-y-0 border-r-2 border-ink-950",
              phaseFill(split.phase, report.phases[i]?.usual?.change),
            )}
            style={{ left: at(split.startMs), width: at(split.endMs - split.startMs) }}
          />
        ))}
      </div>
      <dl className="mt-2 grid grid-cols-4 gap-x-2">
        {report.phases.map(({ phase, ms, usual }) => (
          <div key={phase} className="min-w-0">
            <dt className="flex items-center gap-1.5 text-[12px] leading-4 text-muted">
              <span
                className={cn("size-2 shrink-0 rounded-sm", phaseFill(phase, usual?.change))}
                aria-hidden="true"
              />
              {PHASE_LABELS[phase]}
            </dt>
            <dd className="font-mono text-[14px] leading-5 tabular-nums text-chalk">
              {seconds(ms)}
            </dd>
            {usual ? (
              <dd
                className={cn(
                  "font-mono text-[12.5px] leading-4 tabular-nums",
                  CHANGE_TEXT[usual.change],
                )}
              >
                {changeText(usual)}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
    </div>
  );
}
