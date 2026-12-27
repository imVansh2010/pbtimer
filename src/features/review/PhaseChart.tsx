import { phaseTimes, seconds } from "../../analysis/report";
import { PHASE_LABELS, PHASES } from "../../analysis/splits";
import type { Solve } from "../../lib/types";

/** Average time in each phase over the reviewed solves, split into turning and pausing. */
export function PhaseChart({ solves }: { solves: Solve[] }) {
  const reviewed = solves.filter((solve) => solve.analysis?.splits.length);
  if (reviewed.length === 0) return null;

  const totals = PHASES.map((phase) => ({ phase, turningMs: 0, pauseMs: 0 }));
  for (const solve of reviewed) {
    phaseTimes(solve.analysis!).forEach((time, i) => {
      totals[i]!.turningMs += time.turningMs / reviewed.length;
      totals[i]!.pauseMs += time.pauseMs / reviewed.length;
    });
  }
  const longest = Math.max(...totals.map((t) => t.turningMs + t.pauseMs), 1);
  const width = (ms: number) => `${(ms / longest) * 100}%`;

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="eyebrow">Average time per phase</h3>
        <p className="flex items-center gap-3 text-[11.5px] text-faint">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-accent" /> Turning
          </span>
          <span className="flex items-center gap-1.5">
            <span className="hatched size-2.5 rounded-sm" /> Paused
          </span>
          <span>
            {reviewed.length} reviewed solve{reviewed.length === 1 ? "" : "s"}
          </span>
        </p>
      </div>
      <ul className="space-y-1.5">
        {totals.map((total) => (
          <li key={total.phase} className="grid grid-cols-[2.75rem_1fr_7.5rem] items-center gap-2">
            <span className="text-[12px] text-chalk-dim">{PHASE_LABELS[total.phase]}</span>
            <span className="flex h-3 gap-0.5">
              <span className="rounded-r bg-accent" style={{ width: width(total.turningMs) }} />
              <span className="hatched rounded-r" style={{ width: width(total.pauseMs) }} />
            </span>
            <span className="text-right font-mono text-[11.5px] tabular-nums text-faint">
              <span className="text-chalk">{seconds(total.turningMs + total.pauseMs)}</span>
              {total.pauseMs >= 50 ? `, ${seconds(total.pauseMs)} paused` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
