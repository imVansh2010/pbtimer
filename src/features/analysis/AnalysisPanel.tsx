import { memo, useMemo } from "react";
import { seconds } from "../../analysis/report";
import { PHASE_LABELS } from "../../analysis/splits";
import { summarize } from "../../analysis/summary";
import { Button } from "../../components/ui/Button";
import { cn } from "../../lib/cn";
import type { Solve } from "../../lib/types";

interface AnalysisPanelProps {
  solves: Solve[];
  cameraOn: boolean;
  /** A filmed solve whose phases aren't marked yet. */
  pendingId: string | null;
  onEnableCamera: () => void;
  onReview: (id: string) => void;
  disabled?: boolean;
}

/** The head of the side panel: where the time goes, and the way into a review. */
export const AnalysisPanel = memo(function AnalysisPanel({
  solves,
  cameraOn,
  pendingId,
  onEnableCamera,
  onReview,
  disabled = false,
}: AnalysisPanelProps) {
  const summary = useMemo(() => summarize(solves), [solves]);
  const phases = summary?.typical.splits.map((split) => ({
    phase: split.phase,
    ms: split.endMs - split.startMs,
  }));
  const longest = phases && [...phases].sort((a, b) => b.ms - a.ms)[0];

  return (
    <section className="border-b-2 border-white/[0.13] px-3 pt-4 pb-4 sm:px-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-chalk">Solve analysis</h2>
        {summary ? (
          <button
            type="button"
            onClick={() => onReview(summary.latest.id)}
            disabled={disabled}
            className="cursor-pointer text-[13px] text-muted underline-offset-4 transition-colors hover:text-chalk hover:underline disabled:opacity-40 pointer-coarse:py-1.5"
          >
            Last reviewed
          </button>
        ) : null}
      </div>

      {summary && phases && longest ? (
        <table className="mt-2 w-full table-fixed text-[13px]">
          <caption className="sr-only">
            Typical time per phase over {summary.count} reviewed solves
          </caption>
          <tbody>
            {phases.map(({ phase, ms }) => {
              const top = phase === longest.phase;
              return (
                <tr key={phase}>
                  <th scope="row" className="w-11 py-1 text-left font-normal text-muted">
                    {PHASE_LABELS[phase]}
                  </th>
                  <td className="py-1 pr-3" aria-hidden="true">
                    <div
                      className={cn(
                        "h-1.5 origin-left animate-grow-x",
                        top ? "bg-accent" : "bg-white/25",
                      )}
                      style={{ width: `${(ms / longest.ms) * 100}%` }}
                    />
                  </td>
                  <td className="w-12 py-1 text-right font-mono tabular-nums text-chalk">
                    {seconds(ms)}
                  </td>
                  <td className="w-10 py-1 text-right font-mono tabular-nums text-faint">
                    {Math.round((ms / summary.totalMs) * 100)}%
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="mt-1.5 text-[13.5px] leading-5 text-muted">
          {cameraOn
            ? "Do a solve, then mark its cross, F2L, OLL and PLL on the video."
            : "Film a solve, mark its four phases and see where the time went."}
        </p>
      )}

      {summary ? (
        <p className="mt-1.5 text-[12px] text-faint">
          Median of {summary.count} reviewed solve{summary.count === 1 ? "" : "s"}
        </p>
      ) : null}

      {pendingId ? (
        <Button
          variant="primary"
          className="mt-3 w-full"
          onClick={() => onReview(pendingId)}
          disabled={disabled}
        >
          Analyze your last solve
        </Button>
      ) : !cameraOn ? (
        <Button
          variant="primary"
          className="mt-3 w-full"
          onClick={onEnableCamera}
          disabled={disabled}
        >
          Turn on camera
        </Button>
      ) : null}
    </section>
  );
});
